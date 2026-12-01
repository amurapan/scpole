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
  const s = usePlayer();
  const prefs = useSettings();
  const track = s.queue[s.index];
  const stored = useLiveQuery(
    () => (track ? db.tracks.get(track.id) : undefined),
    [track?.id],
  );
  const favorite = stored?.liked;
  const controls = (
    <div className="transport">
      <button
        className={`icon-button ${prefs.shuffle ? "selected" : ""}`}
        aria-label="Перемешивание"
        aria-pressed={prefs.shuffle}
        onClick={() => task(toggleShuffle)}
      >
        <Shuffle size={17} />
      </button>
      <button
        className="icon-button"
        aria-label="Предыдущий трек"
        disabled={!track}
        onClick={() => task(previous)}
      >
        <SkipBack size={21} fill="currentColor" />
      </button>
      <button
        className="play-button"
        aria-label={
          s.busy ? "Отменить загрузку" : s.playing ? "Пауза" : "Воспроизвести"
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
        aria-label="Следующий трек"
        disabled={!track}
        onClick={() => task(next)}
      >
        <SkipForward size={21} fill="currentColor" />
      </button>
      <button
        className={`icon-button ${prefs.repeat !== "off" ? "selected" : ""}`}
        aria-label={`Повтор: ${prefs.repeat === "off" ? "выключен" : prefs.repeat === "all" ? "очереди" : "трека"}`}
        onClick={cycleRepeat}
      >
        {prefs.repeat === "one" ? <Repeat1 size={18} /> : <Repeat size={18} />}
      </button>
    </div>
  );
  const timeline = (
    <div className="timeline">
      <span>{formatTime(s.position)}</span>
      <input
        aria-label="Позиция воспроизведения"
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
      <footer className="player-bar">
        <button
          className="now-playing"
          aria-label="Развернуть плеер"
          onClick={() => s.set({ expanded: true })}
        >
          <Cover track={track} size={54} />
          <span>
            <strong>{track?.title || "Тишина — тоже начало"}</strong>
            <small>
              {s.busy
                ? "Готовим аудио…"
                : track?.artist || "Выбери трек, и он заиграет здесь"}
            </small>
          </span>
        </button>
        {track && (
          <button
            className={`icon-button player-like ${favorite ? "selected" : ""}`}
            aria-label="Любимый трек"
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
              s.sleepAt ? "Выключить таймер сна" : "Таймер сна 30 минут"
            }
            title={s.sleepAt ? "Отменить таймер сна" : "Сон через 30 минут"}
            onClick={() => setSleep(s.sleepAt ? 0 : 30)}
          >
            <Timer size={18} />
          </button>
          <button
            className="icon-button eq-button"
            aria-label="Эквалайзер"
            onClick={onEqualizer}
          >
            <SlidersHorizontal size={18} />
          </button>
          <button
            className={`icon-button ${s.queueOpen ? "selected" : ""}`}
            aria-label="Очередь воспроизведения"
            onClick={() => s.set({ queueOpen: !s.queueOpen })}
          >
            <ListMusic size={20} />
          </button>
          <button
            className="icon-button volume-icon"
            aria-label={prefs.volume ? "Выключить звук" : "Включить звук"}
            onClick={() => setVolume(prefs.volume ? 0 : 0.8)}
          >
            {prefs.volume ? <Volume2 size={19} /> : <VolumeX size={19} />}
          </button>
          <input
            className="volume"
            aria-label="Громкость"
            type="range"
            min="0"
            max="1"
            step="0.01"
            value={prefs.volume}
            onChange={(e) => setVolume(Number(e.target.value))}
          />
          <button
            className="icon-button expand-button"
            aria-label="Полноэкранный плеер"
            onClick={() => s.set({ expanded: true })}
          >
            <Maximize2 size={18} />
          </button>
        </div>
      </footer>
      {s.error && (
        <div className="player-error" role="alert">
          <span>{s.error}</span>
          <button onClick={() => task(() => jumpTo(s.index))}>
            <RotateCw size={15} />
            Повторить
          </button>
          <button
            className="icon-button"
            aria-label="Скрыть ошибку"
            onClick={() => s.set({ error: null })}
          >
            <X size={16} />
          </button>
        </div>
      )}
      {s.queueOpen && (
        <aside className="queue-panel" aria-label="Очередь">
          <div className="section-heading">
            <div>
              <span className="eyebrow">СЕЙЧАС И ДАЛЬШЕ</span>
              <h2>Очередь</h2>
            </div>
            <button
              className="icon-button"
              aria-label="Закрыть очередь"
              onClick={() => s.set({ queueOpen: false })}
            >
              <X />
            </button>
          </div>
          {s.queue.length ? (
            <>
              <div className="queue-meta">
                <span>{s.queue.length} в очереди</span>
                <button className="text-button" onClick={clearQueue}>
                  Очистить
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
                        aria-label={`Поднять ${t.title}`}
                        onClick={() => task(() => moveInQueue(i, i - 1))}
                      >
                        <ArrowUp size={14} />
                      </button>
                      <button
                        className="icon-button"
                        disabled={i === s.queue.length - 1}
                        aria-label={`Опустить ${t.title}`}
                        onClick={() => task(() => moveInQueue(i, i + 1))}
                      >
                        <ArrowDown size={14} />
                      </button>
                      <button
                        className="icon-button"
                        aria-label={`Убрать ${t.title} из очереди`}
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
              <h3>Очередь свободна</h3>
              <p>Выбери трек или добавь несколько на потом.</p>
            </div>
          )}
        </aside>
      )}
      {s.expanded && (
        <div
          className="expanded-player"
          role="dialog"
          aria-modal="true"
          aria-label="Плеер"
          onKeyDown={(e) => {
            if (e.key === "Escape") s.set({ expanded: false });
          }}
        >
          <div className="expanded-heading">
            <span className="eyebrow">ТВОЁ ПОЛЕ ЗВУКА</span>
            <button
              autoFocus
              className="icon-button"
              aria-label="Свернуть плеер"
              onClick={() => s.set({ expanded: false })}
            >
              <ChevronDown />
            </button>
          </div>
          <Cover track={track} size={320} className="expanded-art" />
          <div className="expanded-title">
            <div>
              <h2>{track?.title || "Выбери музыку"}</h2>
              <p>
                {track?.artist || "Здесь будет твой следующий любимый трек"}
              </p>
            </div>
            {track && (
              <button
                className={`icon-button ${favorite ? "selected" : ""}`}
                aria-label="В любимые"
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
              {s.sleepAt ? "Таймер включён" : "Сон через 30 мин"}
            </button>
            <button
              className="icon-button"
              aria-label="Открыть очередь"
              onClick={() => s.set({ expanded: false, queueOpen: true })}
            >
              <ListMusic />
            </button>
            <button
              className="icon-button"
              aria-label="Настроить звук"
              onClick={() => {
                s.set({ expanded: false });
                onEqualizer();
              }}
            >
              <SlidersHorizontal />
            </button>
          </div>
          {s.error && <p className="error-text">{s.error}</p>}
          <span className="expanded-brand">
            <Music2 size={15} />
            поле
          </span>
        </div>
      )}
    </>
  );
}
