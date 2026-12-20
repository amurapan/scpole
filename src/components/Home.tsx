import { useEffect, useState } from "react";
import {
  ArrowRight,
  AudioLines,
  Pause,
  Play,
  Plus,
  Radio,
  SkipForward,
  SlidersHorizontal,
} from "lucide-react";
import { useShallow } from "zustand/react/shallow";
import { playQueue, togglePlay, usePlayer, next } from "../core/player";
import { searchRemote, warmTrack } from "../core/api";
import { hasBuiltInCatalog } from "../core/catalog";
import { useSettings } from "../core/settings";
import { personalMix } from "../core/recommendations";
import { allowed } from "../core/radio";
import { tr } from "../core/i18n";
import { task } from "../core/ui";
import type { Track, HistoryItem } from "../core/model";
import { demoTracks, sampleFor } from "../core/sampler";
import { Cover } from "./common";

let homeCache: { tracks: Track[]; at: number } | undefined;

export function RecordShelf({ items }: { items: Track[] }) {
  const now = usePlayer((s) => (s.playing ? s.queue[s.index]?.id : undefined));
  return (
    <div className="music-shelf field-shelf">
      {items.map((t, i) => (
        <button
          className="music-tile"
          key={t.id}
          aria-pressed={now === t.id}
          onPointerEnter={() => void warmTrack(t)}
          onFocus={() => void warmTrack(t)}
          onClick={() =>
            task(now === t.id ? togglePlay : () => playQueue(items, i))
          }
        >
          <span className="tile-art">
            <Cover track={t} size={180} />
            <span>
              {now === t.id ? (
                <Pause size={18} fill="currentColor" />
              ) : (
                <Play size={18} fill="currentColor" />
              )}
            </span>
          </span>
          <strong>{t.title}</strong>
          <small>{sampleFor(t.id) ? t.genre : t.artist}</small>
        </button>
      ))}
    </div>
  );
}

export function Home({
  tracks,
  history,
  recent,
  onSearch,
  onStudio,
  onImport,
}: {
  tracks: Track[];
  history: HistoryItem[];
  recent: Track[];
  onSearch: () => void;
  onStudio: () => void;
  onImport: () => void;
}) {
  const { track, playing, hasNext } = usePlayer(
    useShallow((s) => ({
      track: s.queue[s.index],
      playing: s.playing,
      hasNext: !!s.queue[s.index + 1],
    })),
  );
  const [suggestions, setSuggestions] = useState<Track[]>(
    homeCache?.tracks || [],
  );
  const server = useSettings((s) => s.serverUrl);
  const personal =
    tracks.length >= 3
      ? personalMix(tracks, history).filter(allowed).slice(0, 6)
      : tracks.filter((t) => t.source !== "spotify").slice(0, 6);
  useEffect(() => {
    if (
      personal.length ||
      (!server && !hasBuiltInCatalog()) ||
      (homeCache && Date.now() - homeCache.at < 1800000)
    )
      return;
    const controller = new AbortController();
    searchRemote("indie alternative music", "soundcloud", controller.signal)
      .then((found) => {
        if (controller.signal.aborted) return;
        homeCache = {
          tracks: found.filter(allowed).slice(0, 6),
          at: Date.now(),
        };
        setSuggestions(homeCache.tracks);
      })
      .catch(() => {});
    return () => controller.abort();
  }, [!!personal.length, server]);
  const recommended = personal.length
    ? personal
    : suggestions.length
      ? suggestions
      : demoTracks;
  const featured = track || recommended[0];
  const demo = sampleFor(featured.id);
  const [offset, setOffset] = useState(0);
  const current = track || recommended[offset % recommended.length];
  const isDemo = sampleFor(current.id);
  const selected = track ? playing : false;
  return (
    <div className="listening-home">
      <div className="field-title">
        <h1>{tr("Главная")}</h1>
        <button onClick={onImport}>
          <Plus size={17} />
          {tr("Добавить музыку")}
        </button>
      </div>
      <div className={"field-feature" + (selected ? " is-playing" : "")}>
        <div className="field-copy">
          <span className="field-eyebrow">
            <AudioLines size={18} />
            {selected
              ? tr("СЕЙЧАС ИГРАЕТ")
              : track
                ? tr("Продолжить слушать")
                : demo
                  ? tr("Демоколлекция")
                  : tr("Для тебя")}
          </span>
          <strong dir="auto">{current.title}</strong>
          <p dir="auto">
            {current.artist}
            {current.genre && "  /  " + current.genre}
          </p>
          <div className="field-actions">
            <button
              aria-label={
                (selected ? tr("Пауза") : tr("Воспроизвести")) +
                " " +
                current.title
              }
              className="listen"
              onClick={() =>
                task(
                  track
                    ? togglePlay
                    : () => playQueue(recommended, offset % recommended.length),
                )
              }
            >
              {selected ? (
                <Pause size={16} fill="currentColor" />
              ) : (
                <Play size={16} fill="currentColor" />
              )}
              {selected ? tr("Пауза") : tr("Воспроизвести")}
            </button>
            {(!track || hasNext) && (
              <button
                aria-label={tr("Далее")}
                onClick={() =>
                  track
                    ? task(next)
                    : setOffset((offset + 1) % recommended.length)
                }
              >
                <SkipForward size={18} fill="currentColor" />
              </button>
            )}
            <button
              className="field-studio"
              onClick={onStudio}
              aria-label={tr("Твоё пространство")}
            >
              <SlidersHorizontal size={18} />
              <span>{tr("Студия")}</span>
            </button>
          </div>
        </div>
        {(!isDemo || current.id !== demoTracks[0].id) && (
          <div className="feature-cover">
            <Cover track={current} size={220} />
          </div>
        )}
      </div>
      <section>
        <div className="section-heading">
          <h2>
            {recommended === demoTracks ? tr("Демоколлекция") : tr("Для тебя")}
          </h2>
          <button
            className="text-button"
            aria-label={tr("Найти музыку")}
            onClick={onSearch}
          >
            {tr("Поиск")}
            <ArrowRight size={16} />
          </button>
        </div>
        <RecordShelf items={recommended} />
      </section>
      {!!recent.length && (
        <section>
          <div className="section-heading">
            <h2>{tr("Снова послушать")}</h2>
          </div>
          <RecordShelf items={recent} />
        </section>
      )}
      <button className="wave-link" onClick={onStudio}>
        <Radio />
        <span>
          <strong>{tr("МОЯ ВОЛНА")}</strong>
          <small>{tr("Волна, моменты, голос и твой звук")}</small>
        </span>
        <ArrowRight />
      </button>
    </div>
  );
}
