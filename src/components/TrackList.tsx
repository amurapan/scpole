import { useState } from "react";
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
  tracks,
  onAction,
  onRemove,
  onMove,
  emptyText = "Здесь пока нет треков",
}: {
  tracks: Track[];
  onAction: TrackAction;
  onRemove?: (id: string) => void;
  onMove?: (index: number, delta: number) => void;
  emptyText?: string;
}) {
  const [menu, setMenu] = useState<Track | null>(null);
  const [saving, setSaving] = useState<string | null>(null);
  const s = usePlayer();
  const liked = useLiveQuery(() => db.tracks.toArray(), []);
  const offline = useLiveQuery(() => db.media.toCollection().primaryKeys(), []);
  const favorites = new Set(
    liked?.filter((t) => t.liked && !t.deleted).map((t) => t.id),
  );
  const downloaded = new Set(offline);
  if (!tracks.length) return <p className="list-empty">{emptyText}</p>;
  return (
    <>
      <div className="track-table" role="list" aria-label="Треки">
        <div className="track-header">
          <span>#</span>
          <span>Название</span>
          <span className="album-cell">Альбом / источник</span>
          <span />
          <span>
            <Clock3 size={14} />
          </span>
          <span />
        </div>
        {tracks.map((track, i) => {
          const active = s.queue[s.index]?.id === track.id;
          return (
            <div
              className={`track-row ${active ? "active" : ""}`}
              onPointerEnter={() => void warmTrack(track)}
              onFocus={() => void warmTrack(track)}
              onTouchStart={() => void warmTrack(track)}
              role="listitem"
              key={`${track.id}-${i}`}
            >
              <button
                className="track-number"
                aria-label={`Воспроизвести ${track.title}`}
                disabled={track.source === "spotify"}
                onClick={() => task(() => playQueue(tracks, i))}
              >
                {active && s.playing ? (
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
                    {track.source === "spotify" && " · Нет найденной записи"}
                  </small>
                </span>
              </button>
              <span className="album-cell">
                {track.album || sourceNames[track.source]}
              </span>
              <button
                className={`icon-button favorite ${favorites.has(track.id) ? "selected" : ""}`}
                aria-label={`${favorites.has(track.id) ? "Убрать из любимых" : "Добавить в любимые"}: ${track.title}`}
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
                aria-label={`Действия: ${track.title}`}
                onClick={() => setMenu(track)}
              >
                <MoreHorizontal size={20} />
              </button>
            </div>
          );
        })}
      </div>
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
              disabled={menu.source === "spotify"}
              onClick={() => {
                task(() => addToQueue(menu, true));
                setMenu(null);
                notify("Будет играть следующим");
              }}
            >
              <ListPlus />
              Играть следующим
            </button>
            <button
              disabled={menu.source === "spotify"}
              onClick={() => {
                task(() => addToQueue(menu));
                setMenu(null);
                notify("Добавлено в очередь");
              }}
            >
              <Plus />
              Добавить в очередь
            </button>
            <button
              onClick={() => {
                onAction("playlist", menu);
                setMenu(null);
              }}
            >
              <ListPlus />
              Добавить в плейлист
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
                    notify("Доступно без интернета");
                    setMenu(null);
                  } finally {
                    setSaving(null);
                  }
                });
              }}
            >
              {downloaded.has(menu.id) ? <Check /> : <Download />}
              {saving === menu.id
                ? "Сохраняем…"
                : downloaded.has(menu.id)
                  ? "Уже доступно офлайн"
                  : "Сохранить офлайн"}
            </button>
            <button
              onClick={() => {
                onAction("edit", menu);
                setMenu(null);
              }}
            >
              <Pencil />
              Редактировать информацию
            </button>
            {menu.originalUrl && (
              <a href={menu.originalUrl} target="_blank" rel="noreferrer">
                <ExternalLink />
                Оригинал в Spotify
              </a>
            )}
            {menu.sourceUrl && (
              <a href={menu.sourceUrl} target="_blank" rel="noreferrer">
                <ExternalLink />
                Открыть оригинал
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
                  Выше в плейлисте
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
                  Ниже в плейлисте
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
                Убрать из плейлиста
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
              Удалить из библиотеки
            </button>
          </div>
        </Modal>
      )}
    </>
  );
}
