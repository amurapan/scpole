import { demoTracks, samples, sampleFor } from "../core/sampler";
import { hasBuiltInCatalog } from "../core/catalog";
import { useSettings } from "../core/settings";
import { useEffect, useMemo, useRef, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import {
  Radio,
  Play,
  Mic,
  Palette,
  SlidersHorizontal,
  Plug,
  Sparkles,
  Heart,
  Star,
  Music2,
} from "lucide-react";
import { db, saveTrack, toggleLike } from "../core/db";
import { playQueue, usePlayer } from "../core/player";
import { searchRemote } from "../core/api";
import type { Track } from "../core/model";
import { useTaste, radioTracks } from "../core/radio";
import {
  useWave,
  vibeQuery,
  waveTracks,
  soundProfile,
} from "../core/discovery";
import { task } from "../core/ui";
import { tr } from "../core/i18n";
import { VoiceControl } from "./VoiceControl";
import { Appearance } from "./Appearance";
import { Integrations } from "./Integrations";
import { Equalizer } from "./Settings";
import { Moments } from "./Moments";
import { Cover } from "./common";
import { Lyrics } from "./Lyrics";
const tabs = [
  ["wave", "Волна", Radio],
  ["voice", "Голос", Mic],
  ["sound", "Звук", SlidersHorizontal],
  ["appearance", "Темы", Palette],
  ["integrations", "Интеграции", Plug],
] as const;
export function Studio({ initialTab = "wave" }: { initialTab?: string }) {
  const [tab, setTab] = useState(initialTab),
    [query, setQuery] = useState(""),
    [found, setFound] = useState<Track[]>([]),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [moments, setMoments] = useState(false),
    [lyrics, setLyrics] = useState(false);
  useEffect(() => setTab(initialTab), [initialTab]);
  const requested = useRef(new URLSearchParams(location.search).get("tool"));
  const controller = useRef<AbortController | null>(null),
    tracks =
      useLiveQuery(() => db.tracks.filter((t) => !t.deleted).toArray(), []) ||
      [],
    history = useLiveQuery(() => db.history.toArray(), []) || [];
  const wave = useWave(),
    taste = useTaste(),
    current = usePlayer((s) => s.queue[s.index]);
  const ranked = useMemo(
      () => waveTracks(tracks, history),
      [tracks, history, wave, taste],
    ),
    profile = useMemo(() => soundProfile(tracks, history), [tracks, history]);
  const server = useSettings((s) => s.serverUrl);
  const demo = !tracks.length && !server && !hasBuiltInCatalog();
  const items = found.length ? found : demo ? demoTracks : ranked;
  useEffect(() => () => controller.current?.abort(), []);
  useEffect(() => {
    if (requested.current !== "moments" || !items.length) return;
    requested.current = null;
    setMoments(true);
    const url = new URL(location.href);
    url.searchParams.delete("tool");
    window.history.replaceState(null, "", url);
  }, [items.length]);
  async function search() {
    controller.current?.abort();
    const c = new AbortController();
    controller.current = c;
    setError("");
    setBusy(true);
    try {
      const text = vibeQuery(query);
      const local = tracks.filter((t) =>
        `${t.title} ${t.artist} ${t.genre} ${(t.tags || []).join(" ")}`
          .toLowerCase()
          .includes(query.toLowerCase()),
      );
      const results = await Promise.allSettled([
        searchRemote(text, "soundcloud", c.signal),
        searchRemote(text, "youtube", c.signal),
      ]);
      if (c.signal.aborted) return;
      const map = new Map(
        [
          ...local,
          ...(demo
            ? samples
                .filter((s) =>
                  (
                    s.tags +
                    " " +
                    s.mood +
                    " " +
                    s.track.title +
                    " " +
                    s.track.genre
                  )
                    .toLowerCase()
                    .includes(query.toLowerCase().trim()),
                )
                .map((s) => s.track)
            : []),
          ...results.flatMap((r) => (r.status === "fulfilled" ? r.value : [])),
        ].map((t) => [t.id, t]),
      );
      const matches = [...map.values()];
      setFound(matches);
      if (!matches.length)
        setError(
          results.find((r) => r.status === "rejected")?.status === "rejected"
            ? tr(
                "Поиск недоступен. Подключи обработчик в настройках или добавь музыку в библиотеку.",
              )
            : tr("Ничего не найдено"),
        );
    } finally {
      if (!c.signal.aborted) setBusy(false);
    }
  }
  async function startWave() {
    setBusy(true);
    setError("");
    try {
      let queue = demo ? waveTracks(demoTracks, history) : ranked;
      if (
        !queue.length &&
        (wave.fresh || wave.hideLiked || wave.languages.length)
      )
        throw Error(tr("Нет треков с такими фильтрами"));
      if (!queue.length) {
        const seed =
          (sampleFor(current?.id) ? undefined : current) ||
          tracks.find((t) => t.liked) ||
          tracks[0];
        queue = seed
          ? await radioTracks(seed)
          : await searchRemote("indie alternative music", "soundcloud");
      }
      if (!queue.length) throw Error(tr("Нет треков с такими фильтрами"));
      taste.set({ autoplay: true });
      await playQueue(queue);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="studio">
      <header className="studio-heading">
        <span className="studio-eyebrow">{tr("Музыкальные инструменты")}</span>
        <h1>{tr("Твоё пространство")}</h1>
        <p>{tr("Музыка, которая попадает в настроение.")}</p>
      </header>
      <div
        className="studio-tabs"
        role="tablist"
        aria-label={tr("Музыкальные инструменты")}
      >
        {tabs.map(([id, label, Icon]) => (
          <button
            key={id}
            role="tab"
            aria-selected={tab === id}
            onClick={() => setTab(id)}
          >
            <Icon size={17} />
            {tr(label)}
          </button>
        ))}
      </div>
      {tab === "wave" && (
        <>
          <div className="wave-deck">
            <section className="wave-card">
              <div className="wave-card-art">
                <Radio size={52} />
              </div>
              <span>{tr("МОЯ ВОЛНА")}</span>
              <h2>{tr("В твоём ритме.")}</h2>
              <p>
                {demo
                  ? tr("Демоколлекция")
                  : tr("Любимое, открытия и продолжение без остановок.")}
              </p>
              <button
                className="primary-button"
                disabled={busy}
                onClick={() => void startWave()}
              >
                <Play size={17} />
                {busy ? tr("Подбираем…") : tr("Слушать волну")}
              </button>
              <div className="wave-options">
                <label>
                  <input
                    type="checkbox"
                    checked={wave.fresh}
                    onChange={(e) => wave.set({ fresh: e.target.checked })}
                  />
                  {tr("Ещё не слушал")}
                </label>
                <label>
                  <input
                    type="checkbox"
                    checked={wave.hideLiked}
                    onChange={(e) => wave.set({ hideLiked: e.target.checked })}
                  />
                  {tr("Скрыть лайки")}
                </label>
                <label>
                  {tr("Язык треков")}
                  <select
                    value={wave.languages[0] || ""}
                    onChange={(e) =>
                      wave.set({
                        languages: e.target.value ? [e.target.value] : [],
                      })
                    }
                  >
                    <option value="">{tr("Все языки")}</option>
                    <option value="ru">Русский</option>
                    <option value="en">English</option>
                    <option value="es">Español</option>
                    <option value="fr">Français</option>
                  </select>
                </label>
              </div>
              <small>
                {tr(
                  "Языковой фильтр использует метку языка трека. Без метки трек не попадёт в отфильтрованную волну.",
                )}
              </small>
            </section>
            <section className="studio-panel sound-profile">
              <h3>{tr("Твой звуковой профиль")}</h3>
              {profile.length ? (
                profile.map((g, i) => (
                  <div key={g.genre}>
                    <span>{g.genre}</span>
                    <b>{g.percent}%</b>
                    <i
                      style={{ width: `${g.percent}%`, opacity: 1 - i * 0.07 }}
                    />
                  </div>
                ))
              ) : (
                <p>
                  {tr(
                    "Добавляй треки с жанрами и слушай музыку — здесь появится твой профиль.",
                  )}
                </p>
              )}
              <div className="studio-quick">
                <button
                  disabled={!items.length}
                  onClick={() => setMoments(true)}
                >
                  <Sparkles size={20} />
                  {tr("Моменты")}
                  <small>30 s</small>
                </button>
                <button disabled={!current} onClick={() => setLyrics(true)}>
                  <Music2 size={20} />
                  {tr("Текст песни")}
                </button>
              </div>
            </section>
          </div>
          <section className="studio-panel">
            <h2>{tr("Как звучит твоё настроение?")}</h2>
            <form
              className="vibe-search"
              onSubmit={(e) => {
                e.preventDefault();
                void search();
              }}
            >
              <input
                aria-label={tr("Поиск по настроению")}
                value={query}
                maxLength={200}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={tr("Ночь, дождь, дорога…")}
              />
              <button
                className="primary-button"
                disabled={busy || query.trim().length < 2}
              >
                {tr("Найти звук")}
              </button>
            </form>
            <div className="preset-buttons">
              {["ночь", "дождь", "дорога", "бег", "космос", "спокойно"].map(
                (m) => (
                  <button key={m} className="chip" onClick={() => setQuery(m)}>
                    {tr(m)}
                  </button>
                ),
              )}
            </div>
            <p className="subtle">
              {tr(
                "Подбор по описаниям, жанрам и словам запроса. Без отправки личной истории.",
              )}
            </p>
            {error && <p role="alert">{error}</p>}
            <div className="studio-results">
              {items.slice(0, 40).map((t, i) => (
                <div key={t.id}>
                  <button
                    className="studio-track"
                    onClick={() => task(() => playQueue(items, i))}
                  >
                    <Cover track={t} size={48} />
                    <span>
                      <strong>{t.title}</strong>
                      <small>{t.artist}</small>
                    </span>
                    <Play size={17} />
                  </button>
                  <button
                    aria-label={`${tr("Нравится")}: ${t.title}`}
                    onClick={() =>
                      task(() =>
                        toggleLike(tracks.find((x) => x.id === t.id) || t),
                      )
                    }
                  >
                    <Heart size={17} />
                  </button>
                  <button
                    aria-label={`${tr("Суперлайк")}: ${t.title}`}
                    onClick={() =>
                      task(async () => {
                        await saveTrack(t);
                        await db.tracks.update(t.id, {
                          superliked: !tracks.find((x) => x.id === t.id)
                            ?.superliked,
                          liked: true,
                          updatedAt: Date.now(),
                        });
                      })
                    }
                  >
                    <Star
                      size={17}
                      fill={
                        tracks.find((x) => x.id === t.id)?.superliked
                          ? "currentColor"
                          : "none"
                      }
                    />
                  </button>
                </div>
              ))}
            </div>
          </section>
        </>
      )}
      {tab === "voice" && <VoiceControl />}
      {tab === "sound" && (
        <section className="studio-panel">
          <Equalizer />
        </section>
      )}
      {tab === "appearance" && <Appearance />}
      {tab === "integrations" && <Integrations />}
      {moments && <Moments tracks={items} onClose={() => setMoments(false)} />}
      {lyrics && current && (
        <Lyrics key={current.id} track={current} onClose={() => setLyrics(false)} />
      )}
    </div>
  );
}
