// Pinned and checksum verified for reproducible APK and desktop builds.
import { readFile, writeFile, mkdir, chmod } from "node:fs/promises";
import { createHash } from "node:crypto";
import { dirname } from "node:path";
const pin = JSON.parse(
  await readFile(new URL("./extractor-version.json", import.meta.url), "utf8"),
);
const targets = process.argv.includes("--all")
  ? [
      ["yt-dlp", "android/app/src/main/res/raw/ytdlp"],
      ["yt-dlp_linux", "vendor/linux/yt-dlp"],
      ["yt-dlp.exe", "vendor/win/yt-dlp.exe"],
    ]
  : [["yt-dlp", "android/app/src/main/res/raw/ytdlp"]];
for (const [name, path] of targets) {
  const digest = (data) => createHash("sha256").update(data).digest("hex");
  try {
    if (digest(await readFile(path)) === pin.sha256[name]) {
      console.log(`${name}: verified ${pin.version}`);
      continue;
    }
  } catch {}
  const response = await fetch(
    `https://github.com/yt-dlp/yt-dlp/releases/download/${pin.version}/${name}`,
    { signal: AbortSignal.timeout(120000) },
  );
  if (!response.ok) throw Error(`Extractor download: ${response.status}`);
  const data = Buffer.from(await response.arrayBuffer());
  if (digest(data) !== pin.sha256[name])
    throw Error(`Extractor checksum mismatch: ${name}`);
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, data);
  if (!name.endsWith(".exe")) await chmod(path, 0o755);
  console.log(`${name}: installed verified ${pin.version}`);
}
