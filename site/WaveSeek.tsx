import { useId, useMemo, useState, type CSSProperties } from "react";
import { formatTime } from "../src/core/model";

// Preserve the transients of each recording, smoothing only at the joins.
// Both halves of the envelope are sampled from the same peak data.
function contour(peaks: number[]) {
  const count = peaks.length;
  const values = peaks.map((peak, i) => {
    const near = ((peaks[i - 1] ?? peak) + (peaks[i + 1] ?? peak)) / 2;
    return Math.pow((peak * 0.72 + near * 0.28) / 100, 3);
  });
  const max = Math.max(...values, 0.01);
  const step = 480 / (count - 1);
  return values
    .map((amp, i) => {
      const x = (step * i).toFixed(2);
      const y = (24 - (1.1 + (amp / max) * 20)).toFixed(2);
      if (!i) return "M0 " + y;
      const mid = (step * (i - 0.5)).toFixed(2);
      return " S" + mid + " " + y + " " + x + " " + y;
    })
    .join("");
}
export function WaveSeek({
  bars,
  time,
  duration,
  onSeek,
  label,
}: {
  bars: number[];
  time: number;
  duration: number;
  onSeek: (seconds: number) => void;
  label: string;
}) {
  const id = useId();
  const d = useMemo(() => contour(bars), [bars]);
  const [hover, setHover] = useState<number | null>(null);
  const progress = Math.min(1, Math.max(0, time / duration));
  return (
    <div
      className="signal"
      style={
        {
          "--played": progress * 100 + "%",
          "--cursor": (hover ?? progress) * 100 + "%",
        } as CSSProperties
      }
    >
      <svg viewBox="0 0 480 48" preserveAspectRatio="none" aria-hidden="true">
        <defs>
          <path id={id} d={d + "L480 24H0Z"} />
          {["heard", "unheard"].map((part) => (
            <linearGradient
              key={part}
              className={part + "-fill"}
              id={id + "-" + part}
              x1="0%"
              y1="0%"
              x2="0%"
              y2="100%"
            >
              <stop offset="0%" stopColor="currentColor" stopOpacity=".95" />
              <stop offset="100%" stopColor="currentColor" stopOpacity=".3" />
            </linearGradient>
          ))}
        </defs>
        {[false, true].map((filled) => (
          <g
            key={Number(filled)}
            className={filled ? "heard" : "unheard"}
            fill={"url(#" + id + (filled ? "-heard)" : "-unheard)")}
          >
            <use href={"#" + id} />
            <use href={"#" + id} transform="translate(0 48) scale(1 -1)" />
            <path d={d} stroke="currentColor" fill="none" strokeWidth={1.4} />
            <path
              d={d}
              stroke="currentColor"
              fill="none"
              strokeWidth={1.4}
              transform="translate(0 48) scale(1 -1)"
            />
          </g>
        ))}
      </svg>
      <i className="needle" aria-hidden="true" />
      {hover != null && (
        <span aria-hidden="true" className="cue-time">
          {formatTime(hover * duration)}
        </span>
      )}
      <input
        type="range"
        min="0"
        max={duration}
        step=".05"
        value={time}
        aria-label={label}
        aria-valuetext={formatTime(time) + " / " + formatTime(duration)}
        onPointerMove={(e) => {
          const rect = e.currentTarget.getBoundingClientRect();
          setHover(
            Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width)),
          );
        }}
        onPointerLeave={() => setHover(null)}
        onPointerCancel={() => setHover(null)}
        onPointerUp={(e) => {
          if (e.pointerType !== "mouse") setHover(null);
        }}
        onChange={(e) => onSeek(+e.target.value)}
      />
    </div>
  );
}
