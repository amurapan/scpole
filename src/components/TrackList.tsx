import { groupRecordings } from "../core/collection";
const TrackTools = lazy(() =>
  import("./TrackTools").then((m) => ({ default: m.TrackTools })),
);
import { tr } from "../core/i18n";
import { lazy, Suspense, useMemo, useState } from "react";
import { VirtualRows } from "./VirtualRows";
import {
  Play,
  Heart,
  MoreHorizontal,
  ListPlus,
  Download,
  Plus,
  Trash2,
  Pencil,
  ArrowUp,
  ArrowDown,
  Check,
  Clock3,
  ExternalLink,
} from "lucide-react";
import { useLiveQuery } from "dexie-react-hooks";
import { db, toggleLike } from "../core/db";
import { type Track, formatTime, sourceNames } from "../core/model";
import { playQueue, usePlayer, addToQueue } from "../core/player";
import { downloadTrack, warmTrack } from "../core/api";
import { task, notify } from "../core/ui";
import { Cover, Modal } from "./common";
export type TrackAction = (
  action: "playlist" | "edit" | "delete",
  track: Track,
) => void;
export function TrackList({
  tracks: inputTracks,
  onAction,
  onRemove,
  onMove,
  emptyText = tr("Здесь пока нет треков"),
}: {
  tracks: Track[];
  onAction: TrackAction;
  onRemove?: (id: string) => void;
  onMove?: (index: number, delta: number) => void;
  emptyText?: string;
}) {
  const [versions, setVersions] = useState<Record<string, string>>({});
  const groups = useMemo(
    () =>
      onMove || onRemove
        ? inputTracks.map((t) => [t])
        : groupRecordings(inputTracks),
    [inputTracks, !!onMove, !!onRemove],
  );
  const tracks = useMemo(
    () => groups.map((g) => g.find((t) => t.id === versions[g[0].id]) || g[0]),
    [groups, versions],
  );
  const [tools, setTools] = useState<Track | null>(null);
  const [menu, setMenu] = useState<Track | null>(null);
  const [saving, setSaving] = useState<string | null>(null);
  const activeId = usePlayer((s) => s.queue[s.index]?.id);
  const playing = usePlayer((s) => s.playing);
  const liked = useLiveQuery(() => db.tracks.toArray(), []);
  const offline = useLiveQuery(() => db.media.toCollection().primaryKeys(), []);
  const favorites = new Set(
    liked?.filter((t) => t.liked && !t.deleted).map((t) => t.id),
  );
  const downloaded = new Set(offline);
  if (!tracks.length) return <p className="list-empty">{emptyText}</p>;
  return (
    <>
      <div className="track-table" role="list" aria-label={tr("Треки")}>
        <div className="track-header">
          <span>#</span>
          <span>{tr("Название")}</span>
          <span className="album-cell">{tr("Альбом / источник")}</span>
          <span />
          <span>
            <Clock3 size={14} />
          </span>
          <span />
        </div>
        <VirtualRows
          count={tracks.length}
          render={(i) => {
            const track = tracks[i];
            const active = activeId === track.id;
            return (
              <div
                className={`track-row ${active ? "active" : ""}`}
                onPointerEnter={() => void warmTrack(track)}
                onFocus={() => void warmTrack(track)}
                onTouchStart={() => void warmTrack(track)}
                role="listitem"
                aria-posinset={i + 1}
                aria-setsize={tracks.length}
                key={`${track.id}-${i}`}
              >
                <button
                  className="track-number"
                  aria-hidden="true"
                  tabIndex={-1}
                  aria-label={tr("Воспроизвести {0}", { "0": track.title })}
                  disabled={track.source === "spotify"}
                  onClick={() => task(() => playQueue(tracks, i))}
                >
                  {active && playing ? (
                    <span className="equal-bars">
                      <i />
                      <i />
                      <i />
                    </span>
                  ) : (
                    <>
                      <span>{i + 1}</span>
                      <Play size={15} fill="currentColor" />
                    </>
                  )}
                </button>
                <button
                  className="track-info"
                  aria-label={tr("Воспроизвести {0}", { "0": track.title })}
                  disabled={track.source === "spotify"}
                  onClick={() => task(() => playQueue(tracks, i))}
                  title={`${track.title} — ${track.artist}`}
                >
                  <Cover track={track} />
                  <span>
                    <strong>{track.title}</strong>
                    <small>
                      {downloaded.has(track.id) && <Download size={11} />}{" "}
                      {track.artist}
                      {track.source === "spotify" &&
                        tr(" \u00B7 Нет найденной записи")}
                    </small>
                  </span>
                </button>
                <span className="album-cell">
                  {groups[i].length > 1 ? (
                    <select
                      aria-label={tr("Источник: {0}", { "0": track.title })}
                      value={track.id}
                      onChange={(e) =>
                        setVersions((v) => ({
                          ...v,
                          [groups[i][0].id]: e.target.value,
                        }))
                      }
                    >
                      {groups[i].map((t) => (
                        <option key={t.id} value={t.id}>
                          {sourceNames[t.source]} · {formatTime(t.duration)}
                        </option>
                      ))}
                    </select>
                  ) : (
                    track.album || sourceNames[track.source]
                  )}
                </span>
                <button
                  className={`icon-button favorite ${favorites.has(track.id) ? "selected" : ""}`}
                  aria-label={`${favorites.has(track.id) ? tr("Убрать из любимых") : tr("Добавить в любимые")}: ${track.title}`}
                  onClick={() =>
                    task(async () => {
                      const t = await db.tracks.get(track.id);
                      await toggleLike(t || track);
                    })
                  }
                >
                  <Heart
                    size={17}
                    fill={favorites.has(track.id) ? "currentColor" : "none"}
                  />
                </button>
                <span className="track-duration">
                  {track.duration ? formatTime(track.duration) : "—"}
                </span>
                <button
                  className="icon-button"
                  aria-label={tr("Действия: {0}", { "0": track.title })}
                  onClick={() => setMenu(track)}
                >
                  <MoreHorizontal size={20} />
                </button>
              </div>
            );
          }}
        />
      </div>
      <Suspense fallback={null}>
        {tools && <TrackTools track={tools} onClose={() => setTools(null)} />}
        {menu && (
          <Modal title={menu.title} onClose={() => setMenu(null)}>
            <div className="context-summary">
              <Cover track={menu} size={64} />
              <span>
                {menu.artist}
                <small>{sourceNames[menu.source]}</small>
              </span>
            </div>
            <div className="action-list">
              <button
                onClick={() =>
                  task(async () => {
                    await toggleLike((await db.tracks.get(menu.id)) || menu);
                    setMenu(null);
                  })
                }
              >
                <Heart />
                {favorites.has(menu.id)
                  ? tr("Убрать из любимых")
                  : tr("Добавить в любимые")}
              </button>
              {(groups.find((g) => g.some((t) => t.id === menu.id)) || [])
                .length > 1 && (
                <label>
                  {tr("Альбом / источник")}
                  <select
                    aria-label={tr("Источник: {0}", { "0": menu.title })}
                    value={menu.id}
                    onChange={(e) => {
                      const group = groups.find((g) =>
                        g.some((t) => t.id === menu.id),
                      )!;
                      const chosen = group.find(
                        (t) => t.id === e.target.value,
                      )!;
                      setVersions((v) => ({ ...v, [group[0].id]: chosen.id }));
                      setMenu(chosen);
                    }}
                  >
                    {groups
                      .find((g) => g.some((t) => t.id === menu.id))!
                      .map((t) => (
                        <option key={t.id} value={t.id}>
                          {sourceNames[t.source]} · {formatTime(t.duration)}
                        </option>
                      ))}
                  </select>
                </label>
              )}
              <button
                onClick={() => {
                  setTools(menu);
                  setMenu(null);
                }}
              >
                {tr("Трек и открытия")}
              </button>
              <button
                disabled={menu.source === "spotify"}
                onClick={() => {
                  task(() => addToQueue(menu, true));
                  setMenu(null);
                  notify(tr("Будет играть следующим"));
                }}
              >
                <ListPlus />
                {tr("Играть следующим")}
              </button>
              <button
                disabled={menu.source === "spotify"}
                onClick={() => {
                  task(() => addToQueue(menu));
                  setMenu(null);
                  notify(tr("Добавлено в очередь"));
                }}
              >
                <Plus />
                {tr("Добавить в очередь")}
              </button>
              <button
                onClick={() => {
                  onAction("playlist", menu);
                  setMenu(null);
                }}
              >
                <ListPlus />
                {tr("Добавить в плейлист")}
              </button>
              <button
                disabled={
                  menu.source === "spotify" ||
                  downloaded.has(menu.id) ||
                  saving === menu.id
                }
                onClick={() => {
                  setSaving(menu.id);
                  task(async () => {
                    try {
                      await downloadTrack(menu);
                      notify(tr("Доступно без интернета"));
                      setMenu(null);
                    } finally {
                      setSaving(null);
                    }
                  });
                }}
              >
                {downloaded.has(menu.id) ? <Check /> : <Download />}
                {saving === menu.id
                  ? tr("Сохраняем\u2026")
                  : downloaded.has(menu.id)
                    ? tr("Уже доступно офлайн")
                    : tr("Сохранить офлайн")}
              </button>
              <button
                onClick={() => {
                  onAction("edit", menu);
                  setMenu(null);
                }}
              >
                <Pencil />
                {tr("Редактировать информацию")}
              </button>
              {menu.originalUrl && (
                <a href={menu.originalUrl} target="_blank" rel="noreferrer">
                  <ExternalLink />
                  {tr("Оригинал в Spotify")}
                </a>
              )}
              {menu.sourceUrl && (
                <a href={menu.sourceUrl} target="_blank" rel="noreferrer">
                  <ExternalLink />
                  {tr("Открыть оригинал")}
                </a>
              )}
              {onMove && (
                <>
                  <button
                    disabled={tracks.findIndex((t) => t.id === menu.id) === 0}
                    onClick={() => {
                      onMove(
                        tracks.findIndex((t) => t.id === menu.id),
                        -1,
                      );
                      setMenu(null);
                    }}
                  >
                    <ArrowUp />
                    {tr("Выше в плейлисте")}
                  </button>
                  <button
                    disabled={
                      tracks.findIndex((t) => t.id === menu.id) ===
                      tracks.length - 1
                    }
                    onClick={() => {
                      onMove(
                        tracks.findIndex((t) => t.id === menu.id),
                        1,
                      );
                      setMenu(null);
                    }}
                  >
                    <ArrowDown />
                    {tr("Ниже в плейлисте")}
                  </button>
                </>
              )}
              {onRemove && (
                <button
                  onClick={() => {
                    onRemove(menu.id);
                    setMenu(null);
                  }}
                >
                  <Trash2 />
                  {tr("Убрать из плейлиста")}
                </button>
              )}
              <button
                className="danger"
                onClick={() => {
                  onAction("delete", menu);
                  setMenu(null);
                }}
              >
                <Trash2 />
                {tr("Удалить из библиотеки")}
              </button>
            </div>
          </Modal>
        )}
      </Suspense>
    </>
  );
}
