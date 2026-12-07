import { useEffect, useRef } from "react";
import { usePlayer, seek } from "../core/player";
import { formatTime } from "../core/model";
import { tr } from "../core/i18n";

export function PlaybackTimeline() {
  const input = useRef<HTMLInputElement>(null);
  const label = useRef<HTMLSpanElement>(null);
  const duration = usePlayer((s) => s.duration);
  const hasTrack = usePlayer((s) => !!s.queue[s.index]);
  useEffect(() => {
    let stamp = performance.now(),
      snapshot = usePlayer.getState(),
      frame = 0;
    let visible = !document.hidden;
    const draw = () => {
      frame = 0;
      const advancing = snapshot.playing && !snapshot.busy;
      const position = Math.min(
        snapshot.duration || Infinity,
        snapshot.position +
          (advancing ? Math.min(1, (performance.now() - stamp) / 1000) : 0),
      );
      if (input.current && document.activeElement !== input.current) {
        input.current.value = String(position);
        input.current.style.setProperty(
          "--progress",
          `${snapshot.duration ? (position / snapshot.duration) * 100 : 0}%`,
        );
      }
      if (label.current) label.current.textContent = formatTime(position);
      if (visible && advancing) frame = requestAnimationFrame(draw);
    };
    const update = () => {
      snapshot = usePlayer.getState();
      stamp = performance.now();
      cancelAnimationFrame(frame);
      draw();
    };
    const unsubscribe = usePlayer.subscribe((s, old) => {
      if (
        s.position !== old.position ||
        s.playing !== old.playing ||
        s.busy !== old.busy ||
        s.duration !== old.duration
      )
        update();
    });
    const visibility = () => {
      visible = !document.hidden;
      update();
    };
    document.addEventListener("visibilitychange", visibility);
    update();
    return () => {
      unsubscribe();
      cancelAnimationFrame(frame);
      document.removeEventListener("visibilitychange", visibility);
    };
  }, []);
  return (
    <div className="timeline" dir="ltr">
      <span ref={label}>{formatTime(usePlayer.getState().position)}</span>
      <input
        ref={input}
        aria-label={tr("Позиция воспроизведения")}
        type="range"
        min="0"
        max={duration || 1}
        step="0.1"
        defaultValue={Math.min(usePlayer.getState().position, duration || 1)}
        disabled={!hasTrack || !duration}
        onChange={(e) => {
          e.currentTarget.style.setProperty(
            "--progress",
            `${duration ? (Number(e.target.value) / duration) * 100 : 0}%`,
          );
          seek(Number(e.target.value));
        }}
      />
      <span>{formatTime(duration)}</span>
    </div>
  );
}
