import { useEffect, useState } from "react";
import { ArrowRight, Pause, Play } from "lucide-react";
import { usePlayer, togglePlay, playQueue } from "../core/player";
import { useShallow } from "zustand/react/shallow";
import { searchRemote, warmTrack } from "../core/api";
import { personalMix } from "../core/recommendations";
import { allowed } from "../core/radio";
import { tr } from "../core/i18n";
import { task } from "../core/ui";
import type { Track, HistoryItem } from "../core/model";
import { Cover } from "./common";

function ContinueListening() {
  const { track, playing } = usePlayer(
    useShallow((s) => ({ track: s.queue[s.index], playing: s.playing })),
  );
  if (!track) return null;
  return (
    <section
      className="continue-listening"
      aria-label={tr("Продолжить слушать")}
    >
      <button onClick={() => task(togglePlay)}>
        <Cover track={track} size={64} />
        <span>
          <small>
            {playing ? tr("СЕЙЧАС ИГРАЕТ") : tr("Продолжить слушать")}
          </small>
          <strong>{track.title}</strong>
          <small>{track.artist}</small>
        </span>
        {playing ? (
          <Pause size={22} fill="currentColor" />
        ) : (
          <Play size={22} fill="currentColor" />
        )}
      </button>
    </section>
  );
}
let homeCache: { tracks: Track[]; at: number } | undefined;
export function Home({
  tracks,
  history,
  recent,
  onSearch,
}: {
  tracks: Track[];
  history: HistoryItem[];
  recent: Track[];
  onSearch: () => void;
}) {
  const [suggestions, setSuggestions] = useState<Track[]>(
    homeCache?.tracks || [],
  );
  const [loading, setLoading] = useState(false);
  const personal =
    tracks.length >= 3
      ? personalMix(tracks, history).filter(allowed).slice(0, 6)
      : [];
  useEffect(() => {
    if (personal.length || (homeCache && Date.now() - homeCache.at < 1800000))
      return;
    const controller = new AbortController();
    setLoading(true);
    searchRemote("indie alternative music", "soundcloud", controller.signal)
      .then((found) => {
        if (controller.signal.aborted) return;
        homeCache = {
          tracks: found.filter(allowed).slice(0, 6),
          at: Date.now(),
        };
        setSuggestions(homeCache.tracks);
      })
      .catch(() => {})
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [!!personal.length]);
  const recommended = personal.length ? personal : suggestions;
  const shelf = (items: Track[]) => (
    <div className="music-shelf">
      {items.map((t, i) => (
        <button
          className="music-tile"
          key={t.id}
          onPointerEnter={() => void warmTrack(t)}
          onFocus={() => void warmTrack(t)}
          onClick={() => task(() => playQueue(items, i))}
        >
          <Cover track={t} size={180} />
          <strong>{t.title}</strong>
          <small>{t.artist}</small>
        </button>
      ))}
    </div>
  );
  return (
    <div className="listening-home">
      <h1>{tr("Главная")}</h1>
      <ContinueListening />
      {!!recent.length && (
        <section>
          <div className="section-heading">
            <h2>{tr("Снова послушать")}</h2>
          </div>
          {shelf(recent)}
        </section>
      )}
      <section>
        <div className="section-heading">
          <h2>{tr("Для тебя")}</h2>
          <button
            className="text-button"
            aria-label={tr("Найти музыку")}
            onClick={onSearch}
          >
            {tr("Поиск")}
            <ArrowRight size={16} />
          </button>
        </div>
        {recommended.length ? (
          shelf(recommended)
        ) : loading ? (
          <div className="music-shelf" aria-label={tr("Загрузка…")}>
            {[0, 1, 2].map((i) => (
              <div key={i} className="music-skeleton" />
            ))}
          </div>
        ) : (
          <button className="discovery-entry" onClick={onSearch}>
            <Play />
            <span>{tr("Найти музыку")}</span>
            <ArrowRight />
          </button>
        )}
      </section>
    </div>
  );
}
