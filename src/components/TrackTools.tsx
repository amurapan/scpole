import { saveArtwork } from "../core/artwork";
import { useEffect, useState, useRef } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { db } from "../core/db";
import { updateCollection } from "../core/journey";
import { radioTracks, alternativeTracks, useTaste } from "../core/radio";
import { recordingVersion } from "../core/collection";
import { playQueue, seek, usePlayer } from "../core/player";
import type { Track } from "../core/model";
import { formatTime, sourceNames } from "../core/model";
import { task, notify } from "../core/ui";
import { tr, localizeError } from "../core/i18n";
import { Modal, Cover } from "./common";
export function TrackTools({
  track,
  onClose,
}: {
  track: Track;
  onClose: () => void;
}) {
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => request.current?.abort(), []);
  const stored = useLiveQuery(() => db.tracks.get(track.id), [track.id]);
  const t = stored || track;
  const [note, setNote] = useState(t.note || ""),
    [tags, setTags] = useState((t.tags || []).join(", ")),
    [label, setLabel] = useState("");
  const [results, setResults] = useState<Track[]>([]),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const taste = useTaste(),
    activeId = usePlayer((s) => s.queue[s.index]?.id);
  useEffect(() => {
    if (stored) {
      setNote(stored.note || "");
      setTags((stored.tags || []).join(", "));
    }
  }, [stored?.id]);
  const blocked = taste.blockedArtists.includes(t.artist.toLocaleLowerCase());
  async function find(radio: boolean) {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setBusy(true);
    setError("");
    try {
      const found = await (radio
        ? radioTracks(t, [], controller.signal)
        : alternativeTracks(t, controller.signal));
      if (!controller.signal.aborted) setResults(found);
    } catch (e) {
      if (!controller.signal.aborted) setError(String(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal title={tr("Трек и открытия")} onClose={onClose}>
      <div className="context-summary">
        <Cover track={t} size={64} />
        <span>
          {t.title}
          <small>{t.artist}</small>
        </span>
      </div>
      <div className="button-row">
        <button
          onClick={() =>
            task(() => updateCollection(t, { listenLater: !t.listenLater }))
          }
        >
          {tr(t.listenLater ? "Убрать из «Позже»" : "Послушать позже")}
        </button>
        <button disabled={busy} onClick={() => void find(true)}>
          {tr("Радио по треку")}
        </button>
        <button disabled={busy} onClick={() => void find(false)}>
          {tr("Другие источники и версии")}
        </button>
      </div>
      {t.artwork && (
        <button onClick={() => task(() => saveArtwork(t))}>
          {tr("Сохранить обложку")}
        </button>
      )}
      <label>
        {tr("Язык трека")}
        <select
          value={t.language || ""}
          onChange={(e) =>
            task(() =>
              updateCollection(t, { language: e.target.value || undefined }),
            )
          }
        >
          <option value="">{tr("Не указан")}</option>
          {[
            ["ru", "Русский"],
            ["en", "English"],
            ["es", "Español"],
            ["fr", "Français"],
            ["de", "Deutsch"],
            ["ja", "日本語"],
          ].map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      </label>
      <button
        onClick={() =>
          task(() =>
            updateCollection(t, { superliked: !t.superliked, liked: true }),
          )
        }
      >
        {tr(t.superliked ? "Убрать суперлайк" : "Суперлайк")}
      </button>
      <label>
        {tr("Теги через запятую")}
        <input
          value={tags}
          maxLength={3200}
          onChange={(e) => setTags(e.target.value)}
        />
      </label>
      <label>
        {tr("Моя заметка")}
        <textarea
          value={note}
          maxLength={5000}
          onChange={(e) => setNote(e.target.value)}
        />
      </label>
      <button
        className="primary-button"
        onClick={() =>
          task(async () => {
            await updateCollection(t, {
              note,
              tags: [
                ...new Set(
                  tags
                    .split(",")
                    .map((s) => s.trim().slice(0, 80))
                    .filter(Boolean),
                ),
              ].slice(0, 40),
            });
            notify(tr("Сохранено"));
          })
        }
      >
        {tr("Сохранить")}
      </button>
      <h3>{tr("Закладки")}</h3>
      <input
        aria-label={tr("Подпись закладки")}
        value={label}
        maxLength={500}
        onChange={(e) => setLabel(e.target.value)}
      />
      <button
        disabled={activeId !== t.id || (t.bookmarks?.length || 0) >= 200}
        onClick={() =>
          task(() =>
            updateCollection(t, {
              bookmarks: [
                ...(t.bookmarks || []),
                {
                  id: crypto.randomUUID(),
                  position: usePlayer.getState().position,
                  text: label,
                },
              ],
            }),
          )
        }
      >
        {tr("Запомнить этот момент")} · <BookmarkClock />
      </button>
      {(t.bookmarks || []).map((b) => (
        <div className="button-row" key={b.id}>
          <button
            onClick={() =>
              task(async () => {
                if (activeId !== t.id) await playQueue([t]);
                seek(b.position);
              })
            }
          >
            {formatTime(b.position)} · {b.text}
          </button>
          <button
            aria-label={tr("Удалить закладку")}
            onClick={() =>
              task(() =>
                updateCollection(t, {
                  bookmarks: t.bookmarks!.filter((x) => x.id !== b.id),
                }),
              )
            }
          >
            ×
          </button>
        </div>
      ))}
      <button
        onClick={() =>
          taste.set({
            blockedArtists: blocked
              ? taste.blockedArtists.filter(
                  (a) => a !== t.artist.toLocaleLowerCase(),
                )
              : [...taste.blockedArtists, t.artist.toLocaleLowerCase()],
          })
        }
      >
        {tr(
          blocked
            ? "Снова рекомендовать исполнителя"
            : "Не рекомендовать исполнителя",
        )}
      </button>
      {busy && <p role="status">{tr("Подбираем музыку…")}</p>}
      {error && (
        <p role="alert">{localizeError(error.replace(/^Error:\s*/, ""))}</p>
      )}
      {results.length > 0 && (
        <>
          <p>
            {tr(
              "Версии могут отличаться. Выбери запись перед воспроизведением.",
            )}
          </p>
          {results.map((r) => (
            <button
              className="source-result"
              key={r.id}
              onClick={() => task(() => playQueue(results, results.indexOf(r)))}
            >
              <Cover track={r} />
              <span>
                {r.title}
                <small>
                  {r.artist} · {sourceNames[r.source]} ·{" "}
                  {recordingVersion(r.title)}
                </small>
              </span>
            </button>
          ))}
        </>
      )}
    </Modal>
  );
}

function BookmarkClock() {
  const seconds = usePlayer((s) => Math.floor(s.position));
  return <>{formatTime(seconds)}</>;
}
