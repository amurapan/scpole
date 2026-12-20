import { useEffect, useRef, useState } from "react";
import { Heart, Play, SkipForward, SkipBack, Star } from "lucide-react";
import type { Track } from "../core/model";
import { db, saveTrack, toggleLike } from "../core/db";
import { playQueue, pause, seek, usePlayer } from "../core/player";
import { rememberSkip } from "../core/discovery";
import { task } from "../core/ui";
import { Modal, Cover } from "./common";
import { tr } from "../core/i18n";
export function Moments({
  tracks,
  onClose,
}: {
  tracks: Track[];
  onClose: () => void;
}) {
  const [index, setIndex] = useState(0),
    [remaining, setRemaining] = useState(30),
    [playing, setPlaying] = useState(false),
    [liked, setLiked] = useState(false);
  const generation = useRef(0),
    timer = useRef<ReturnType<typeof setInterval> | undefined>(undefined),
    start = useRef(0),
    touch = useRef(0),
    keep = useRef(false);
  const track = tracks[index];
  const stop = () => {
    generation.current++;
    clearInterval(timer.current);
  };
  useEffect(() => {
    setPlaying(false);
    setRemaining(30);
    setLiked(!!track?.liked);
    if (track) task(sample);
    return () => {
      stop();
      if (
        !keep.current &&
        usePlayer.getState().queue[usePlayer.getState().index]?.id === track?.id
      )
        pause();
    };
  }, [track?.id]);
  function move(direction: number) {
    if (index + direction < 0 || index + direction >= tracks.length) return;
    if (remaining > 22 && playing && track) rememberSkip(track.id);
    stop();
    setIndex((i) => Math.max(0, Math.min(tracks.length - 1, i + direction)));
  }
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).matches("input,textarea")) return;
      if (e.key === "ArrowDown" || e.key === "ArrowRight") {
        e.preventDefault();
        e.stopImmediatePropagation();
        move(1);
      }
      if (e.key === "ArrowUp" || e.key === "ArrowLeft") {
        e.preventDefault();
        e.stopImmediatePropagation();
        move(-1);
      }
    };
    document.addEventListener("keydown", key, true);
    return () => document.removeEventListener("keydown", key, true);
  }, [index, remaining, playing]);
  async function sample() {
    if (!track) return;
    stop();
    const ticket = generation.current;
    setRemaining(30);
    setPlaying(true);
    await playQueue([track], 0, 30);
    if (ticket !== generation.current) return;
    let started = false,
      heard = 0,
      last = -1;
    const deadline = Date.now() + 90000;
    timer.current = setInterval(() => {
      const p = usePlayer.getState();
      if (
        p.queue[p.index]?.id !== track.id ||
        p.error ||
        Date.now() > deadline
      ) {
        stop();
        setPlaying(false);
        return;
      }
      if (!started && p.playing && !p.busy) {
        started = true;
        start.current = Math.min(45, (p.duration || track.duration) * 0.35);
        seek(start.current);
        last = -1;
      }
      if (p.playing && !p.busy && last >= 0) {
        const delta = p.position - last;
        if (delta > 0 && delta < 2) heard += delta;
      }
      last = p.position;
      setRemaining(Math.max(0, 30 - heard));
      if (heard >= 30 || (started && !p.playing && !p.busy)) {
        stop();
        pause();
        setPlaying(false);
      }
    }, 200);
  }
  return (
    <Modal title={tr("Моменты")} onClose={onClose}>
      <div
        className="moment-card"
        onTouchStart={(e) => (touch.current = e.touches[0].clientY)}
        onTouchEnd={(e) => {
          const d = e.changedTouches[0].clientY - touch.current;
          if (Math.abs(d) > 70) move(d < 0 ? 1 : -1);
        }}
      >
        {track ? (
          <>
            <Cover track={track} size={300} />
            <small>
              {index + 1} / {tracks.length} · {tr("30 секунд для открытия")}
            </small>
            <h2>{track.title}</h2>
            <p>{track.artist}</p>
            <progress max={30} value={30 - remaining} />
            <div className="button-row">
              <button
                aria-label={tr("Предыдущий момент")}
                disabled={!index}
                onClick={() => move(-1)}
              >
                <SkipBack />
              </button>
              <button className="primary-button" onClick={() => task(sample)}>
                <Play size={18} />
                {playing ? tr("Начать заново") : tr("Послушать момент")}
              </button>
              <button
                aria-label={tr("Следующий момент")}
                disabled={index >= tracks.length - 1}
                onClick={() => move(1)}
              >
                <SkipForward />
              </button>
            </div>
            <div className="button-row">
              <button
                aria-pressed={liked}
                onClick={() =>
                  task(async () => {
                    const t = (await db.tracks.get(track.id)) || track;
                    await toggleLike(t);
                    setLiked(!t.liked);
                  })
                }
              >
                <Heart fill={liked ? "currentColor" : "none"} />
                {tr("Нравится")}
              </button>
              <button
                onClick={() =>
                  task(async () => {
                    await saveTrack(track);
                    await db.tracks.update(track.id, {
                      superliked: true,
                      liked: true,
                      updatedAt: Date.now(),
                    });
                    setLiked(true);
                  })
                }
              >
                <Star />
                {tr("Суперлайк")}
              </button>
            </div>
            <button
              className="text-button"
              onClick={() => {
                keep.current = true;
                stop();
                task(async () => {
                  await playQueue(tracks, index);
                  onClose();
                });
              }}
            >
              {tr("Слушать целиком")}
            </button>
          </>
        ) : (
          <p>{tr("Сначала найди музыку или добавь треки в библиотеку.")}</p>
        )}
      </div>
    </Modal>
  );
}
