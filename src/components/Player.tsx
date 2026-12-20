import { Mark } from "./Mark";
import { playerOrder } from "./PlayerLayout";
import { TrackVideo } from "./TrackVideo";
import { desktopIntegrations } from "../core/integrations";
import { Lyrics } from "./Lyrics";
import { PlaybackTimeline } from "./PlaybackTimeline";
import { VirtualRows } from "./VirtualRows";
import { usePlaybackView } from "../core/playback-view";
import { useBackHandler } from "../core/back-navigation";
const TrackTools = lazy(() =>
  import("./TrackTools").then((m) => ({ default: m.TrackTools })),
);
import { localizeError, tr } from "../core/i18n";
import {
  Play,
  Pause,
  SkipBack,
  SkipForward,
  Shuffle,
  Repeat,
  Repeat1,
  Volume2,
  VolumeX,
  ListMusic,
  Maximize2,
  ChevronDown,
  Heart,
  Music2,
  X,
  ArrowUp,
  ArrowDown,
  LoaderCircle,
  Timer,
  SlidersHorizontal,
  RotateCw,
  MoreHorizontal,
  Users,
  Radio,
  Smartphone,
} from "lucide-react";
import { useLiveQuery } from "dexie-react-hooks";
import {
  Children,
  isValidElement,
  type ReactNode,
  lazy,
  Suspense,
  useEffect,
  useRef,
  useState,
} from "react";
import {
  togglePlay,
  next,
  previous,
  setVolume,
  toggleShuffle,
  cycleRepeat,
  jumpTo,
  removeFromQueue,
  moveInQueue,
  clearQueue,
  setSleep,
} from "../core/player";
import { useSettings } from "../core/settings";
import { db, toggleLike } from "../core/db";
import { task } from "../core/ui";
import { Cover, Modal } from "./common";
const DeviceHandoff = lazy(() =>
  import("./DeviceHandoff").then((m) => ({ default: m.DeviceHandoff })),
);
export function Player({
  onEqualizer,
  onRoom,
}: {
  onEqualizer: () => void;
  onRoom: () => void;
}) {
  const [menu, setMenu] = useState(false);
  useEffect(() => {
    const open = () => setLyrics(true);
    window.addEventListener("pole:lyrics", open);
    return () => window.removeEventListener("pole:lyrics", open);
  }, []);
  const [video, setVideo] = useState(false);
  const [lyrics, setLyrics] = useState(false);
  const [handoff, setHandoff] = useState(false);
  const [mounted, setMounted] = useState(false);
  const touch = useRef<{ x: number; y: number } | null>(null);
  const [alternatives, setAlternatives] = useState(false);
  const s = usePlaybackView();
  useBackHandler(() => s.set({ queueOpen: false }), s.queueOpen && !s.expanded);
  useBackHandler(() => s.set({ expanded: false }), s.expanded);
  const prefs = useSettings();
  const track = s.queue[s.index];
  const stored = useLiveQuery(
    () => (track ? db.tracks.get(track.id) : undefined),
    [track?.id],
  );
  const favorite = stored?.liked && !stored.deleted;
  const expandedRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (s.expanded) {
      setMounted(true);
      return;
    }
    const timer = setTimeout(() => setMounted(false), 220);
    return () => clearTimeout(timer);
  }, [s.expanded]);
  useEffect(() => {
    if (!mounted || !s.expanded) return;
    const previous = document.activeElement as HTMLElement;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const trap = (e: KeyboardEvent) => {
      if (e.key !== "Tab") return;
      const nodes = [
        ...(expandedRef.current?.querySelectorAll<HTMLElement>(
          "button:not(:disabled),input:not(:disabled),a[href]",
        ) || []),
      ].filter((el) => el.offsetParent !== null);
      const first = nodes[0],
        last = nodes.at(-1);
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last?.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first?.focus();
      }
    };
    document.addEventListener("keydown", trap);
    return () => {
      document.removeEventListener("keydown", trap);
      document.body.style.overflow = overflow;
      previous?.focus();
    };
  }, [s.expanded, mounted]);
  const controlTemplate = (
    <div className="transport" dir="ltr">
      <button
        key="shuffle"
        className={`icon-button ${prefs.shuffle ? "selected" : ""}`}
        aria-label={tr("Перемешивание")}
        aria-pressed={prefs.shuffle}
        onClick={() => task(toggleShuffle)}
      >
        <Shuffle size={17} />
      </button>
      <button
        key="previous"
        className="icon-button"
        aria-label={tr("Предыдущий трек")}
        disabled={!track}
        onClick={() => task(previous)}
      >
        <SkipBack size={21} fill="currentColor" />
      </button>
      <button
        key="play"
        className="play-button"
        aria-label={
          s.busy
            ? tr("Отменить загрузку")
            : s.playing
              ? tr("Пауза")
              : tr("Воспроизвести")
        }
        disabled={!track}
        onClick={() => task(togglePlay)}
      >
        {s.busy ? (
          <LoaderCircle className="spin" size={22} />
        ) : s.playing ? (
          <Pause size={20} fill="currentColor" />
        ) : (
          <Play size={20} fill="currentColor" />
        )}
      </button>
      <button
        key="next"
        className="icon-button"
        aria-label={tr("Следующий трек")}
        disabled={!track}
        onClick={() => task(next)}
      >
        <SkipForward size={21} fill="currentColor" />
      </button>
      <button
        key="repeat"
        className={`icon-button ${prefs.repeat !== "off" ? "selected" : ""}`}
        aria-label={tr("Повтор: {0}", {
          "0":
            prefs.repeat === "off"
              ? tr("выключен")
              : prefs.repeat === "all"
                ? tr("очереди")
                : tr("трека"),
        })}
        onClick={cycleRepeat}
      >
        {prefs.repeat === "one" ? <Repeat1 size={18} /> : <Repeat size={18} />}
      </button>
    </div>
  );
  const controlNodes = new Map<string, ReactNode>();
  Children.forEach(controlTemplate.props.children, (node) => {
    if (isValidElement(node)) controlNodes.set(String(node.key), node);
  });
  const controls = (
    <div className="transport" dir="ltr">
      {playerOrder(prefs.playerOrder).map((id) => controlNodes.get(id))}
    </div>
  );
  const timeline = <PlaybackTimeline />;
  return (
    <>
      {video && track && (
        <TrackVideo
          key={track.id}
          track={track}
          onClose={() => setVideo(false)}
        />
      )}
      {lyrics && track && (
        <Lyrics key={track.id} track={track} onClose={() => setLyrics(false)} />
      )}
      <button
        className="mini-exit"
        onClick={() => task(() => desktopIntegrations()!.mini())}
      >
        {tr("Вернуться в приложение")}
      </button>
      <footer className="player-bar" hidden={!track}>
        <button
          className="now-playing"
          aria-label={tr("Развернуть плеер")}
          onClick={() => s.set({ expanded: true })}
        >
          <Cover track={track} size={54} />
          <span>
            <strong>{track?.title || tr("Тишина \u2014 тоже начало")}</strong>
            <small>
              {s.busy
                ? tr("Готовим аудио\u2026")
                : track?.artist || tr("Выбери трек, и он заиграет здесь")}
            </small>
          </span>
        </button>
        {track && (
          <button
            className={`icon-button player-like ${favorite ? "selected" : ""}`}
            aria-label={tr("Любимый трек")}
            onClick={() => task(() => toggleLike(stored || track))}
          >
            <Heart size={18} fill={favorite ? "currentColor" : "none"} />
          </button>
        )}
        <div className="player-center">
          {controls}
          {timeline}
        </div>
        <div className="player-tools">
          <button
            className="icon-button"
            aria-label={tr("Текст песни")}
            onClick={() => setLyrics(true)}
          >
            <Music2 size={18} />
          </button>
          <button
            className={`icon-button ${s.sleepAt ? "selected" : ""}`}
            aria-label={
              s.sleepAt ? tr("Выключить таймер сна") : tr("Таймер сна 30 минут")
            }
            title={
              s.sleepAt ? tr("Отменить таймер сна") : tr("Сон через 30 минут")
            }
            onClick={() => setSleep(s.sleepAt ? 0 : 30)}
          >
            <Timer size={18} />
          </button>
          <button
            className="icon-button eq-button"
            aria-label={tr("Эквалайзер")}
            onClick={onEqualizer}
          >
            <SlidersHorizontal size={18} />
          </button>
          <button
            className={`icon-button ${s.queueOpen ? "selected" : ""}`}
            aria-label={tr("Очередь воспроизведения")}
            onClick={() => s.set({ queueOpen: !s.queueOpen })}
          >
            <ListMusic size={20} />
          </button>
          <button
            className="icon-button volume-icon"
            aria-label={
              prefs.volume ? tr("Выключить звук") : tr("Включить звук")
            }
            onClick={() => setVolume(prefs.volume ? 0 : 0.8)}
          >
            {prefs.volume ? <Volume2 size={19} /> : <VolumeX size={19} />}
          </button>
          <input
            className="volume"
            aria-label={tr("Громкость")}
            type="range"
            min="0"
            max="1"
            step="0.01"
            value={prefs.volume}
            onChange={(e) => setVolume(Number(e.target.value))}
          />
          <button
            className="icon-button expand-button"
            aria-label={tr("Полноэкранный плеер")}
            onClick={() => s.set({ expanded: true })}
          >
            <Maximize2 size={18} />
          </button>
        </div>
      </footer>
      {alternatives && track && (
        <Suspense fallback={null}>
          <TrackTools track={track} onClose={() => setAlternatives(false)} />
        </Suspense>
      )}
      {s.error && (
        <div className="player-error" role="alert">
          <span>{localizeError(s.error)}</span>
          <button onClick={() => setAlternatives(true)}>
            {tr("Найти другую запись")}
          </button>
          <button onClick={() => task(() => jumpTo(s.index))}>
            <RotateCw size={15} />
            {tr("Повторить")}
          </button>
          <button
            className="icon-button"
            aria-label={tr("Скрыть ошибку")}
            onClick={() => s.set({ error: null })}
          >
            <X size={16} />
          </button>
        </div>
      )}
      {s.queueOpen && (
        <aside className="queue-panel" aria-label={tr("Очередь")}>
          <div className="section-heading">
            <div>
              <h2>{tr("Очередь")}</h2>
            </div>
            <button
              className="icon-button"
              aria-label={tr("Закрыть очередь")}
              onClick={() => s.set({ queueOpen: false })}
            >
              <X />
            </button>
          </div>
          <button
            className="text-button room-entry"
            onClick={() => {
              s.set({ queueOpen: false });
              onRoom();
            }}
          >
            <Users size={18} />
            {tr("Слушаем вместе")}
          </button>
          {s.queue.length ? (
            <>
              <div className="queue-meta">
                <span>
                  {s.queue.length}
                  {tr(" в очереди")}
                </span>
                <button className="text-button" onClick={clearQueue}>
                  {tr("Очистить")}
                </button>
              </div>
              <div className="queue-tracks">
                <VirtualRows
                  count={s.queue.length}
                  height={72}
                  render={(i) => {
                    const t = s.queue[i];
                    return (
                      <div
                        className={`queue-track ${i === s.index ? "active" : ""}`}
                        key={`${t.id}-${i}`}
                      >
                        <button
                          className="queue-track-info"
                          onClick={() => task(() => jumpTo(i))}
                        >
                          <Cover track={t} size={42} />
                          <span>
                            <strong>{t.title}</strong>
                            <small>{t.artist}</small>
                          </span>
                        </button>
                        <div>
                          <button
                            className="icon-button"
                            disabled={i === 0}
                            aria-label={tr("Поднять {0}", { "0": t.title })}
                            onClick={() => task(() => moveInQueue(i, i - 1))}
                          >
                            <ArrowUp size={14} />
                          </button>
                          <button
                            className="icon-button"
                            disabled={i === s.queue.length - 1}
                            aria-label={tr("Опустить {0}", { "0": t.title })}
                            onClick={() => task(() => moveInQueue(i, i + 1))}
                          >
                            <ArrowDown size={14} />
                          </button>
                          <button
                            className="icon-button"
                            aria-label={tr("Убрать {0} из очереди", {
                              "0": t.title,
                            })}
                            onClick={() => task(() => removeFromQueue(i))}
                          >
                            <X size={14} />
                          </button>
                        </div>
                      </div>
                    );
                  }}
                />
              </div>
            </>
          ) : (
            <div className="empty-state">
              <ListMusic />
              <h3>{tr("Очередь свободна")}</h3>
              <p>{tr("Выбери трек или добавь несколько на потом.")}</p>
            </div>
          )}
        </aside>
      )}
      {mounted && (
        <div
          className={`expanded-player ${s.expanded ? "is-open" : "is-closing"}`}
          inert={!s.expanded}
          onTouchStart={(e) => {
            if (
              (e.target as HTMLElement).closest(
                ".expanded-artwork,.expanded-heading",
              )
            )
              touch.current = {
                x: e.touches[0].clientX,
                y: e.touches[0].clientY,
              };
          }}
          onTouchEnd={(e) => {
            const start = touch.current;
            touch.current = null;
            if (
              start &&
              e.changedTouches[0].clientY - start.y > 80 &&
              Math.abs(e.changedTouches[0].clientX - start.x) < 80
            )
              s.set({ expanded: false });
          }}
          ref={expandedRef}
          role="dialog"
          aria-modal="true"
          aria-label={tr("Плеер")}
          onKeyDown={(e) => {
            if (e.key === "Escape") s.set({ expanded: false });
          }}
        >
          <div className="expanded-heading">
            <span>{tr("СЕЙЧАС ИГРАЕТ")}</span>
            <button
              className="icon-button"
              aria-label={tr("Ещё")}
              onClick={() => setMenu(true)}
            >
              <MoreHorizontal />
            </button>
            <button
              autoFocus
              className="icon-button"
              aria-label={tr("Свернуть плеер")}
              onClick={() => s.set({ expanded: false })}
            >
              <ChevronDown />
            </button>
          </div>
          <div className="expanded-layout">
            <div className="expanded-artwork">
              <Cover track={track} size={480} className="expanded-art" />
            </div>
            <div className="expanded-content">
              <div className="expanded-title">
                <div>
                  <h2 dir="auto">{track?.title || tr("Выбери музыку")}</h2>
                  <p>
                    {track?.artist ||
                      tr("Здесь будет твой следующий любимый трек")}
                  </p>
                </div>
                {track && (
                  <button
                    className={`icon-button ${favorite ? "selected" : ""}`}
                    aria-label={tr("В любимые")}
                    onClick={() => task(() => toggleLike(stored || track))}
                  >
                    <Heart fill={favorite ? "currentColor" : "none"} />
                  </button>
                )}
              </div>
              <PlaybackTimeline expanded />
              {controls}
              <div className="expanded-bottom">
                <button
                  className="icon-button"
                  aria-label={tr("Текст песни")}
                  onClick={() => setLyrics(true)}
                >
                  <Music2 size={19} />
                </button>
                <button
                  className="icon-button"
                  aria-label={tr("Звук")}
                  onClick={onEqualizer}
                >
                  <SlidersHorizontal size={19} />
                </button>
                <button
                  className="text-button"
                  onClick={() => {
                    s.set({ expanded: false });
                    onRoom();
                  }}
                >
                  <Users size={18} />
                  {tr("Слушаем вместе")}
                </button>
                <button
                  className="icon-button"
                  aria-label={tr("Открыть очередь")}
                  onClick={() => s.set({ expanded: false, queueOpen: true })}
                >
                  <ListMusic />
                </button>
              </div>
              {s.error && (
                <p className="error-text">{localizeError(s.error)}</p>
              )}
              {s.queue[s.index + 1] && (
                <button className="up-next" onClick={() => task(next)}>
                  <Cover track={s.queue[s.index + 1]} size={44} />
                  <span>
                    <small>{tr("Далее")}</small>
                    <strong>{s.queue[s.index + 1].title}</strong>
                    <small>{s.queue[s.index + 1].artist}</small>
                  </span>
                  <SkipForward size={18} />
                </button>
              )}
            </div>
          </div>
          <span className="expanded-brand">
            <Mark />
            {tr("поле")}
          </span>
        </div>
      )}
      {menu && (
        <Modal title={tr("Плеер")} onClose={() => setMenu(false)}>
          <div className="action-list">
            <button
              onClick={() => {
                setMenu(false);
                setVideo(true);
              }}
            >
              {tr("Видео к треку")}
            </button>
            <button
              onClick={() => {
                setMenu(false);
                s.set({ expanded: false });
                window.dispatchEvent(
                  new CustomEvent("pole:tool", { detail: "voice" }),
                );
              }}
            >
              {tr("Голосовое управление")}
            </button>
            {desktopIntegrations()?.mini && (
              <button
                onClick={() => {
                  setMenu(false);
                  s.set({ expanded: false });
                  task(() => desktopIntegrations()!.mini());
                }}
              >
                {tr("Мини-плеер")}
              </button>
            )}
            <button
              onClick={() => {
                setMenu(false);
                setLyrics(true);
              }}
            >
              <Music2 />
              {tr("Текст песни")}
            </button>
            <button
              onClick={() => {
                setMenu(false);
                setAlternatives(true);
              }}
            >
              <Radio />
              {tr("Трек и открытия")}
            </button>
            <button
              onClick={() => {
                setMenu(false);
                s.set({ expanded: false });
                onEqualizer();
              }}
            >
              <SlidersHorizontal />
              {tr("Настроить звук")}
            </button>
            <button
              onClick={() => {
                setMenu(false);
                setSleep(s.sleepAt ? 0 : 30);
              }}
            >
              <Timer />
              {s.sleepAt
                ? tr("Выключить таймер сна")
                : tr("Таймер сна 30 минут")}
            </button>
            <button
              onClick={() => {
                setMenu(false);
                setHandoff(true);
              }}
            >
              <Smartphone />
              {tr("Передать воспроизведение")}
            </button>
          </div>
        </Modal>
      )}
      {handoff && (
        <Modal
          title={tr("Передать воспроизведение")}
          onClose={() => setHandoff(false)}
          wide
        >
          <Suspense fallback={null}>
            <DeviceHandoff />
          </Suspense>
        </Modal>
      )}
    </>
  );
}
