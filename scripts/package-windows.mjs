// Cross-package our platform-independent JS app with a verified official Windows Electron runtime.
// Native Windows behavior still needs testing on Windows. No installer/signing is claimed.
import { cp, mkdir, rename, stat } from "node:fs/promises";
import { listPackage } from "@electron/asar";
const archive = "release/linux-unpacked/resources/app.asar";
if (listPackage(archive).some((name) => name.endsWith(".node")))
  throw new Error("Native Node modules require an actual Windows build");
const target = "release/windows-portable";
await mkdir(target, { recursive: true });
await cp(".tools/electron-win", target, { recursive: true });
await mkdir(target + "/resources", { recursive: true });
await cp(archive, target + "/resources/app.asar");
if (await stat(archive+".unpacked").catch(()=>null))
  await cp(archive+".unpacked",target+"/resources/app.asar.unpacked",{recursive:true});
await cp("vendor/win", target + "/resources/tools", { recursive: true });
await rename(target + "/electron.exe", target + "/Pole.exe");
for (const file of [
  "Pole.exe",
  "resources/app.asar",
  "resources/tools/yt-dlp.exe",
  "resources/tools/ffmpeg.exe",
  "resources/tools/ffprobe.exe",
])
  console.log(file, (await stat(target + "/" + file)).size);
