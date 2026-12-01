import { fetchStream } from "./stream-http.mjs";
// Only resources discovered in a provider manifest receive unguessable local URLs.
export function createHlsProxy(app) {
  const resources = new Map();
  function remember(url, headers, manifest = false) {
    const parsed = new URL(url);
    if (parsed.protocol !== "https:" || parsed.username || parsed.password)
      throw Error("Некорректный адрес аудиопотока");
    const key = crypto.randomUUID();
    resources.set(key, {
      url,
      headers,
      manifest,
      expires: Date.now() + 2 * 3600000,
    });
    while (resources.size > 12000)
      resources.delete(resources.keys().next().value);
    return `/hls/${key}`;
  }
  function rewrite(text, base, headers) {
    let variant = false;
    return text
      .split(/\r?\n/)
      .map((line) => {
        if (!line || line.startsWith("#")) {
          if (line.startsWith("#EXT-X-STREAM-INF:")) variant = true;
          return line.replace(
            /URI="([^"]+)"/g,
            (_, uri) =>
              `URI="${remember(new URL(uri, base).href, headers, /^#EXT-X-(?:MEDIA|I-FRAME-STREAM-INF):/.test(line))}"`,
          );
        }
        const target = new URL(line.trim(), base).href;
        const result = remember(
          target,
          headers,
          variant || new URL(target).pathname.endsWith(".m3u8"),
        );
        variant = false;
        return result;
      })
      .join("\n");
  }
  async function respond(info, res, signal, range) {
    const upstream = await fetchStream(info.url, {
      headers: { ...info.headers, ...(range ? { Range: range } : {}) },
      signal,
    });
    if (!upstream.ok && upstream.status !== 416) {
      await upstream.body?.cancel();
      throw Error("Источник прервал аудиопоток. Запусти трек ещё раз.");
    }
    res.setHeader("Cache-Control", "no-store");
    if (
      info.manifest ||
      /mpegurl/i.test(upstream.headers.get("content-type") || "")
    ) {
      const text = await upstream.text();
      if (text.length > 4 * 1024 * 1024 || !text.startsWith("#EXTM3U"))
        throw Error("Источник вернул некорректный плейлист потока");
      res
        .type("application/vnd.apple.mpegurl")
        .send(rewrite(text, upstream.url || info.url, info.headers));
    } else {
      res.status(upstream.status);
      for (const name of [
        "content-type",
        "content-length",
        "content-range",
        "accept-ranges",
      ])
        if (upstream.headers.has(name))
          res.setHeader(name, upstream.headers.get(name));
      if (upstream.body) await pipeline(Readable.fromWeb(upstream.body), res);
      else res.end();
    }
  }
  app.get("/hls/:key", async (req, res, next) => {
    const resource = resources.get(req.params.key);
    if (!resource || resource.expires < Date.now()) {
      resources.delete(req.params.key);
      return res.sendStatus(404);
    }
    const controller = new AbortController();
    res.on("close", () => controller.abort());
    try {
      await respond(resource, res, controller.signal, req.headers.range);
    } catch (e) {
      if (!res.destroyed) next(e);
    }
  });
  return (info, res, signal) =>
    respond({ ...info, manifest: true }, res, signal);
}
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import crypto from "node:crypto";
