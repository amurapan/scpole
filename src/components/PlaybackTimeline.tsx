import { Segment } from "./Segment";
import { useEffect, useRef } from "react";
import { usePlayer, seek } from "../core/player";
import { formatTime } from "../core/model";
import { tr } from "../core/i18n";

export function PlaybackTimeline({
  expanded = false,
  showSegmentTools = false,
}: {
  expanded?: boolean;
  showSegmentTools?: boolean;
}) {
  const id = usePlayer((s) => s.queue[s.index]?.id);
  const input = useRef<HTMLInputElement>(null);
  const label = useRef<HTMLSpanElement>(null);
  const dragging = useRef(false);
  const pending = useRef<number | null>(null);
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
      const actual = Math.min(
        snapshot.duration || Infinity,
        snapshot.position +
          (advancing ? Math.min(1, (performance.now() - stamp) / 1000) : 0),
      );
      const position =
        dragging.current && pending.current !== null ? pending.current : actual;
      if (input.current && !dragging.current) {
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
    const finishDrag = (event: Event) => {
      if (!dragging.current) return;
      dragging.current = false;
      const target = pending.current;
      pending.current = null;
      if (event.type === "pointerup" && target !== null) seek(target);
      update();
    };
    window.addEventListener("pointerup", finishDrag);
    window.addEventListener("pointercancel", finishDrag);
    window.addEventListener("blur", finishDrag);
    document.addEventListener("visibilitychange", visibility);
    update();
    return () => {
      unsubscribe();
      cancelAnimationFrame(frame);
      document.removeEventListener("visibilitychange", visibility);
      window.removeEventListener("pointerup", finishDrag);
      window.removeEventListener("pointercancel", finishDrag);
      window.removeEventListener("blur", finishDrag);
    };
  }, []);
  return (
    <div className="timeline" dir="ltr">
      <span ref={label}>{formatTime(usePlayer.getState().position)}</span>
      {expanded && id && <Segment key={id} id={id} showTools={showSegmentTools} />}
      <input
        ref={input}
        aria-label={tr("Позиция воспроизведения")}
        type="range"
        min="0"
        max={duration || 1}
        step="0.1"
        defaultValue={Math.min(usePlayer.getState().position, duration || 1)}
        disabled={!hasTrack || !duration}
        onPointerDown={() => {
          dragging.current = true;
          pending.current = null;
        }}
        onChange={(e) => {
          e.currentTarget.style.setProperty(
            "--progress",
            `${duration ? (Number(e.target.value) / duration) * 100 : 0}%`,
          );
          if (dragging.current) pending.current = Number(e.target.value);
          else seek(Number(e.target.value));
        }}
      />
      <span>{formatTime(duration)}</span>
    </div>
  );
}
