import { usePlaybackView } from "../core/playback-view";
import { useEffect, useRef, useState } from "react";
import { searchRemote } from "../core/api";
import {
  playQueue,
  pause,
  seek,
  usePlayer,
  next,
  previous,
  togglePlay,
} from "../core/player";
import { db, toggleLike } from "../core/db";
import { useLiveQuery } from "dexie-react-hooks";
import { useTaste, allowed } from "../core/radio";
import type { Track } from "../core/model";
import { tr, localizeError } from "../core/i18n";
import { task } from "../core/ui";
import { Cover } from "./common";
import { TrackList, type TrackAction } from "./TrackList";
const activities = {
  work: ["focus ambient", "instrumental study", "minimal electronic"],
  walk: ["indie folk", "chill soul", "indie dance"],
  workout: ["upbeat rock", "drum bass workout", "energetic electronic"],
  sleep: ["sleep ambient", "soft piano", "gentle acoustic"],
};
export function ExploreLab({ onAction }: { onAction: TrackAction }) {
  const [activity, setActivity] = useState<keyof typeof activities>("work"),
    [energy, setEnergy] = useState(0),
    [instrumental, setInstrumental] = useState(true),
    [tracks, setTracks] = useState<Track[]>([]),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [preview, setPreview] = useState(false),
    [trip, setTrip] = useState(false);
  const player = usePlaybackView(),
    taste = useTaste(),
    controller = useRef<AbortController | null>(null),
    timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined),
    previewGeneration = useRef(0),
    previewId = useRef("");
  const offline =
    useLiveQuery(async () => {
      const media = await db.media.toCollection().primaryKeys();
      const t = await db.tracks.bulkGet(media);
      return t.filter((t): t is Track => !!t && !t.deleted);
    }, []) || [];
  useEffect(
    () => () => {
      controller.current?.abort();
      const s = usePlayer.getState();
      if (timer.current && s.queue[s.index]?.id === previewId.current) pause();
      clearInterval(timer.current);
      timer.current = undefined;
      previewGeneration.current++;
    },
    [],
  );
  async function discover() {
    controller.current?.abort();
    const c = new AbortController();
    controller.current = c;
    setBusy(true);
    setError("");
    try {
      const query = `${activities[activity][energy]} ${instrumental ? "instrumental" : ""}`;
      const results = await Promise.allSettled(
        ["youtube", "soundcloud"].map((s) =>
          searchRemote(query, s as "youtube" | "soundcloud", c.signal),
        ),
      );
      if (c.signal.aborted) return;
      const found = results
        .flatMap((r) => (r.status === "fulfilled" ? r.value : []))
        .filter(allowed);
      setTracks(found);
      if (!found.length)
        setError(tr("Ничего не найдено. Попробуй другие настройки."));
    } catch (e) {
      if (!c.signal.aborted) setError(String(e));
    } finally {
      if (controller.current === c) setBusy(false);
    }
  }
  async function sample(t: Track) {
    previewId.current = t.id;
    const generation = ++previewGeneration.current;
    clearInterval(timer.current);
    timer.current = undefined;
    setPreview(true);
    await playQueue([t], 0, true);
    if (generation !== previewGeneration.current) return;
    let heard = 0,
      lastPosition = -1,
      started = false;
    const deadline = Date.now() + 60000;
    timer.current = setInterval(() => {
      const s = usePlayer.getState();
      if (
        generation !== previewGeneration.current ||
        s.queue[s.index]?.id !== t.id
      ) {
        clearInterval(timer.current);
        timer.current = undefined;
        setPreview(false);
        return;
      }
      if (!started && s.playing && !s.busy) {
        started = true;
        seek(Math.min(45, (s.duration || t.duration) * 0.35));
      }
      if (s.playing && !s.busy) {
        const delta = s.position - lastPosition;
        if (lastPosition >= 0 && delta > 0 && delta < 1.5) heard += delta;
      }
      lastPosition = s.position;
      if (
        heard >= 20 ||
        Date.now() > deadline ||
        s.error ||
        (started && !s.playing && !s.busy)
      ) {
        clearInterval(timer.current);
        timer.current = undefined;
        pause();
        setPreview(false);
      }
    }, 200);
  }
  const current = player.queue[player.index];
  return (
    <section className={trip ? "explore-lab trip-mode" : "explore-lab"}>
      <div className="section-heading">
        <h2>{tr("Открытия")}</h2>
        <button onClick={() => setTrip(!trip)}>
          {tr(trip ? "Обычный режим" : "Режим поездки")}
        </button>
      </div>
      {trip ? (
        <>
          <p>
            {navigator.onLine ? tr("Есть соединение") : tr("Без интернета")}
          </p>
          {current && (
            <div className="trip-track">
              <Cover track={current} size={180} />
              <h2>{current.title}</h2>
              <p>{current.artist}</p>
            </div>
          )}
          <div className="trip-controls">
            <button
              onClick={() => task(previous)}
              aria-label={tr("Предыдущий трек")}
            >
              ⏮
            </button>
            <button
              onClick={() => task(togglePlay)}
              aria-label={tr("Воспроизвести / пауза")}
            >
              {player.playing ? "❚❚" : "▶"}
            </button>
            <button
              onClick={() => task(next)}
              aria-label={tr("Следующий трек")}
            >
              ⏭
            </button>
          </div>
          <h3>{tr("Доступно без интернета")}</h3>
          <TrackList tracks={offline} onAction={onAction} />
        </>
      ) : (
        <>
          <div className="button-row">
            {(["work", "walk", "workout", "sleep"] as const).map((a, i) => (
              <button
                key={a}
                aria-pressed={activity === a}
                onClick={() => setActivity(a)}
              >
                {tr(["Работа", "Прогулка", "Тренировка", "Сон"][i])}
              </button>
            ))}
          </div>
          <label>
            {tr("Энергия")}
            <input
              type="range"
              min="0"
              max="2"
              step="1"
              value={energy}
              onChange={(e) => setEnergy(Number(e.target.value))}
            />
          </label>
          <label>
            <input
              type="checkbox"
              checked={instrumental}
              onChange={(e) => setInstrumental(e.target.checked)}
            />
            {tr("Предпочитать музыку без вокала")}
          </label>
          <button
            className="primary-button"
            onClick={() => void discover()}
            disabled={busy}
          >
            {tr(busy ? "Подбираем музыку…" : "Найти музыку")}
          </button>
          <p>
            {tr(
              "Подбор по описаниям источников: наличие вокала и настроение могут отличаться.",
            )}
          </p>
          {error && (
            <p role="alert">{localizeError(error.replace(/^Error:\s*/, ""))}</p>
          )}
          {preview && (
            <button
              onClick={() => {
                previewGeneration.current++;
                clearInterval(timer.current);
                timer.current = undefined;
                pause();
                setPreview(false);
              }}
            >
              {tr("Остановить фрагмент")}
            </button>
          )}
          <div className="discovery-previews">
            {tracks.map((t) => (
              <article key={t.id}>
                <Cover track={t} size={120} />
                <h3>{t.title}</h3>
                <p>{t.artist}</p>
                <div className="button-row">
                  <button onClick={() => task(() => sample(t))}>
                    {tr("Фрагмент · 20 секунд")}
                  </button>
                  <button
                    onClick={() =>
                      task(async () => {
                        await toggleLike((await db.tracks.get(t.id)) || t);
                      })
                    }
                  >
                    {tr("В любимое")}
                  </button>
                  <button
                    onClick={() => {
                      taste.set({
                        blockedArtists: [
                          ...taste.blockedArtists,
                          t.artist.toLocaleLowerCase(),
                        ],
                      });
                      setTracks((prev) =>
                        prev.filter((x) => x.artist !== t.artist),
                      );
                    }}
                  >
                    {tr("Меньше такого")}
                  </button>
                  <button onClick={() => onAction("playlist", t)}>
                    {tr("В плейлист")}
                  </button>
                </div>
              </article>
            ))}
          </div>
        </>
      )}
    </section>
  );
}
