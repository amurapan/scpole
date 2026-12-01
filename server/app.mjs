import { fetchStream } from "./stream-http.mjs";
import express from "express";
import cors from "cors";
import helmet from "helmet";
import { rateLimit } from "express-rate-limit";
import { z } from "zod";
import { timingSafeEqual, createHmac, randomUUID } from "node:crypto";
import {
  mkdir,
  readFile,
  writeFile,
  rename,
  stat,
  open,
  readdir,
  rm,
} from "node:fs/promises";
import { join, resolve as resolvePath } from "node:path";
import { pipeline } from "node:stream/promises";
import { createReadStream, createWriteStream } from "node:fs";
import { Readable, Transform } from "node:stream";
import { createHlsProxy } from "./hls.mjs";
import * as provider from "./provider.mjs";
const idSchema = z.string().regex(/^[\w-]{1,160}$/);
const trackSchema = z.object({
  id: idSchema,
  title: z.string().min(1).max(500),
  artist: z.string().max(500),
  album: z.string().max(500),
  genre: z.string().max(200),
  source: z.enum(["local", "youtube", "soundcloud", "spotify"]),
  sourceUrl: z.string().max(2048).optional(),
  originalUrl: z.string().max(2048).optional(),
  artwork: z.string().max(350000).optional(),
  duration: z.number().finite().nonnegative(),
  liked: z.boolean(),
  addedAt: z.number().finite(),
  updatedAt: z.number().finite(),
  deleted: z.boolean(),
});
const playlistSchema = z.object({
  id: idSchema,
  name: z.string().min(1).max(100),
  description: z.string().max(1000),
  trackIds: z.array(idSchema).max(50000),
  external: z
    .object({
      url: z.string().max(2048),
      source: z.enum(["youtube", "soundcloud", "spotify"]),
      refreshedAt: z.number(),
      autoRefresh: z.boolean().default(false),
    })
    .optional(),
  updatedAt: z.number().finite(),
  createdAt: z.number().finite(),
  deleted: z.boolean(),
});
const librarySchema = z.object({
  version: z.literal(1),
  tracks: z.array(trackSchema).max(50000),
  playlists: z.array(playlistSchema).max(10000),
});
function equals(a, b) {
  const x = Buffer.from(String(a)),
    y = Buffer.from(String(b));
  return x.length === y.length && timingSafeEqual(x, y);
}
async function mime(path) {
  const f = await open(path, "r");
  try {
    const b = Buffer.alloc(16);
    await f.read(b, 0, 16, 0);
    if (b.toString("ascii", 0, 4) === "fLaC") return "audio/flac";
    if (b.toString("ascii", 0, 4) === "OggS") return "audio/ogg";
    if (b.toString("ascii", 0, 4) === "RIFF") return "audio/wav";
    if (b.toString("ascii", 4, 8) === "ftyp") return "audio/mp4";
    if (b[0] === 0x1a && b[1] === 0x45) return "audio/webm";
    return "audio/mpeg";
  } finally {
    await f.close();
  }
}
export async function createApp({
  directory,
  token,
  origins = [],
  staticDir,
  providerApi = provider,
  maxCacheBytes = 10 * 1024 ** 3,
}) {
  if (!token || token.length < 24)
    throw new Error("Токен должен содержать минимум 24 символа");
  directory = resolvePath(directory);
  const mediaDir = join(directory, "media");
  await mkdir(mediaDir, { recursive: true });
  const libraryPath = join(directory, "library.json");
  let state = {
    revision: 0,
    library: { version: 1, tracks: [], playlists: [] },
  };
  try {
    state = JSON.parse(await readFile(libraryPath, "utf8"));
    librarySchema.parse(state.library);
  } catch (e) {
    if (e.code !== "ENOENT") throw e;
  }
  // Never let interrupted processes accumulate partial downloads.
  for (const name of await readdir(mediaDir))
    if (name.startsWith(".download-") || name.endsWith(".part"))
      await rm(join(mediaDir, name), { recursive: true, force: true });
  const app = express();
  app.disable("x-powered-by");
  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'"],
          styleSrc: ["'self'", "'unsafe-inline'"],
          imgSrc: ["'self'", "data:", "blob:", "https:"],
          mediaSrc: ["'self'", "blob:", "data:", "https:", "http:"],
          connectSrc: ["'self'", "https:", "http:", "blob:"],
          workerSrc: ["'self'", "blob:"],
          objectSrc: ["'none'"],
          upgradeInsecureRequests: null,
        },
      },
      crossOriginResourcePolicy: { policy: "cross-origin" },
      strictTransportSecurity: false,
    }),
  );
  app.use(
    cors({
      origin(origin, cb) {
        if (!origin) return cb(null, true);
        const local =
          /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin) ||
          ["capacitor://localhost", "https://localhost"].includes(origin);
        cb(null, local || origins.includes(origin));
      },
      methods: ["GET", "POST", "PUT", "OPTIONS"],
      allowedHeaders: ["Content-Type", "Authorization", "If-Match"],
      maxAge: 86400,
    }),
  );
  app.get("/healthz", (_req, res) => res.json({ ok: true }));
  const pending = new Map();
  const tickets = new Map();
  const signature = (id, expires) =>
    createHmac("sha256", token).update(`${id}:${expires}`).digest("hex");
  const sendHls = createHlsProxy(app);
  app.get("/listen/:id", async (req, res, next) => {
    try {
      const id = idSchema.parse(req.params.id),
        expires = Number(req.query.expires);
      if (
        !Number.isFinite(expires) ||
        expires < Date.now() ||
        expires > Date.now() + 8 * 86400000 ||
        !equals(req.query.sig, signature(id, expires))
      )
        return res.status(401).json({ error: "Ссылка на поток истекла" });
      const ticket = tickets.get(id);
      if (!ticket || ticket.expires < Date.now())
        return res.status(404).json({ error: "Запусти трек ещё раз" });
      const controller = new AbortController();
      res.on("close", () => controller.abort());
      let info = await providerApi.stream(ticket.track);
      if (controller.signal.aborted) return;
      if (info.hls) return await sendHls(info, res, controller.signal);
      const headers = {
        ...info.headers,
        ...(req.headers.range ? { Range: req.headers.range } : {}),
      };
      let upstream = await fetchStream(info.url, {
        headers,
        signal: controller.signal,
      });
      if ([401, 403, 410].includes(upstream.status)) {
        await upstream.body?.cancel();
        provider.invalidateStream(id);
        info = await providerApi.stream(ticket.track);
        if (info.hls) return await sendHls(info, res, controller.signal);
        upstream = await fetchStream(info.url, {
          headers: {
            ...info.headers,
            ...(req.headers.range ? { Range: req.headers.range } : {}),
          },
          signal: controller.signal,
        });
      }
      if (!upstream.ok && upstream.status !== 416) {
        await upstream.body?.cancel();
        throw Error("Источник не открыл аудиопоток. Попробуй ещё раз.");
      }
      res.status(upstream.status);
      for (const name of [
        "content-type",
        "content-length",
        "content-range",
        "accept-ranges",
      ])
        if (upstream.headers.has(name))
          res.setHeader(name, upstream.headers.get(name));
      res.setHeader("Cache-Control", "no-store");
      if (upstream.body) await pipeline(Readable.fromWeb(upstream.body), res);
      else res.end();
    } catch (error) {
      if (!res.destroyed) next(error);
    }
  });
  app.get("/media/:id", async (req, res, next) => {
    try {
      const id = idSchema.parse(req.params.id);
      const expires = Number(req.query.expires);
      if (
        !Number.isFinite(expires) ||
        expires < Date.now() ||
        expires > Date.now() + 8 * 86400000 ||
        !equals(req.query.sig, signature(id, expires))
      )
        return res
          .status(401)
          .json({ error: "Ссылка на аудио истекла. Запусти трек ещё раз." });
      const path = join(mediaDir, `${id}.audio`);
      try {
        await stat(path);
      } catch {
        const ticket = tickets.get(id);
        const track =
          ticket && ticket.expires > Date.now()
            ? ticket.track
            : state.library.tracks.find((t) => t.id === id && !t.deleted);
        if (!track || track.source === "local")
          throw Object.assign(new Error("Аудиофайл не найден"), {
            code: "ENOENT",
          });
        if (!pending.has(id)) {
          if (pending.size >= 2)
            throw new Error("Сервер готовит другие треки. Попробуй ещё раз.");
          pending.set(
            id,
            providerApi
              .prepare(track, mediaDir)
              .finally(() => pending.delete(id)),
          );
        }
        await pending.get(id);
      }
      const info = await stat(path);
      const type = await mime(path);
      res.set({
        "Content-Type": type,
        "Accept-Ranges": "bytes",
        "Cache-Control": "private, max-age=3600",
      });
      let start = 0,
        end = info.size - 1;
      const range = req.headers.range;
      if (range) {
        const m = /^bytes=(\d*)-(\d*)$/.exec(range);
        if (!m || (!m[1] && !m[2]))
          return res
            .status(416)
            .set("Content-Range", `bytes */${info.size}`)
            .end();
        if (!m[1]) start = Math.max(0, info.size - Number(m[2]));
        else {
          start = Number(m[1]);
          if (m[2]) end = Math.min(Number(m[2]), end);
        }
        if (
          start > end ||
          start >= info.size ||
          !Number.isSafeInteger(start) ||
          !Number.isSafeInteger(end)
        )
          return res
            .status(416)
            .set("Content-Range", `bytes */${info.size}`)
            .end();
        res
          .status(206)
          .set("Content-Range", `bytes ${start}-${end}/${info.size}`);
      }
      res.set("Content-Length", String(end - start + 1));
      await pipeline(createReadStream(path, { start, end }), res);
    } catch (e) {
      if (!res.headersSent) next(e);
    }
  });
  app.use(
    "/api",
    rateLimit({
      windowMs: 60000,
      limit: 180,
      standardHeaders: "draft-8",
      legacyHeaders: false,
      message: { error: "Слишком много запросов. Подожди минуту." },
    }),
  );
  app.use("/api", (req, res, next) =>
    equals(req.headers.authorization, `Bearer ${token}`)
      ? next()
      : res
          .status(401)
          .json({ error: "Неверный ключ доступа. Проверь настройки сервера." }),
  );
  app.put("/api/media/:id", async (req, res, next) => {
    let tmp;
    try {
      const id = idSchema.parse(req.params.id);
      if (!/^local_[a-f0-9]{64}$/.test(id))
        return res
          .status(400)
          .json({ error: "Можно отправить только свои локальные файлы" });
      const target = join(mediaDir, `${id}.audio`);
      try {
        await stat(target);
        req.resume();
        return res.json({ ok: true });
      } catch {}
      tmp = join(mediaDir, `${randomUUID()}.part`);
      let size = 0;
      const { createHash } = await import("node:crypto");
      const hash = createHash("sha256");
      const meter = new Transform({
        transform(chunk, _enc, cb) {
          size += chunk.length;
          if (size > 250 * 1024 * 1024)
            return cb(new Error("Файл больше 250 МБ"));
          hash.update(chunk);
          cb(null, chunk);
        },
      });
      await pipeline(
        req,
        meter,
        createWriteStream(tmp, { flags: "wx", mode: 0o600 }),
      );
      if (size === 0 || `local_${hash.digest("hex")}` !== id)
        throw new Error("Контрольная сумма аудио не совпадает");
      await rename(tmp, target);
      res.json({ ok: true });
    } catch (e) {
      if (tmp) await rm(tmp, { force: true }).catch(() => {});
      next(e);
    }
  });
  app.use("/api", express.json({ limit: "32mb" }));
  app.get("/api/health", async (_req, res, next) => {
    try {
      res.json({ version: "1.3.0", ...(await providerApi.capabilities()) });
    } catch (e) {
      next(e);
    }
  });
  app.get("/api/library", (_req, res) => res.json(state));
  let writing = false;
  app.put("/api/library", async (req, res, next) => {
    if (writing || req.headers["if-match"] !== String(state.revision))
      return res
        .status(409)
        .json({ error: "Конфликт изменений. Повтори синхронизацию." });
    writing = true;
    try {
      const library = librarySchema.parse(req.body);
      const updated = { revision: state.revision + 1, library };
      const temp = libraryPath + ".tmp";
      await writeFile(temp, JSON.stringify(updated), { mode: 0o600 });
      await rename(temp, libraryPath);
      state = updated;
      res.json({ revision: state.revision });
    } catch (e) {
      next(e);
    } finally {
      writing = false;
    }
  });
  let activeSearches = 0;
  const searchCache = new Map();
  app.get("/api/search", async (req, res, next) => {
    try {
      const q = z.string().trim().min(2).max(200).parse(req.query.q);
      const source = z.enum(["youtube", "soundcloud"]).parse(req.query.source);
      const key = `${source}:${q}`;
      const cached = searchCache.get(key);
      if (cached && cached.expires > Date.now())
        return res.json({ tracks: cached.tracks });
      if (activeSearches >= 2)
        return res.status(429).json({
          error: "Уже выполняется поиск. Попробуй через несколько секунд.",
        });
      activeSearches++;
      try {
        const tracks = await providerApi.search(q, source);
        if (searchCache.size > 100)
          searchCache.delete(searchCache.keys().next().value);
        searchCache.set(key, { tracks, expires: Date.now() + 300000 });
        res.json({ tracks });
      } finally {
        activeSearches--;
      }
    } catch (e) {
      next(e);
    }
  });
  app.post("/api/playlist", async (req, res, next) => {
    try {
      const input = z
        .object({
          url: z.string().max(2048),
          offset: z.number().int().min(0).max(4999).default(0),
        })
        .parse(req.body);
      res.json(await providerApi.playlist(input.url, input.offset));
    } catch (error) {
      next(error);
    }
  });
  app.post("/api/resolve", async (req, res, next) => {
    try {
      if (activeSearches >= 2)
        return res
          .status(429)
          .json({ error: "Источник занят. Попробуй позже." });
      const url = z.string().max(2048).parse(req.body.url);
      provider.canonicalUrl(url);
      activeSearches++;
      try {
        res.json({ track: await providerApi.resolve(url) });
      } finally {
        activeSearches--;
      }
    } catch (e) {
      next(e);
    }
  });
  app.post("/api/tickets", (req, res, next) => {
    try {
      const tracks = z.array(trackSchema).max(500).parse(req.body.tracks);
      const paths = {};
      const expires = Date.now() + 7 * 86400000;
      for (const track of tracks) {
        if (track.source !== "local") {
          const ref = provider.canonicalUrl(track.sourceUrl);
          if (ref.id !== track.id || ref.source !== track.source)
            throw new Error("Некорректный источник");
        }
        tickets.set(track.id, { track, expires });
        paths[track.id] =
          `/media/${track.id}?expires=${expires}&sig=${signature(track.id, expires)}`;
      }
      for (const [id, t] of tickets)
        if (t.expires < Date.now()) tickets.delete(id);
      while (tickets.size > 10000) tickets.delete(tickets.keys().next().value);
      res.json({ paths });
    } catch (e) {
      next(e);
    }
  });
  async function trimCache() {
    const files = (await readdir(mediaDir)).filter((n) =>
      /^(youtube_|soundcloud_).+\.audio$/.test(n),
    );
    const sizes = await Promise.all(
      files.map(async (name) => ({
        name,
        ...(await stat(join(mediaDir, name))),
      })),
    );
    let total = sizes.reduce((n, f) => n + f.size, 0);
    for (const f of sizes.sort((a, b) => a.mtimeMs - b.mtimeMs)) {
      if (total < maxCacheBytes) break;
      if (pending.has(f.name.replace(/\.audio$/, ""))) continue;
      if (Date.now() - f.mtimeMs < 86400000) continue;
      await rm(join(mediaDir, f.name), { force: true });
      total -= f.size;
    }
  }
  app.post("/api/stream", async (req, res, next) => {
    try {
      const track = trackSchema.parse(req.body.track);
      const ref = provider.canonicalUrl(track.sourceUrl);
      if (ref.id !== track.id || ref.source !== track.source)
        throw Error("Некорректный источник");
      const expires = Date.now() + 7 * 86400000;
      tickets.set(track.id, { track, expires });
      while (tickets.size > 10000) tickets.delete(tickets.keys().next().value);
      const info = await providerApi.stream(track);
      res.json({
        path: `/listen/${track.id}?expires=${expires}&sig=${signature(track.id, expires)}${info.hls ? "&format=hls" : ""}`,
      });
    } catch (error) {
      next(error);
    }
  });
  app.post("/api/prepare", async (req, res, next) => {
    try {
      const track = trackSchema.parse(req.body.track);
      if (track.source === "local") {
        if (!/^local_[a-f0-9]{64}$/.test(track.id))
          throw new Error("Некорректный локальный трек");
        try {
          await stat(join(mediaDir, `${track.id}.audio`));
        } catch {
          throw new Error(
            "Аудиофайл ещё не отправлен с другого устройства. Выполни там синхронизацию.",
          );
        }
      } else {
        const ref = provider.canonicalUrl(track.sourceUrl);
        if (ref.id !== track.id || ref.source !== track.source)
          throw new Error("Некорректный источник трека");
        if (!pending.has(track.id)) {
          if (pending.size >= 2)
            return res.status(429).json({
              error:
                "Сервер готовит другие треки. Повтори через несколько секунд.",
            });
          const work = providerApi
            .prepare(track, mediaDir)
            .finally(() => pending.delete(track.id));
          pending.set(track.id, work);
        }
        await pending.get(track.id);
        await trimCache();
      }
      const expires = Date.now() + 7 * 86400000;
      res.json({
        path: `/media/${track.id}?expires=${expires}&sig=${signature(track.id, expires)}`,
      });
    } catch (e) {
      next(e);
    }
  });
  app.use("/api", (_req, res) =>
    res.status(404).json({ error: "Неизвестный метод API" }),
  );
  if (staticDir) {
    app.use(express.static(staticDir, { index: "index.html", maxAge: "1h" }));
  }
  app.use((err, _req, res, _next) => {
    if (res.headersSent) return;
    if (err instanceof z.ZodError)
      return res.status(400).json({ error: "Некорректные данные запроса" });
    if (err.code === "ENOENT")
      return res.status(404).json({ error: "Файл не найден" });
    res
      .status(err.status || 400)
      .json({ error: err.message || "Не удалось выполнить запрос" });
  });
  return app;
}
