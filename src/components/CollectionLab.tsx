import { PersonalMixes } from "./PersonalMixes";
import { useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { db } from "../core/db";
import {
  smartCollection,
  smartNames,
  queryCollection,
  type SmartRule,
} from "../core/collection";
import { journeys } from "../core/journey";
import { playQueue, seek } from "../core/player";
import { useTaste } from "../core/radio";
import { task } from "../core/ui";
import { tr, getLocale } from "../core/i18n";
import { TrackList, type TrackAction } from "./TrackList";
export function CollectionLab({ onAction }: { onAction: TrackAction }) {
  const tracks = useLiveQuery(() => db.tracks.toArray(), []) || [],
    history = useLiveQuery(() => db.history.toArray(), []) || [];
  const playlists =
    useLiveQuery(() => db.playlists.filter((p) => !p.deleted).toArray(), []) ||
    [];
  const [rule, setRule] = useState<SmartRule>("later"),
    [query, setQuery] = useState(""),
    [tag, setTag] = useState(""),
    [folder, setFolder] = useState("");
  const taste = useTaste();
  const allTags = [
    ...new Set(tracks.filter((t) => !t.deleted).flatMap((t) => t.tags || [])),
  ];
  const list = query
    ? queryCollection(tracks, history, query)
    : tag
      ? tracks.filter((t) => !t.deleted && t.tags?.includes(tag))
      : smartCollection(tracks, history, rule);
  return (
    <section className="collection-lab">
      <h2>{tr("Моя коллекция")}</h2>
      <details className="help-details">
        <summary>{tr("Персональные подборки")}</summary>
        <PersonalMixes tracks={tracks} history={history} />
      </details>
      <div className="button-row">
        {Object.entries(smartNames).map(([key, name]) => (
          <button
            aria-pressed={rule === key && !tag && !query}
            key={key}
            onClick={() => {
              setRule(key as SmartRule);
              setQuery("");
              setTag("");
            }}
          >
            {tr(name)}
          </button>
        ))}
      </div>
      <label>
        {tr("Поиск по коллекции")}
        <input
          placeholder={tr("Например: недавно сохранённое SoundCloud")}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </label>
      <div className="button-row">
        {allTags.map((t) => (
          <button
            aria-pressed={tag === t}
            key={t}
            onClick={() => {
              setTag(tag === t ? "" : t);
              setQuery("");
            }}
          >
            #{t}
          </button>
        ))}
      </div>
      <TrackList tracks={list} onAction={onAction} />
      <details>
        <summary>{tr("Папки плейлистов")}</summary>
        <label>
          {tr("Папка")}
          <input
            value={folder}
            maxLength={80}
            onChange={(e) => setFolder(e.target.value)}
          />
        </label>
        {playlists.map((p) => (
          <div className="button-row" key={p.id}>
            <span>
              {p.folder ? `${p.folder} / ` : ""}
              {p.name}
            </span>
            <button
              onClick={() =>
                task(() =>
                  db.playlists.update(p.id, {
                    folder: folder.trim(),
                    updatedAt: Date.now(),
                  }),
                )
              }
            >
              {tr("Переместить в папку")}
            </button>
          </div>
        ))}
      </details>
      <details>
        <summary>{tr("История очередей")}</summary>
        {journeys().map((j) => (
          <button
            className="source-result"
            key={j.id}
            onClick={() =>
              task(async () => {
                await playQueue(j.queue, j.index);
                seek(j.position);
              })
            }
          >
            <span>
              {j.queue[j.index]?.title}
              <small>
                {new Date(j.at).toLocaleString(getLocale())} · {j.queue.length}
              </small>
            </span>
          </button>
        ))}
      </details>
      <details>
        <summary>{tr("Мои рекомендации")}</summary>
        <label>
          <input
            type="checkbox"
            checked={taste.autoplay}
            onChange={(e) => taste.set({ autoplay: e.target.checked })}
          />
          {tr("Продолжать похожей музыкой")}
        </label>
        <label>
          <input
            type="checkbox"
            checked={taste.avoidLive}
            onChange={(e) => taste.set({ avoidLive: e.target.checked })}
          />
          {tr("Не предлагать концертные версии")}
        </label>
        <label>
          {tr("Больше открытий")}
          <input
            type="range"
            min="0"
            max="1"
            step="0.1"
            value={taste.adventure}
            onChange={(e) => taste.set({ adventure: Number(e.target.value) })}
          />
        </label>
        <p>
          {tr("Подбор по исполнителям и жанрам; звук треков не анализируется.")}
        </p>
        {taste.blockedArtists.map((a) => (
          <button
            key={a}
            onClick={() =>
              taste.set({
                blockedArtists: taste.blockedArtists.filter((x) => x !== a),
              })
            }
          >
            {a} ×
          </button>
        ))}
      </details>
    </section>
  );
}
