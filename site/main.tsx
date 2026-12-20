import { WaveSeek } from "./WaveSeek";
import { Journey } from "./Journey";
import { SingAlong, LyricSpectrum } from "../src/components/SingAlong";
import { activeLyric, parseLyrics } from "../src/core/lyrics";
import { LocalReel } from "./LocalReel";
import localStyles from "./reel.css?inline";
import { CommandDemo } from "./CommandDemo";
import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type MouseEvent,
} from "react";
import { createRoot } from "react-dom/client";
import {
  ArrowDown,
  ArrowRight,
  ArrowUpRight,
  ArrowUp,
  Plus,
  Check,
  Captions,
  AudioLines,
  Download,
  Menu,
  Pause,
  Play,
  Repeat1,
  Search,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { demoTracks, sampleFor, samples } from "../src/core/sampler";
import {
  audio,
  playQueue,
  usePlayer,
  togglePlay,
  seek,
  previewSound,
  setVolume,
} from "../src/core/player";
import { EQ_FREQUENCIES, EQ_PRESETS, useSettings } from "../src/core/settings";
import { effectPresets } from "../src/core/sound";
import { formatTime } from "../src/core/model";
import { Mark } from "../src/components/Mark";

import "@fontsource-variable/manrope";

import sheet from "./site.css?inline";
import cinematic from "./journey.css?inline";
import listening from "./listening.css?inline";

const app = import.meta.env.VITE_APP_URL || "../index.html";
const repo = "https://github.com/amurapan/scpole";
const releases = repo + "/releases/latest";
const styles = document.createElement("style");
styles.textContent = sheet + cinematic + listening + localStyles;
document.head.append(styles);
const host = document.getElementById("site-root")!;
const root = createRoot(host);
let opening = false;
async function enter(target: string) {
  if (opening) return;
  const destination = new URL(target, location.href);
  if (destination.origin !== location.origin || location.protocol === "file:") {
    location.assign(destination);
    return;
  }
  opening = true;
  const source = location.pathname;
  history.pushState(null, "", destination);
  window.addEventListener("popstate", () => {
    if (location.pathname === source) location.reload();
  });
  document.title = "Поле — музыкальный плеер";
  document
    .querySelector('meta[name="viewport"]')
    ?.setAttribute(
      "content",
      "width=device-width,initial-scale=1,viewport-fit=cover",
    );
  const manifest = document.createElement("link");
  manifest.rel = "manifest";
  manifest.href = "./manifest.webmanifest";
  document.head.append(manifest);
  root.unmount();
  styles.remove();
  host.id = "root";
  // React replaces this status on its first app render. Keep feedback visible
  // while the player module and its language files arrive on slow connections.
  const pending = document.createElement("div");
  pending.setAttribute("role", "status");
  pending.textContent = "Открываем плеер…";
  Object.assign(pending.style, {
    position: "fixed",
    inset: "0",
    display: "grid",
    placeItems: "center",
    color: "#f6f3ec",
    backgroundColor: "#171c19",
    font: '600 18px "Manrope Variable", sans-serif',
  });
  host.replaceChildren(pending);
  window.scrollTo(0, 0);
  try {
    await import("../src/mount");
  } catch {
    location.replace(destination);
  }
}
function open(e: MouseEvent<HTMLAnchorElement>) {
  if (e.ctrlKey || e.metaKey || e.shiftKey || e.altKey || e.button !== 0)
    return;
  e.preventDefault();
  void enter(e.currentTarget.href);
}
const navigation = [
  ["wave", "Записи"],
  ["lyrics", "Тексты"],
  ["sound", "Звук"],
  ["features", "Плеер"],
  ["faq", "Вопросы"],
];
function Logo() {
  return (
    <a href="#top" className="logo" aria-label="Поле, наверх">
      <Mark />
      Поле
    </a>
  );
}
function Site() {
  const player = usePlayer();
  const volume = useSettings((s) => s.volume);
  const audible = useRef(0.75);
  const active = sampleFor(player.queue[player.index]?.id);
  const sample = active || samples[0],
    i = samples.indexOf(sample);
  const { track, bars, cover, lines } = sample;
  const timed = useMemo(() => parseLyrics(track.lyrics?.text || ""), [track]);
  const [visual, showVisual] = useState(true);
  const position = active ? player.position : 0;
  const playing = !!active && player.playing;
  const progress = Math.min(1, Math.max(0, position / track.duration));
  const current = Math.max(0, activeLyric(timed, position));
  const [menu, setMenu] = useState(false),
    [sticky, setSticky] = useState(false),
    [query, setQuery] = useState(""),
    [loop, setLoop] = useState(-1);
  const [eq, setEq] = useState(EQ_PRESETS["Ровно"]),
    [fx, setFx] = useState("Выкл"),
    [bypass, setBypass] = useState(false);
  const [theme, setTheme] = useState("field"),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  // A direct fragment navigation can run before React inserts its target.
  useLayoutEffect(() => {
    const hash = location.hash;
    const target = hash && document.getElementById(hash.slice(1));
    if (!target || scrollY) return;
    target.scrollIntoView({ behavior: "instant" });
    const initial = scrollY;
    void document.fonts.ready.then(() => {
      if (target.isConnected && location.hash === hash && scrollY === initial) {
        target.scrollIntoView({ behavior: "instant" });
      }
    });
  }, []);

  useEffect(() => {
    const visible = new Set<Element>();
    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting) visible.add(entry.target);
        else visible.delete(entry.target);
      }
      setSticky(!visible.size);
    });
    document
      .querySelectorAll(
        ".poster, .sing-tools, .console .deck-top, .preview .transport",
      )
      .forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    if (!menu) return;
    const nav = document.getElementById("site-nav")!;
    const button = document.querySelector<HTMLButtonElement>(".hamburger")!;
    nav.querySelector("a")?.focus({ preventScroll: true });
    const dismiss = (e: Event) => {
      if (
        e.target instanceof Node &&
        !nav.contains(e.target) &&
        !button.contains(e.target)
      )
        setMenu(false);
    };
    const escape = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setMenu(false);
      button.focus({ preventScroll: true });
    };
    document.addEventListener("keydown", escape);
    document.addEventListener("focusin", dismiss);
    document.addEventListener("pointerdown", dismiss);
    return () => {
      document.removeEventListener("keydown", escape);
      document.removeEventListener("focusin", dismiss);
      document.removeEventListener("pointerdown", dismiss);
    };
  }, [menu]);
  useEffect(() => {
    setLoop(-1);
  }, [i]);
  useEffect(() => {
    if (loop < 0 || !playing) return;
    const step = track.duration / lines.length;
    const timer = setInterval(() => {
      if (audio && audio.currentTime >= (loop + 1) * step - 0.04)
        seek(loop * step);
    }, 25);
    return () => clearInterval(timer);
  }, [loop, playing, track, lines]);
  useEffect(() => {
    void previewSound({
      ...effectPresets[bypass ? "Выкл" : fx],
      eq,
      eqEnabled: !bypass,
      autoPreamp: false,
      preamp: -3,
    })?.catch(() => setError("Браузер не разрешил обработку звука"));
  }, [eq, fx, bypass]);
  const pending = useRef<Promise<void> | null>(null);
  const start = async (index = i) => {
    setError("");
    try {
      const loading = playQueue(
        demoTracks,
        (index + samples.length) % samples.length,
      );
      pending.current = loading;
      try {
        await loading;
      } finally {
        if (pending.current === loading) pending.current = null;
      }
    } catch {
      setError("Не удалось запустить музыку. Нажми ещё раз.");
    }
  };
  const toggle = () => (active ? togglePlay() : start());
  const jump = async (t: number, repeat = false) => {
    if (!repeat) setLoop(-1);
    if (!active && !pending.current) await start();
    else if (pending.current) await pending.current;
    if (usePlayer.getState().queue[usePlayer.getState().index]?.id !== track.id)
      return;
    // The first interaction starts the demo. Seeking a paused song stays silent.
    seek(t);
  };
  const bringFiles = async (files: File[]) => {
    if (!files?.length) return;
    setBusy(true);
    setError("");
    try {
      const { importFiles } = await import("../src/core/import");
      const result = await importFiles(files, () => {});
      if (!result.imported.length)
        throw Error(result.errors[0] || "Выбери аудиофайл");
      await playQueue(result.imported);
      await enter(app + "?view=library");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Не удалось открыть файл");
      setBusy(false);
    }
  };
  const matches = samples.filter((s) =>
    query
      .trim()
      .toLowerCase()
      .split(/\s+/)
      .every((q) =>
        [s.tags, s.track.title, s.mood, s.track.genre]
          .join(" ")
          .toLowerCase()
          .includes(q),
      ),
  );
  const PlayIcon = playing ? Pause : Play;
  const transport = (compact = false, hero = false) => (
    <div className="transport">
      <button aria-label="Предыдущий трек" onClick={() => start(i - 1)}>
        <SkipBack size={compact ? 17 : 19} fill="currentColor" />
      </button>
      <button
        className="round-play"
        aria-label={
          playing ? "Пауза" : hero ? "Слушать демо" : "Воспроизвести демо"
        }
        onClick={toggle}
      >
        <PlayIcon size={compact ? 17 : 19} fill="currentColor" />
      </button>
      <button aria-label="Следующий трек" onClick={() => start(i + 1)}>
        <SkipForward size={compact ? 17 : 19} fill="currentColor" />
      </button>
    </div>
  );
  const waveform = (label: string) => (
    <WaveSeek
      bars={bars}
      label={label}
      time={position}
      duration={track.duration}
      onSeek={jump}
    />
  );
  const label = (
    <div className="track-label">
      <img key={cover} alt="" src={cover} />
      <div>
        <strong>{track.title}</strong>
        <small>
          {track.artist} · {track.genre}
        </small>
      </div>
    </div>
  );
  const opts = [
    ["field", "Графит"],
    ["paper", "Бумага"],
    ["midnight", "Полночь"],
    ["forest", "Лес"],
    ["rose", "Розовый сад"],
  ];
  return (
    <div className={playing ? "playing" : ""} id="top">
      <Journey
        playingIndex={playing ? i : -1}
        onSelect={(index) =>
          active === samples[index] ? toggle() : start(index)
        }
        navigation={
          <div className="nav wrap">
            <Logo />
            <nav
              id="site-nav"
              aria-label="Навигация сайта"
              className={menu ? "shown" : ""}
            >
              {navigation.map(([id, text]) => (
                <a key={id} onClick={() => setMenu(false)} href={"#" + id}>
                  {text}
                </a>
              ))}
            </nav>
            <div className="nav-right">
              <a className="text-link" onClick={open} href={app}>
                Открыть плеер <ArrowUpRight size={18} />
              </a>
              <button
                className="hamburger"
                onClick={() => setMenu(!menu)}
                aria-label={menu ? "Закрыть меню" : "Открыть меню"}
                aria-expanded={menu}
                aria-controls="site-nav"
              >
                {menu ? <X /> : <Menu />}
              </button>
            </div>
          </div>
        }
      >
        <div className="headline">
          <h1>
            Музыка
            <br /> на воле.
          </h1>
          <p>Плеер для твоих файлов, YouTube и&nbsp;SoundCloud</p>
          <div className="hero-actions">
            <a className="primary" href="#download">
              Скачать бесплатно <Download size={18} />
            </a>
          </div>
        </div>
        <div className="demo-deck">
          <div className="deck-top">
            {label}
            {transport(false, true)}
          </div>
          {waveform("Позиция демо")}
          <div className="deck-time">
            <span>{formatTime(position)}</span>
            <span>{formatTime(track.duration)}</span>
          </div>
        </div>
      </Journey>
      {sticky && active && (
        <div className="float-deck">
          {label}
          {transport(true)}
          <a href={app} onClick={open} aria-label="Продолжить в плеере">
            <ArrowUpRight />
          </a>
          <i style={{ width: progress * 100 + "%" }} />
        </div>
      )}
      {(error || player.error) && (
        <div className="warn" role="alert">
          {error || player.error}
          <button
            aria-label="Закрыть"
            onClick={() => {
              setError("");
              player.set({ error: null });
            }}
          >
            <X />
          </button>
        </div>
      )}
      <main>
        <section className="paper chapter album-stage" id="wave">
          <div className="wrap">
            <div className="heading">
              <h2>Записи Поля</h2>
              <label className="finder">
                <Search size={20} />
                <input
                  aria-label="Поиск демо по настроению"
                  placeholder="Трек или настроение"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                />
                {query && (
                  <button onClick={() => setQuery("")} aria-label="Очистить">
                    <X size={17} />
                  </button>
                )}
              </label>
            </div>
            <div className="albums">
              {matches.map((s) => (
                <button
                  className={s === sample ? "chosen" : ""}
                  key={s.track.id}
                  onClick={() =>
                    active === s ? toggle() : start(samples.indexOf(s))
                  }
                  aria-label={s.mood}
                  aria-description={s.track.title}
                  aria-pressed={s === active && playing}
                >
                  <span>
                    <img loading="lazy" src={s.cover} alt="" />
                    <b>
                      {s === active && playing ? (
                        <Pause fill="currentColor" />
                      ) : (
                        <Play fill="currentColor" />
                      )}
                    </b>
                  </span>
                  <strong>{s.track.title}</strong>
                  <small>{s.mood}</small>
                </button>
              ))}
            </div>
            {!matches.length && (
              <button className="fallback" onClick={() => setQuery("")}>
                Ничего не нашлось. Показать все записи <ArrowRight />
              </button>
            )}
            <div className="wave-links">
              <a className="text-link" href="#lyrics">
                Слушать с текстом <ArrowDown size={17} />
              </a>
              <a
                className="text-link"
                onClick={open}
                href={app + "?view=studio"}
              >
                Моя волна <ArrowUpRight size={17} />
              </a>
            </div>
          </div>
        </section>
        <section
          id="lyrics"
          className="lyric-entry paper"
          aria-label="Текст песни"
        >
          <div className="sing-surface">
            <div className="sing-haze" aria-hidden="true">
              <img src={cover} alt="" />
            </div>
            <div className="sing-info">
              <img className="sing-cover" src={cover} alt="" />
              <div className="now">
                <h3>{track.title}</h3>
                <p>
                  {track.artist} · {track.genre}
                </p>
                <input
                  aria-label="Перемотка по треку"
                  style={{
                    backgroundSize: "100% 3px",
                    backgroundImage: `linear-gradient(to right,#fff ${100 * progress}%,#fff4 0%)`,
                  }}
                  type="range"
                  min="0"
                  max={track.duration}
                  step=".05"
                  value={position}
                  onChange={(e) => void jump(+e.target.value)}
                />
                <div className="sing-clock">
                  <span>{formatTime(position)}</span>
                  <span>{formatTime(track.duration)}</span>
                </div>
              </div>
              <div className="sing-tools">
                <button
                  aria-label="Предыдущая строка"
                  onClick={() => jump(timed[Math.max(0, current - 1)].time)}
                >
                  <SkipBack size={19} fill="currentColor" />
                </button>
                <button
                  className="sing-play"
                  aria-label={playing ? "Пауза" : "Слушать с текстом"}
                  onClick={toggle}
                >
                  <PlayIcon size={21} fill="currentColor" />
                </button>
                <button
                  aria-label="Следующая строка"
                  onClick={() => jump(timed[(current + 1) % timed.length].time)}
                >
                  <SkipForward size={19} fill="currentColor" />
                </button>
              </div>
            </div>
            <div className="sing-copy">
              <SingAlong
                lines={timed}
                position={position}
                playing={playing}
                duration={track.duration}
                words
                demo
                seekTo={jump}
              />
              {visual && <LyricSpectrum playing={playing} />}
              <div className="lyric-links">
                <button
                  aria-pressed={loop >= 0}
                  onClick={() => {
                    if (loop >= 0) setLoop(-1);
                    else {
                      setLoop(current);
                      void jump(timed[current].time, true);
                    }
                  }}
                >
                  <Repeat1 size={17} /> Повтор строки
                </button>
                <button
                  aria-pressed={visual}
                  onClick={() => showVisual(!visual)}
                >
                  <AudioLines size={18} /> Визуализатор
                </button>
              </div>
            </div>
          </div>
        </section>
        <section id="sound" className="chapter paper">
          <div className="wrap two sound">
            <div>
              <h2>Эквалайзер</h2>
              <p>
                Настрой десять полос или выбери готовый профиль. Кнопка
                «Оригинал» отключает все изменения на&nbsp;время сравнения.
              </p>
              <h3>Эффекты</h3>
              <div className="chips">
                {Object.keys(effectPresets).map((name) => (
                  <button
                    className="chip"
                    key={name}
                    aria-pressed={fx === name && !bypass}
                    onClick={() => {
                      setFx(name);
                      setBypass(false);
                      if (!playing) void toggle();
                    }}
                  >
                    {name === "Выкл" ? "Без эффектов" : name}
                  </button>
                ))}
              </div>
            </div>
            <div className="console">
              <div className="deck-top">
                {label}
                <button
                  className="round-play"
                  aria-label={playing ? "Пауза" : "Слушать с эквалайзером"}
                  onClick={toggle}
                >
                  <PlayIcon fill="currentColor" size={19} />
                </button>
              </div>
              <div className="eq" data-disabled={bypass}>
                {EQ_FREQUENCIES.map((f, j) => (
                  <label key={f}>
                    <span>
                      {eq[j] > 0 ? "+" : ""}
                      {eq[j]}
                    </span>
                    <input
                      type="range"
                      aria-label={`Демо эквалайзера ${f} Гц`}
                      min="-12"
                      max="12"
                      value={eq[j]}
                      onChange={(e) => {
                        setBypass(false);
                        setEq(
                          eq.map((n, k) => (k === j ? +e.target.value : n)),
                        );
                      }}
                    />
                    <small>{f >= 1000 ? f / 1000 + "k" : f}</small>
                  </label>
                ))}
              </div>
              <div className="chips">
                {Object.entries(EQ_PRESETS)
                  .slice(0, 5)
                  .map(([name, bands]) => (
                    <button
                      className="chip"
                      key={name}
                      aria-pressed={eq === bands && !bypass}
                      onClick={() => {
                        setBypass(false);
                        setEq(bands);
                      }}
                    >
                      {name}
                    </button>
                  ))}
              </div>
              <div className="comparison">
                <button
                  onClick={() => setBypass(!bypass)}
                  aria-pressed={bypass}
                >
                  <span />
                  Оригинал
                </button>
                <label>
                  {volume ? <Volume2 size={18} /> : <VolumeX size={18} />}
                  <input
                    type="range"
                    aria-label="Громкость"
                    min="0"
                    max="1"
                    step=".01"
                    value={volume}
                    onChange={(e) => setVolume(+e.target.value)}
                  />
                </label>
              </div>
            </div>
          </div>
        </section>
        <section
          id="features"
          className={"chapter site-theme-demo theme-" + theme}
        >
          <div className="wrap looks">
            <div
              className="preview"
              role="group"
              aria-label="Плеер с выбранной темой"
            >
              <div className="preview-art">
                <img key={cover} src={cover} alt="" loading="lazy" />
              </div>
              <div className="preview-controls">
                <div className="preview-title">
                  <strong>{track.title}</strong>
                  <small>
                    {track.artist} · {track.genre}
                  </small>
                </div>
                {waveform("Перемотка в плеере")}
                <div className="deck-time">
                  <span>{formatTime(position)}</span>
                  <span>
                    −{formatTime(Math.max(0, track.duration - position))}
                  </span>
                </div>
                <div className="preview-actions">
                  <a
                    aria-label="К тексту трека"
                    title="Текст песни"
                    href="#lyrics"
                  >
                    <Captions />
                  </a>
                  {transport()}
                  <button
                    aria-label={
                      volume ? "Выключить звук демо" : "Включить звук демо"
                    }
                    aria-pressed={!volume}
                    onClick={() => {
                      if (volume) {
                        audible.current = volume;
                        setVolume(0);
                      } else setVolume(audible.current);
                    }}
                  >
                    {volume ? <Volume2 /> : <VolumeX />}
                  </button>
                </div>
              </div>
            </div>
            <div className="theme-settings">
              <h2>Цвет плеера</h2>
              <p>Выбери тему. Фон и цвет кнопок можно настроить отдельно.</p>
              <div className="swatches">
                {opts.map(([key, name]) => (
                  <button
                    className={"theme-" + key}
                    aria-label={name}
                    title={name}
                    aria-pressed={theme === key}
                    key={key}
                    onClick={() => setTheme(key)}
                  >
                    {theme === key && <Check size={21} />}
                  </button>
                ))}
              </div>
              <strong className="theme-name" aria-live="polite">
                {opts.find(([key]) => key === theme)?.[1]}
              </strong>
              <button
                className="text-link apply-theme"
                onClick={() => {
                  useSettings.getState().set({
                    themePreset: theme,
                    theme: ["paper", "rose"].includes(theme) ? "light" : "dark",
                    colorTheme: "system",
                    accent: "",
                  });
                  void enter(app);
                }}
              >
                Применить в плеере <ArrowUpRight size={18} />
              </button>
            </div>
          </div>
        </section>
        <section className="paper chapter">
          <div className="wrap">
            <CommandDemo
              select={start}
              apply={(name) => {
                setFx(name);
                setBypass(false);
              }}
            >
              <a
                className="text-link"
                href={app + "?view=studio&tool=voice"}
                onClick={open}
              >
                Все команды в плеере <ArrowUpRight size={17} />
              </a>
            </CommandDemo>
            <nav className="extras" aria-label="Разделы плеера">
              {[
                [
                  "Моменты",
                  "Послушай по 30 секунд каждого трека.",
                  "studio&tool=moments",
                ],
                [
                  "Слушаем вместе",
                  "Создай комнату на компьютере и отправь друзьям ссылку.",
                  "room",
                ],
                ["Итоги", "Посмотри, кого слушаешь чаще всего.", "recap"],
                [
                  "Без интернета",
                  "Сохрани треки на устройстве перед поездкой.",
                  "offline",
                ],
                [
                  "Синхронизация",
                  "Перенеси очередь и библиотеку на другое устройство.",
                  "settings",
                ],
              ].map(([name, desc, view]) => (
                <a key={name} href={app + "?view=" + view} onClick={open}>
                  <strong>{name}</strong>
                  <span>{desc}</span>
                  <ArrowUpRight size={21} />
                </a>
              ))}
            </nav>
          </div>
        </section>
        <LocalReel busy={busy} onFiles={bringFiles} />
        <Downloads />
        <section className="site-faq paper chapter" id="faq">
          <div className="wrap two">
            <h2>Вопросы</h2>
            <div>
              {[
                [
                  "Это бесплатно?",
                  "Да. Поле распространяется под лицензией MIT. Доступность музыки зависит от источника и прав на неё. Платные каталоги и подписки сторонних сервисов не входят в приложение.",
                ],
                [
                  "Откуда музыка?",
                  "YouTube, SoundCloud и твои аудиофайлы. На Android и компьютере обработчик встроен. Веб-версии для удалённых каталогов нужно подключение к обработчику Поля в настройках. Локальные файлы работают сразу.",
                ],
                [
                  "Можно слушать без интернета?",
                  "Да. Импортируй свои файлы или заранее сохрани доступные треки офлайн. Библиотека хранится на устройстве.",
                ],
                [
                  "Как перенести библиотеку?",
                  "Настрой синхронизацию устройств или создай ZIP-копию библиотеки. На компьютере доступно приглашение по QR.",
                ],
                [
                  "Как слушать вместе?",
                  "В разделе «Моя музыка → Ещё → Слушаем вместе» создай комнату на компьютере и пригласи друзей по ссылке или QR. Для соединения по домашней сети компьютер должен оставаться включённым.",
                ],
                [
                  "Где мои данные?",
                  "Личная библиотека и настройки хранятся на твоём устройстве. Синхронизация и внешние интеграции включаются отдельно. Поиск музыки и текстов обращается к выбранным сервисам.",
                ],
              ].map(([q, a]) => (
                <details key={q}>
                  <summary>
                    {q}
                    <Plus size={20} />
                  </summary>
                  <p>{a}</p>
                </details>
              ))}
            </div>
          </div>
        </section>
      </main>
      <footer>
        <div className="wrap">
          <Logo />
          <a href={repo}>GitHub</a>
          <a href={releases}>Обновления</a>
          <a href={repo + "/issues"}>Обратная связь</a>
          <a href={repo + "/blob/main/LICENSE"}>MIT</a>
          <a href="#top">
            Наверх <ArrowUp size={16} />
          </a>
        </div>
      </footer>
    </div>
  );
}
function Downloads() {
  const [assets, setAssets] = useState<
      { name: string; browser_download_url: string; size: number }[]
    >([]),
    [version, setVersion] = useState("");
  useEffect(() => {
    const c = new AbortController();
    fetch("https://api.github.com/repos/amurapan/scpole/releases/latest", {
      signal: c.signal,
    })
      .then((r) => {
        if (!r.ok) throw Error();
        return r.json();
      })
      .then((d) => {
        setAssets(d.assets || []);
        setVersion(d.tag_name || "");
      })
      .catch(() => {});
    return () => c.abort();
  }, []);
  return (
    <section className="site-downloads chapter paper" id="download">
      <div className="wrap">
        <div className="heading">
          <h2>Скачать Поле</h2>
          {version && (
            <a className="text-link" href={releases}>
              Версия {version} <ArrowUpRight size={17} />
            </a>
          )}
        </div>
        <div className="download-grid">
          {[
            ["Windows", "windows"],
            ["Linux", "linux"],
            ["Android", "android"],
          ].map(([label, key]) => {
            const asset = assets.find((a) =>
              a.name.toLowerCase().includes(key),
            );
            return (
              <a key={label} href={asset?.browser_download_url || releases}>
                <strong>{label}</strong>
                <span>
                  {asset
                    ? `${Math.round(asset.size / 1048576)} МБ`
                    : "Перейти к релизу"}
                  {asset ? <Download size={19} /> : <ArrowUpRight size={19} />}
                </span>
              </a>
            );
          })}
        </div>
        <div className="download-extra">
          <a href={app} onClick={open}>
            Открыть в браузере <ArrowUpRight size={16} />
          </a>
          <a href="https://github.com/amurapan/scpole#readme">
            Сборка для macOS и iOS <ArrowUpRight size={16} />
          </a>
        </div>
        <small>
          Файлы и описание версии доступны на GitHub. Веб-плеер обновляется
          отдельно.
        </small>
      </div>
    </section>
  );
}

root.render(<Site />);
