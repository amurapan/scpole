import { useEffect, useRef, useState } from "react";
import { parseTrackText, type ImportRow } from "../core/transfer";
import { findRecording } from "../core/playlist-import";
import { api } from "../core/api";
import { catalogConnection } from "../core/catalog";
import { createPlaylist, db, saveTrack } from "../core/db";
import type { Track } from "../core/model";
import { tr } from "../core/i18n";
export function PlaylistTransfer({
  onImported,
}: {
  onImported: (id: string) => void;
}) {
  const [text, setText] = useState(""),
    [url, setUrl] = useState(""),
    [name, setName] = useState(tr("Мой импорт")),
    [source, setSource] = useState<"youtube" | "soundcloud">("soundcloud"),
    [rows, setRows] = useState<
      {
        row: ImportRow;
        track: Track | null;
        selected: boolean;
        error?: string;
      }[]
    >([]),
    [progress, setProgress] = useState(""),
    [error, setError] = useState("");
  const abort = useRef<AbortController | null>(null),
    mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      abort.current?.abort();
    };
  }, []);
  async function find() {
    abort.current?.abort();
    const controller = new AbortController();
    abort.current = controller;
    setError("");
    setRows([]);
    try {
      let input: ImportRow[];
      if (url.trim()) {
        setProgress(tr("Читаем плейлист…"));
        const result = await api<{ name: string; tracks: ImportRow[] }>(
          "/import/yandex",
          {
            method: "POST",
            body: JSON.stringify({ url }),
            signal: controller.signal,
          },
          25000,
          await catalogConnection(),
        );
        input = result.tracks;
        setName(result.name);
      } else input = parseTrackText(text);
      if (!input.length) throw Error(tr("Список пуст"));
      for (let i = 0; i < input.length; i++) {
        controller.signal.throwIfAborted();
        setProgress(`${i + 1} / ${input.length}`);
        const row = input[i];
        let track: Track | null = null,
          problem = "";
        try {
          track = await findRecording(
            {
              id: `transfer_${i}`,
              title: row.title,
              artist: row.artist,
              duration: row.duration,
              album: "",
              genre: "",
              source: "spotify",
              sourceUrl: url || undefined,
              liked: false,
              addedAt: Date.now(),
              updatedAt: Date.now(),
              deleted: false,
            },
            source,
            controller.signal,
          );
        } catch (e) {
          if (controller.signal.aborted) throw e;
          problem = (e as Error).message;
        }
        if (mounted.current)
          setRows((old) => [
            ...old,
            { row, track, selected: !!track, error: problem },
          ]);
      }
    } catch (e) {
      if (mounted.current && !controller.signal.aborted)
        setError((e as Error).message);
    } finally {
      if (mounted.current) setProgress("");
    }
  }
  async function save() {
    setError("");
    setProgress(tr("Сохраняем…"));
    try {
      const tracks = rows
        .filter((r) => r.selected && r.track)
        .map((r) => r.track!);
      if (!tracks.length) throw Error(tr("Выбери найденные записи"));
      for (const track of tracks) await saveTrack(track);
      const playlist = await createPlaylist(name, [
        ...new Set(tracks.map((t) => t.id)),
      ]);
      await db.playlists.update(playlist.id, {
        description: url ? `Импорт: ${url}` : tr("Импорт из текстового списка"),
        updatedAt: Date.now(),
      });
      onImported(playlist.id);
    } catch (e) {
      if (mounted.current) setError((e as Error).message);
    } finally {
      if (mounted.current) setProgress("");
    }
  }
  return (
    <details className="help-details transfer-panel">
      <summary>{tr("Яндекс Музыка и текстовый список")}</summary>
      <p>
        {tr(
          "Переносим названия и ищем доступные записи. Перед сохранением проверь найденные версии; неподтверждённые совпадения не добавляются.",
        )}
      </p>
      <label className="field">
        {tr("Публичный плейлист Яндекс Музыки")}
        <input
          type="url"
          value={url}
          maxLength={2048}
          onChange={(e) => setUrl(e.target.value)}
          placeholder="https://music.yandex.ru/users/…/playlists/…"
          disabled={!!progress}
        />
      </label>
      <label className="field">
        {tr("Или список: исполнитель — название")}
        <textarea
          rows={6}
          value={text}
          maxLength={1000000}
          onChange={(e) => setText(e.target.value)}
          disabled={!!progress || !!url}
        />
      </label>
      <label className="field">
        TXT / CSV
        <input
          type="file"
          accept=".txt,.csv,text/plain,text/csv"
          disabled={!!progress}
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) {
              if (f.size > 2 * 1024 * 1024) setError(tr("Максимум 2 МБ"));
              else
                void f
                  .text()
                  .then((value) => {
                    setText(value);
                    setUrl("");
                  })
                  .catch((e) => setError(e.message));
            }
            e.target.value = "";
          }}
        />
      </label>
      <label className="field">
        {tr("Где искать")}
        <select
          value={source}
          disabled={!!progress}
          onChange={(e) => setSource(e.target.value as typeof source)}
        >
          <option value="soundcloud">SoundCloud</option>
          <option value="youtube">YouTube</option>
        </select>
      </label>
      <div className="button-row">
        <button
          className="secondary-button"
          disabled={!!progress || (!text.trim() && !url.trim())}
          onClick={() => void find()}
        >
          {tr("Найти записи")}
        </button>
        {progress && (
          <button onClick={() => abort.current?.abort()}>
            {tr("Остановить")}
          </button>
        )}
      </div>
      {progress && <p role="status">{progress}</p>}
      {rows.length > 0 && (
        <>
          <div className="transfer-results">
            {rows.map((r, i) => (
              <label key={i}>
                <input
                  type="checkbox"
                  checked={r.selected}
                  disabled={!r.track || !!progress}
                  onChange={(e) =>
                    setRows((old) =>
                      old.map((x, j) =>
                        j === i ? { ...x, selected: e.target.checked } : x,
                      ),
                    )
                  }
                />
                <span>
                  {r.row.artist} — {r.row.title}
                  <small>
                    {r.track
                      ? `${r.track.artist} — ${r.track.title}`
                      : r.error || tr("Уверенное совпадение не найдено")}
                  </small>
                </span>
              </label>
            ))}
          </div>
          <label className="field">
            {tr("Название плейлиста")}
            <input
              value={name}
              maxLength={100}
              onChange={(e) => setName(e.target.value)}
            />
          </label>
          <button
            className="primary-button"
            disabled={
              !!progress || !name.trim() || !rows.some((r) => r.selected)
            }
            onClick={() => void save()}
          >
            {tr("Сохранить выбранные")} ({rows.filter((r) => r.selected).length}
            )
          </button>
        </>
      )}
      {error && <p role="alert">{error}</p>}
    </details>
  );
}
