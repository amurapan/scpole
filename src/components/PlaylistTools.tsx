import { useState } from "react";
import { db } from "../core/db";
import { recordingKey } from "../core/collection";
import { shuffled, type Playlist, type Track } from "../core/model";
import { task, notify } from "../core/ui";
import { Modal } from "./common";
import { tr } from "../core/i18n";
export function PlaylistTools({
  playlist,
  tracks,
  onClose,
}: {
  playlist: Playlist;
  tracks: Track[];
  onClose: () => void;
}) {
  const seen = new Set<string>(),
    duplicates: string[] = [];
  for (const t of tracks) {
    const key = recordingKey(t);
    if (seen.has(key)) duplicates.push(t.id);
    else seen.add(key);
  }
  const [selected, setSelected] = useState(new Set<string>()),
    [cover, setCover] = useState(playlist.artwork || "");
  async function picture(file: File) {
    if (
      file.size > 8 * 1024 * 1024 ||
      !/^image\/(png|jpeg|webp)$/.test(file.type)
    )
      throw Error(tr("Выбери PNG, JPEG или WebP до 8 МБ"));
    const bitmap = await createImageBitmap(file),
      canvas = document.createElement("canvas");
    canvas.width = 512;
    canvas.height = 512;
    const size = Math.min(bitmap.width, bitmap.height);
    canvas
      .getContext("2d")!
      .drawImage(
        bitmap,
        (bitmap.width - size) / 2,
        (bitmap.height - size) / 2,
        size,
        size,
        0,
        0,
        512,
        512,
      );
    bitmap.close();
    const artwork = canvas.toDataURL("image/jpeg", 0.7);
    if (artwork.length > 350000) throw Error(tr("Обложка слишком большая"));
    await db.playlists.update(playlist.id, { artwork, updatedAt: Date.now() });
    setCover(artwork);
  }
  return (
    <Modal title={tr("Инструменты плейлиста")} onClose={onClose}>
      <h3>{playlist.name}</h3>
      {cover && (
        <img
          className="playlist-custom-cover"
          src={cover}
          alt={tr("Обложка плейлиста")}
        />
      )}
      <label className="field">
        {tr("Своя обложка")}
        <input
          type="file"
          accept="image/png,image/jpeg,image/webp"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) task(() => picture(f));
            e.target.value = "";
          }}
        />
      </label>
      {cover && (
        <button
          onClick={() =>
            task(async () => {
              await db.playlists.update(playlist.id, {
                artwork: undefined,
                updatedAt: Date.now(),
              });
              setCover("");
            })
          }
        >
          {tr("Убрать обложку")}
        </button>
      )}
      <p>
        {tr("Повторяющиеся записи")}: {duplicates.length}
      </p>
      {duplicates.length > 0 && (
        <button
          onClick={() =>
            task(async () => {
              const keys = new Set<string>();
              await db.playlists.update(playlist.id, {
                trackIds: playlist.trackIds.filter((id) => {
                  const t = tracks.find((t) => t.id === id);
                  const key = t ? recordingKey(t) : id;
                  if (keys.has(key)) return false;
                  keys.add(key);
                  return true;
                }),
                updatedAt: Date.now(),
              });
              notify(tr("Дубли удалены из плейлиста"));
              onClose();
            })
          }
        >
          {tr("Убрать дубли из плейлиста")}
        </button>
      )}
      <h4>{tr("Перемешать выбранные треки")}</h4>
      <div className="transfer-results">
        {tracks.map((t) => (
          <label key={t.id}>
            <input
              type="checkbox"
              checked={selected.has(t.id)}
              onChange={(e) =>
                setSelected((old) => {
                  const next = new Set(old);
                  e.target.checked ? next.add(t.id) : next.delete(t.id);
                  return next;
                })
              }
            />
            <span>
              {t.title}
              <small>{t.artist}</small>
            </span>
          </label>
        ))}
      </div>
      <button
        className="primary-button"
        disabled={selected.size < 2}
        onClick={() =>
          task(async () => {
            const pool = shuffled(
              playlist.trackIds.filter((id) => selected.has(id)),
            );
            let index = 0;
            await db.playlists.update(playlist.id, {
              trackIds: playlist.trackIds.map((id) =>
                selected.has(id) ? pool[index++] : id,
              ),
              updatedAt: Date.now(),
            });
            notify(tr("Порядок сохранён"));
            onClose();
          })
        }
      >
        {tr("Перемешать выбранные")}
      </button>
    </Modal>
  );
}
