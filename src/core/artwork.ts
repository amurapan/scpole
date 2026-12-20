import { Capacitor } from "@capacitor/core";
import { Filesystem, Directory } from "@capacitor/filesystem";
import { Share } from "@capacitor/share";
import type { Track } from "./model";
import { tr } from "./i18n";
export async function saveArtwork(track: Track) {
  if (!track.artwork) throw Error(tr("У трека нет обложки"));
  const url = new URL(track.artwork, location.href);
  if (!["https:", "http:", "data:", "blob:"].includes(url.protocol))
    throw Error(tr("Не удалось сохранить обложку"));
  const response = await fetch(url, {
    signal: AbortSignal.timeout(20000),
    credentials: "omit",
    referrerPolicy: "no-referrer",
  });
  if (!response.ok) throw Error(tr("Не удалось сохранить обложку"));
  const blob = await response.blob();
  if (
    blob.size > 20 * 1024 * 1024 ||
    !/^image\/(jpeg|png|webp|gif|avif)(;|$)/i.test(blob.type)
  )
    throw Error(tr("Не удалось сохранить обложку"));
  const ext = blob.type.split("/")[1].split(";")[0].replace("jpeg", "jpg");
  const name =
    `${track.artist} - ${track.title}`
      .replace(/[<>:"/\\|?*\x00-\x1f]/g, "_")
      .slice(0, 120) +
    "." +
    ext;
  if (Capacitor.isNativePlatform()) {
    const data = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result).split(",")[1]);
      reader.onerror = reject;
      reader.readAsDataURL(blob);
    });
    const file = await Filesystem.writeFile({
      path: name,
      directory: Directory.Cache,
      data,
    });
    await Share.share({ title: track.title, url: file.uri });
  } else {
    const href = URL.createObjectURL(blob),
      link = document.createElement("a");
    link.href = href;
    link.download = name;
    link.click();
    setTimeout(() => URL.revokeObjectURL(href), 60000);
  }
}
