import { TrackTools } from "./TrackTools";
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
} from "lucide-react";
import { useLiveQuery } from "dexie-react-hooks";
import { useEffect, useRef, useState } from "react";
import {
  usePlayer,
  togglePlay,
  next,
  previous,
  seek,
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
import { formatTime } from "../core/model";
import { task } from "../core/ui";
import { Cover } from "./common";
export function Player({ onEqualizer }: { onEqualizer: () => void }) {
  const [alternatives,setAlternatives]=useState(false);
  const s = usePlayer();
  const prefs = useSettings();
  const track = s.queue[s.index];
  const stored = useLiveQuery(
    () => (track ? db.tracks.get(track.id) : undefined),
    [track?.id],
  );
  const favorite = stored?.liked && !stored.deleted;
  const expandedRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!s.expanded) return;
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
  }, [s.expanded]);
  const controls = (
    <div className="transport" dir="ltr">
      <button
        className={`icon-button ${prefs.shuffle ? "selected" : ""}`}
        aria-label={tr("Перемешивание")}
        aria-pressed={prefs.shuffle}
        onClick={() => task(toggleShuffle)}
      >
        <Shuffle size={17} />
      </button>
      <button
        className="icon-button"
        aria-label={tr("Предыдущий трек")}
        disabled={!track}
        onClick={() => task(previous)}
      >
        <SkipBack size={21} fill="currentColor" />
      </button>
      <button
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
        className="icon-button"
        aria-label={tr("Следующий трек")}
        disabled={!track}
        onClick={() => task(next)}
      >
        <SkipForward size={21} fill="currentColor" />
      </button>
      <button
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
  const timeline = (
    <div className="timeline" dir="ltr">
      <span>{formatTime(s.position)}</span>
      <input
        aria-label={tr("Позиция воспроизведения")}
        type="range"
        min="0"
        max={s.duration || 1}
        step="0.1"
        value={Math.min(s.position, s.duration || 1)}
        disabled={!track || !s.duration}
        onChange={(e) => seek(Number(e.target.value))}
        style={
          {
            "--progress": `${s.duration ? (s.position / s.duration) * 100 : 0}%`,
          } as React.CSSProperties
        }
      />
      <span>{formatTime(s.duration)}</span>
    </div>
  );
  return (
    <>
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
      {alternatives && track && <TrackTools track={track} onClose={()=>setAlternatives(false)}/>}
      {s.error && (
        <div className="player-error" role="alert">
          <span>{localizeError(s.error)}</span>
          <button onClick={()=>setAlternatives(true)}>{tr("Найти другую запись")}</button>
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
              <span className="eyebrow">{tr("СЕЙЧАС И ДАЛЬШЕ")}</span>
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
                {s.queue.map((t, i) => (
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
                ))}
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
      {s.expanded && (
        <div
          className="expanded-player"
          ref={expandedRef}
          role="dialog"
          aria-modal="true"
          aria-label={tr("Плеер")}
          onKeyDown={(e) => {
            if (e.key === "Escape") s.set({ expanded: false });
          }}
        >
          <div className="expanded-heading">
            <span className="eyebrow">{tr("СЕЙЧАС ИГРАЕТ")}</span>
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
              {timeline}
              {controls}
              <div className="expanded-bottom">
                <button
                  className={`secondary-button ${s.sleepAt ? "selected" : ""}`}
                  onClick={() => setSleep(s.sleepAt ? 0 : 30)}
                >
                  <Timer size={16} />
                  {s.sleepAt ? tr("Таймер включён") : tr("Сон через 30 мин")}
                </button>
                <button
                  className="icon-button"
                  aria-label={tr("Открыть очередь")}
                  onClick={() => s.set({ expanded: false, queueOpen: true })}
                >
                  <ListMusic />
                </button>
                <button
                  className="icon-button"
                  aria-label={tr("Настроить звук")}
                  onClick={() => {
                    s.set({ expanded: false });
                    onEqualizer();
                  }}
                >
                  <SlidersHorizontal />
                </button>
              </div>
              {alternatives && track && <TrackTools track={track} onClose={()=>setAlternatives(false)}/>}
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
            <Music2 size={15} />
            {tr("поле")}
          </span>
        </div>
      )}
    </>
  );
}
