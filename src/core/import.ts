import { tr } from "./i18n";
import { parseBlob } from "music-metadata";
import { db, persistMedia } from "./db";
import type { Track } from "./model";
const EXT = /\.(mp3|flac|m4a|aac|ogg|opus|wav|aif|aiff|webm|mp4)$/i;
async function digest(blob: Blob) {
  const bytes = await blob.arrayBuffer();
  return [...new Uint8Array(await crypto.subtle.digest("SHA-256", bytes))]
    .map((n) => n.toString(16).padStart(2, "0"))
    .join("");
}
async function artwork(data: Uint8Array, mime: string) {
  const blob = new Blob([new Uint8Array(data)], { type: mime });
  const bitmap = await createImageBitmap(blob);
  const canvas = document.createElement("canvas");
  canvas.width = 320;
  canvas.height = 320;
  const ctx = canvas.getContext("2d")!;
  const scale = Math.max(320 / bitmap.width, 320 / bitmap.height);
  ctx.drawImage(
    bitmap,
    (320 - bitmap.width * scale) / 2,
    (320 - bitmap.height * scale) / 2,
    bitmap.width * scale,
    bitmap.height * scale,
  );
  bitmap.close();
  return canvas.toDataURL("image/jpeg", 0.8);
}
export async function importFiles(
  files: File[],
  progress: (done: number, total: number) => void,
) {
  const eligible = files.filter(
    (f) => f.type.startsWith("audio/") || EXT.test(f.name),
  );
  if (!eligible.length)
    throw new Error(tr("Выбери аудиофайлы: MP3, FLAC, M4A, OGG или WAV"));
  const imported: Track[] = [];
  let added = 0;
  let skipped = 0;
  const errors: string[] = [];
  for (let i = 0; i < eligible.length; i++) {
    const file = eligible[i];
    try {
      if (file.size > 250 * 1024 * 1024)
        throw new Error(tr("Файл больше 250 МБ"));
      const id = "local_" + (await digest(file));
      const existing = await db.tracks.get(id);
      if (existing && !existing.deleted && (await db.media.get(id))) {
        imported.push(existing);
        skipped++;
        continue;
      }
      const metadata = await parseBlob(file, { duration: true }).catch(
        () => null,
      );
      const c = metadata?.common;
      const picture = c?.picture?.[0];
      const cover = picture
        ? await artwork(picture.data, picture.format).catch(() => undefined)
        : undefined;
      const now = Date.now();
      const track: Track = {
        ...existing,
        id,
        title: c?.title || file.name.replace(/\.[^.]+$/, ""),
        artist: c?.artist || tr("Неизвестный исполнитель"),
        album: c?.album || "",
        genre: c?.genres?.[0] || "",
        duration: metadata?.format.duration || 0,
        source: "local",
        artwork: cover,
        liked: existing?.liked || false,
        addedAt: existing?.addedAt || now,
        updatedAt: now,
        deleted: false,
      };
      await persistMedia(id, file);
      await db.tracks.put(track);
      imported.push(track);
      added++;
    } catch (e) {
      errors.push(
        `${file.name}: ${e instanceof Error ? e.message : tr("не удалось импортировать")}`,
      );
    } finally {
      progress(i + 1, eligible.length);
    }
  }
  await navigator.storage?.persist?.().catch(() => false);
  return { added, skipped, errors, imported };
}
