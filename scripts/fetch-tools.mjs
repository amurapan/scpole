// Fetch official sidecars, verify upstream SHA-256 checksums, then package separately from the app.
import { spawnSync } from "node:child_process";
import extract from "extract-zip";
import {
  readFile,
  mkdir,
  readdir,
  copyFile,
  chmod,
  writeFile,
} from "node:fs/promises";
import { createHash } from "node:crypto";
import { join, resolve } from "node:path";
const platform =
  process.argv[2] || (process.platform === "win32" ? "win" : "linux");
if (!["linux", "win"].includes(platform))
  throw new Error("Supported sidecar targets: linux, win (x64)");
const dir = resolve(".tools/downloads", platform);
const target = resolve("vendor", platform);
await mkdir(dir, { recursive: true });
await mkdir(target, { recursive: true });
const curl = process.platform === "win32" ? "curl.exe" : "curl";
function run(command, args) {
  const r = spawnSync(command, args, { stdio: "inherit", shell: false });
  if (r.error) throw r.error;
  if (r.status !== 0) throw new Error(`${command} failed (${r.status})`);
}
async function fetchFile(url, path, force = false) {
  if (
    !force &&
    !url.endsWith("SHA2-256SUMS") &&
    !url.endsWith("checksums.sha256")
  ) {
    try {
      if ((await readFile(path)).length > 10000) return;
    } catch {}
  }
  run(curl, [
    "-fL",
    "--retry",
    "2",
    "--connect-timeout",
    "30",
    url,
    "-o",
    path,
  ]);
}
async function verify(file, name, checksums) {
  const line = checksums.split("\n").find((l) => l.trim().endsWith(name));
  if (!line) throw new Error(`Checksum not found: ${name}`);
  const expected = line.trim().split(/\s+/)[0];
  const actual = createHash("sha256")
    .update(await readFile(file))
    .digest("hex");
  if (expected !== actual) throw new Error(`Checksum mismatch: ${name}`);
}
const ytName = platform === "win" ? "yt-dlp.exe" : "yt-dlp_linux";
const pin = JSON.parse(
  await readFile(new URL("./extractor-version.json", import.meta.url), "utf8"),
);
const ytBase = `https://github.com/yt-dlp/yt-dlp/releases/download/${pin.version}/`;
await fetchFile(ytBase + "SHA2-256SUMS", join(dir, "yt-checksums.txt"));
await fetchFile(ytBase + ytName, join(dir, ytName));
try {
  await verify(
    join(dir, ytName),
    ytName,
    await readFile(join(dir, "yt-checksums.txt"), "utf8"),
  );
} catch {
  await fetchFile(ytBase + ytName, join(dir, ytName), true);
  await verify(
    join(dir, ytName),
    ytName,
    await readFile(join(dir, "yt-checksums.txt"), "utf8"),
  );
}
await copyFile(
  join(dir, ytName),
  join(target, platform === "win" ? "yt-dlp.exe" : "yt-dlp"),
);
await chmod(join(target, platform === "win" ? "yt-dlp.exe" : "yt-dlp"), 0o755);
const ffName =
  platform === "win"
    ? "ffmpeg-master-latest-win64-gpl.zip"
    : "ffmpeg-master-latest-linux64-gpl.tar.xz";
const ffBase =
  "https://github.com/yt-dlp/FFmpeg-Builds/releases/latest/download/";
await fetchFile(ffBase + "checksums.sha256", join(dir, "ff-checksums.txt"));
await fetchFile(ffBase + ffName, join(dir, ffName));
try {
  await verify(
    join(dir, ffName),
    ffName,
    await readFile(join(dir, "ff-checksums.txt"), "utf8"),
  );
} catch {
  await fetchFile(ffBase + ffName, join(dir, ffName), true);
  await verify(
    join(dir, ffName),
    ffName,
    await readFile(join(dir, "ff-checksums.txt"), "utf8"),
  );
}
const unpack = join(dir, "ffmpeg");
await mkdir(unpack, { recursive: true });
if (platform === "win") await extract(join(dir, ffName), { dir: unpack });
else run("tar", ["-xf", join(dir, ffName), "-C", unpack]);
const root = join(unpack, (await readdir(unpack))[0]);
for (const name of ["ffmpeg", "ffprobe"]) {
  const file = name + (platform === "win" ? ".exe" : "");
  await copyFile(join(root, "bin", file), join(target, file));
  await chmod(join(target, file), 0o755);
}
for (const name of await readdir(root))
  if (/license|copying|readme/i.test(name)) {
    await copyFile(join(root, name), join(target, name)).catch(() => {});
  }
await writeFile(
  join(target, "THIRD-PARTY.txt"),
  `Separate command-line tools bundled for personal use.\n\nyt-dlp: https://github.com/yt-dlp/yt-dlp (Unlicense; standalone builds include third-party components under their own licenses).\nFFmpeg build: https://github.com/yt-dlp/FFmpeg-Builds (GPL build). Source and build recipes: https://github.com/yt-dlp/FFmpeg-Builds and https://github.com/FFmpeg/FFmpeg.\nBefore redistributing these binaries, comply with their licenses and corresponding-source requirements. The MIT license of Pole does not replace third-party licenses.\n\nDownloaded ${new Date().toISOString()}\n${ytName}\n${ffName}\n`,
);
await copyFile(
  join(dir, "yt-checksums.txt"),
  join(target, "yt-dlp-upstream-checksums.txt"),
);
await copyFile(
  join(dir, "ff-checksums.txt"),
  join(target, "ffmpeg-upstream-checksums.txt"),
);
console.log(`Verified ${platform} tools prepared in ${target}`);
