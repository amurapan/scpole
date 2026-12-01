import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtemp, rename, rm, readdir, stat } from "node:fs/promises";
import { join } from "node:path";
export function canonicalUrl(input) {
  let u;
  try {
    u = new URL(input);
  } catch {
    throw new Error("Некорректная ссылка");
  }
  if (u.protocol !== "https:") throw new Error("Нужна HTTPS-ссылка");
  const host = u.hostname.toLowerCase();
  if (
    [
      "youtube.com",
      "www.youtube.com",
      "m.youtube.com",
      "music.youtube.com",
      "youtu.be",
    ].includes(host)
  ) {
    const id =
      host === "youtu.be"
        ? u.pathname.slice(1)
        : u.searchParams.get("v") ||
          u.pathname.match(/^\/(?:shorts|live)\/([\w-]+)/)?.[1];
    if (!id || !/^[\w-]{11}$/.test(id))
      throw new Error("Нужна ссылка на отдельный трек или видео");
    return {
      source: "youtube",
      id: `youtube_${id}`,
      url: `https://www.youtube.com/watch?v=${id}`,
    };
  }
  if (
    ["soundcloud.com", "www.soundcloud.com"].includes(host) &&
    /^\/[^/]+\/[^/]+\/?$/.test(u.pathname) &&
    !u.pathname.includes("/sets/")
  ) {
    const url = `https://soundcloud.com${u.pathname.replace(/\/$/, "")}`;
    return {
      source: "soundcloud",
      id:
        "soundcloud_" +
        createHash("sha256").update(url).digest("hex").slice(0, 32),
      url,
    };
  }
  throw new Error("Поддерживаются отдельные треки YouTube и SoundCloud");
}
export function run(
  command,
  args,
  { timeout = 90000, maxBytes = 8 * 1024 * 1024 } = {},
) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      stdio: ["ignore", "pipe", "pipe"],
      windowsHide: true,
      shell: false,
      env: {
        ...process.env,
        ...(process.versions.electron ? { ELECTRON_RUN_AS_NODE: "1" } : {}),
      },
    });
    let out = "";
    let error = "";
    let settled = false;
    const finish = (err, result) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      err ? reject(err) : resolve(result);
    };
    const timer = setTimeout(() => {
      child.kill("SIGKILL");
      finish(new Error("Источник не ответил вовремя. Попробуй другой трек."));
    }, timeout);
    child.stdout.on("data", (b) => {
      out += b.toString();
      if (out.length > maxBytes) {
        child.kill("SIGKILL");
        finish(new Error("Слишком большой ответ источника"));
      }
    });
    child.stderr.on("data", (b) => {
      error = (error + b.toString()).slice(-10000);
    });
    child.on("error", (e) =>
      finish(
        new Error(
          e.code === "ENOENT"
            ? `${command} не установлен на сервере`
            : e.message,
        ),
      ),
    );
    child.on("close", (code) =>
      finish(
        code === 0
          ? null
          : new Error(
              error.includes("Sign in") || error.includes("bot")
                ? "YouTube требует подтверждение доступа с этого сервера. Попробуй другой источник."
                : error.includes("Private") || error.includes("not available")
                  ? "Трек недоступен или приватный."
                  : `Источник не смог обработать трек (код ${code}). Обнови yt-dlp на сервере.`,
            ),
        out,
      ),
    );
  });
}
const executable = () => process.env.YTDLP_BIN || "yt-dlp";
const baseArgs = () => [
  "--ignore-config",
  "--no-warnings",
  "--js-runtimes",
  `node:${process.execPath}`,
  "--no-playlist",
  "--socket-timeout",
  "20",
  "--retries",
  "2",
  ...(process.env.YTDLP_COOKIES
    ? ["--cookies", process.env.YTDLP_COOKIES]
    : []),
];
export function toTrack(info, source) {
  const raw =
    info.webpage_url ||
    info.original_url ||
    (source === "youtube"
      ? `https://www.youtube.com/watch?v=${info.id}`
      : info.url);
  const ref = canonicalUrl(raw);
  const now = Date.now();
  const thumbs = info.thumbnails || [];
  const artwork =
    info.thumbnail ||
    thumbs.filter((t) => t.url?.startsWith("https://")).at(-1)?.url;
  return {
    id: ref.id,
    title: String(info.track || info.title || "Без названия").slice(0, 500),
    artist: String(
      info.artist || info.uploader || info.channel || "Неизвестный исполнитель",
    ).slice(0, 500),
    album: String(info.album || "").slice(0, 500),
    genre: String(info.genre || "").slice(0, 200),
    duration: Math.max(0, Number(info.duration) || 0),
    source: ref.source,
    sourceUrl: ref.url,
    artwork: artwork?.startsWith("https://") ? artwork : undefined,
    liked: false,
    addedAt: now,
    updatedAt: now,
    deleted: false,
  };
}
export async function search(q, source) {
  const prefix = source === "soundcloud" ? "scsearch12:" : "ytsearch12:";
  const text = await run(executable(), [
    ...baseArgs(),
    "--flat-playlist",
    "--dump-single-json",
    "--",
    prefix + q,
  ]);
  const data = JSON.parse(text);
  return (data.entries || []).filter(Boolean).flatMap((item) => {
    try {
      return [toTrack(item, source)];
    } catch {
      return [];
    }
  });
}
export async function resolve(url) {
  const ref = canonicalUrl(url);
  const text = await run(executable(), [
    ...baseArgs(),
    "--skip-download",
    "--dump-single-json",
    "--",
    ref.url,
  ]);
  return toTrack(JSON.parse(text), ref.source);
}
export async function prepare(track, directory) {
  const ref = canonicalUrl(track.sourceUrl);
  if (ref.id !== track.id || ref.source !== track.source)
    throw new Error("Источник трека не совпадает с идентификатором");
  const target = join(directory, `${ref.id}.audio`);
  try {
    await stat(target);
    return target;
  } catch {}
  const tmp = await mkdtemp(join(directory, ".download-"));
  try {
    await run(
      executable(),
      [
        ...baseArgs(),
        "--no-progress",
        "--max-filesize",
        "250M",
        "--match-filters",
        "!is_live & duration <= 21600",
        "-f",
        "bestaudio/best",
        "--extract-audio",
        "--audio-format",
        "mp3",
        "--audio-quality",
        "2",
        ...(process.env.FFMPEG_BIN
          ? ["--ffmpeg-location", process.env.FFMPEG_BIN]
          : []),
        "-o",
        join(tmp, "audio.%(ext)s"),
        "--",
        ref.url,
      ],
      { timeout: 230000 },
    );
    const filename = (await readdir(tmp)).find((n) => n.endsWith(".mp3"));
    if (!filename)
      throw new Error(
        "Не удалось подготовить аудио. Возможно, трек слишком длинный или это прямой эфир.",
      );
    await rename(join(tmp, filename), target);
    return target;
  } finally {
    await rm(tmp, { recursive: true, force: true });
  }
}
export async function capabilities() {
  const [yt, ff] = await Promise.allSettled([
    run(executable(), ["--version"], { timeout: 20000 }),
    run(process.env.FFMPEG_BIN || "ffmpeg", ["-version"], { timeout: 20000 }),
  ]);
  return {
    providers: yt.status === "fulfilled",
    ffmpeg: ff.status === "fulfilled",
  };
}
