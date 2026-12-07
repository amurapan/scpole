import { tr } from "./i18n";
import { zip, unzip, strToU8, strFromU8 } from "fflate";
import { snapshotSchema, mergeSnapshots } from "./model";
import { db, snapshot, applySnapshot, persistMedia } from "./db";
import { Capacitor } from "@capacitor/core";
import { Filesystem, Directory } from "@capacitor/filesystem";
import { Share } from "@capacitor/share";
export async function exportBackup(includeAudio: boolean) {
  const data = await snapshot();
  const files: Record<string, Uint8Array> = {
    "library.json": strToU8(JSON.stringify(data)),
  };
  if (includeAudio) {
    const media = await db.media.toArray();
    let size = 0;
    for (const m of media) {
      size += m.blob.size;
      if (size > 512 * 1024 * 1024)
        throw new Error(
          tr(
            "Архив больше 512 МБ. Экспортируй только библиотеку, а аудио перенеси через сервер.",
          ),
        );
      files[`audio/${m.id}`] = new Uint8Array(await m.blob.arrayBuffer());
    }
  }
  const zipped = await new Promise<Uint8Array>((resolve, reject) =>
    zip(files, { level: 0 }, (err, data) =>
      err ? reject(err) : resolve(data),
    ),
  );
  const blob = new Blob([new Uint8Array(zipped)], { type: "application/zip" });
  const name = `pole-backup-${new Date().toISOString().slice(0, 10)}.zip`;
  if (Capacitor.isNativePlatform()) {
    const data = await new Promise<string>((resolve, reject) => {
      const r = new FileReader();
      r.onload = () => resolve(String(r.result).split(",")[1]);
      r.onerror = reject;
      r.readAsDataURL(blob);
    });
    const file = await Filesystem.writeFile({
      path: name,
      directory: Directory.Cache,
      data,
    });
    await Share.share({ title: tr("Резервная копия Поля"), url: file.uri });
  } else {
    const href = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = href;
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(href), 60000);
  }
}
export async function restoreBackup(file: File) {
  if (file.size > 600 * 1024 * 1024)
    throw new Error(tr("Архив слишком большой"));
  const bytes = new Uint8Array(await file.arrayBuffer());
  let budget = 0;
  const files = await new Promise<Record<string, Uint8Array>>(
    (resolve, reject) =>
      unzip(
        bytes,
        {
          filter: (f) => {
            budget += f.originalSize;
            if (budget > 700 * 1024 * 1024)
              throw new Error(tr("Слишком большой распакованный архив"));
            return f.name === "library.json" || /^audio\/[\w-]+$/.test(f.name);
          },
        },
        (err, data) => (err ? reject(err) : resolve(data)),
      ),
  );
  if (!files["library.json"])
    throw new Error(tr("В архиве нет библиотеки Поля"));
  const data = snapshotSchema.parse(
    JSON.parse(strFromU8(files["library.json"])),
  );
  for (const t of data.tracks) {
    const audio = files[`audio/${t.id}`];
    if (audio) await persistMedia(t.id, new Blob([new Uint8Array(audio)]));
  }
  await applySnapshot(mergeSnapshots(await snapshot(), data));
  return data.tracks.filter((t) => !t.deleted).length;
}
