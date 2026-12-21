import {
  memo,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { activeLyric, type LyricLine } from "../core/lyrics";
import { audio, isNative, spectrum } from "../core/player";
import { tr } from "../core/i18n";
import "./sing.css";

interface Props {
  lines: LyricLine[];
  position: number;
  duration: number;
  offset?: number;
  words: boolean;
  playing: boolean;
  seekTo: (time: number) => void;
  demo?: boolean;
}

// Use the real audio clock between the less frequent store updates. Only the
// current line needs a paint, and the rest of the player stays out of the loop.
function useClock(
  onFrame: (time: number) => void,
  playing: boolean,
  position: number,
) {
  const ref = useRef<HTMLDivElement>(null);
  const draw = useRef(onFrame);
  const sync = useRef({ pos: position, at: performance.now() });
  draw.current = onFrame;
  useLayoutEffect(() => {
    sync.current = { pos: position, at: performance.now() };
    draw.current(
      playing && audio && !audio.paused && !isNative
        ? audio.currentTime
        : position,
    );
  }, [position, playing]);
  useEffect(() => {
    const node = ref.current;
    if (!node || !playing) return;
    const reduced = matchMedia("(prefers-reduced-motion: reduce)");
    let visible = false,
      raf = 0;
    function step() {
      if (!isNative && audio && !audio.paused) {
        draw.current(audio.currentTime);
      } else if (isNative) {
        const elapsed = Math.min(
          1,
          Math.max(0, (performance.now() - sync.current.at) / 1000),
        );
        draw.current(sync.current.pos + elapsed);
      }
      raf = requestAnimationFrame(step);
    }
    function update() {
      cancelAnimationFrame(raf);
      if (visible && !document.hidden && !reduced.matches) step();
    }
    const observer = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      update();
    });
    observer.observe(node);
    document.addEventListener("visibilitychange", update);
    reduced.addEventListener("change", update);
    return () => {
      cancelAnimationFrame(raf);
      observer.disconnect();
      document.removeEventListener("visibilitychange", update);
      reduced.removeEventListener("change", update);
    };
  }, [playing]);
  return ref;
}

function timedParts(line: LyricLine, next: number) {
  if (line.words.length) return line.words;
  // Ordinary LRC has only a line time. Distribute that interval by word
  // length for the optional sweep, while seeking still uses the real line.
  const parts = line.text.match(/\S+\s*/gu) || [line.text];
  let index = 0;
  return parts.map((text) => {
    const time =
      line.time + ((next - line.time) * index) / Math.max(1, line.text.length);
    index += text.length;
    return { time, text };
  });
}

const Phrase = memo(
  function Phrase({
    line,
    next,
    words,
    depth,
    demo,
    onJump,
  }: {
    line: LyricLine;
    next: number;
    words: boolean;
    depth: number;
    demo: boolean;
    onJump: (time: number) => void;
  }) {
    const end =
      line.endTime ??
      (line.words.length ? next : Math.min(next, line.time + 7));
    const parts = useMemo(() => timedParts(line, end), [line, end]);
    const timed = line.time >= 0;
    const content =
      words && timed
        ? parts.map(({ text, time }, i) => {
            const token = (
              <span
                className="sing-ink"
                data-start={time}
                data-end={parts[i + 1]?.time ?? end}
              >
                {text.trim()}
              </span>
            );
            return (
              <span key={i} className="sing-unit">
                {demo ? (
                  <button type="button" onClick={() => onJump(time)}>
                    {token}
                  </button>
                ) : (
                  token
                )}
                {/\s$/.test(text) ? " " : ""}
              </span>
            );
          })
        : line.text;
    const props = {
      className: "sing-row",
      "data-depth": depth,
      "aria-current": depth === 0,
    };
    if (!timed) return <div {...props}>{content}</div>;
    if (demo && words) return <div {...props}>{content}</div>;
    return (
      <button
        {...props}
        type="button"
        aria-label={line.text.trim()}
        onClick={(e) => {
          const word = (e.target as HTMLElement).closest<HTMLElement>(
            "[data-start]",
          );
          onJump(
            line.words.length && word ? Number(word.dataset.start) : line.time,
          );
        }}
      >
        {content}
      </button>
    );
  },
  (a, b) =>
    a.line === b.line &&
    a.depth === b.depth &&
    a.next === b.next &&
    a.words === b.words &&
    a.demo === b.demo,
);

export const SingAlong = memo(function SingAlong({
  lines,
  position,
  duration,
  offset = 0,
  playing,
  words,
  seekTo,
  demo = false,
}: Props) {
  const [manual, setManual] = useState(false);
  const list = useRef<HTMLDivElement>(null);
  const [index, setIndex] = useState(() =>
    activeLyric(lines, position + offset),
  );
  const starts = useMemo(() => lines.findIndex((l) => l.time >= 0), [lines]);
  const current = starts < 0 ? -1 : Math.max(starts, index);
  const seeker = useRef(seekTo);
  const lastIndex = useRef(index);
  const ink = useRef<HTMLElement[]>([]);
  useLayoutEffect(() => {
    seeker.current = seekTo;
  });
  const paint = (time: number) => {
    const now = time + offset;
    const i = activeLyric(lines, now);
    if (i !== lastIndex.current) {
      lastIndex.current = i;
      setIndex(i);
    }
    for (const node of ink.current) {
      const a = Number(node.dataset.start),
        b = Number(node.dataset.end);
      const amount = Math.max(
        0,
        Math.min(1, (now - a) / Math.max(0.04, b - a)),
      );
      const value =
        (now === 0 && a === 0 ? 115 : amount * 130 - 15).toFixed(2) + "%";
      if (node.style.getPropertyValue("--played") !== value)
        node.style.setProperty("--played", value);
    }
  };
  const host = useClock(paint, playing, position);
  const scrollTimer = useRef(0);
  const scrollAnim = useRef(0);
  const manualMode = () => {
    if (starts < 0 || demo) return;
    cancelAnimationFrame(scrollAnim.current);
    setManual(true);
    window.clearTimeout(scrollTimer.current);
    scrollTimer.current = window.setTimeout(() => setManual(false), 5000);
  };
  useEffect(
    () => () => {
      window.clearTimeout(scrollTimer.current);
      cancelAnimationFrame(scrollAnim.current);
    },
    [],
  );
  const jump = (t: number) => {
    setManual(false);
    seeker.current(Math.max(0, t - offset));
  };
  const previous = useRef<LyricLine[]>([]);
  useLayoutEffect(() => {
    const el = list.current;
    if (!el) return;
    const row = el.querySelector<HTMLElement>('[aria-current="true"]');
    ink.current = Array.from(
      row?.querySelectorAll<HTMLElement>(".sing-ink") ?? [],
    );
    paint(
      playing && audio && !audio.paused && !isNative
        ? audio.currentTime
        : position,
    );
    if (!row || manual) return;
    const center = (animate: boolean) => {
      cancelAnimationFrame(scrollAnim.current);
      const target = row.offsetTop + (row.offsetHeight - el.clientHeight) / 2;
      if (!animate || matchMedia("(prefers-reduced-motion:reduce)").matches) {
        el.scrollTop = target;
        return;
      }
      const start = el.scrollTop;
      const delta = target - start;
      if (Math.abs(delta) < 1) return;
      const started = performance.now();
      const dur = 340;
      const tick = (now: number) => {
        const t = Math.min(1, (now - started) / dur);
        el.scrollTop = start + delta * (1 - (1 - t) ** 3);
        if (t < 1) scrollAnim.current = requestAnimationFrame(tick);
      };
      scrollAnim.current = requestAnimationFrame(tick);
    };
    center(previous.current === lines);
    previous.current = lines;
    let initial = true;
    const resize = new ResizeObserver(() => {
      if (!initial) center(false);
      initial = false;
    });
    resize.observe(el);
    resize.observe(row);
    return () => {
      cancelAnimationFrame(scrollAnim.current);
      resize.disconnect();
    };
  }, [current, lines, words, manual, offset]);
  return (
    <div
      ref={host}
      className={
        "sing-view" +
        (starts < 0 ? " untimed" : "") +
        (manual ? " browsing" : "") +
        (demo ? " sing-demo" : "")
      }
    >
      <div
        className="sing-list"
        ref={list}
        onWheel={manualMode}
        onTouchMove={manualMode}
        onKeyDown={(e) => {
          if (
            [
              "PageUp",
              "PageDown",
              "ArrowUp",
              "ArrowDown",
              "Home",
              "End",
              "Tab",
            ].includes(e.key)
          )
            manualMode();
        }}
      >
        {lines.map((line, i) => (
          <Phrase
            key={i}
            line={line}
            demo={demo}
            words={words}
            next={
              lines[i + 1]?.time ?? Math.max(duration + offset, line.time + 1)
            }
            depth={starts < 0 ? -1 : Math.min(3, Math.abs(i - current))}
            onJump={jump}
          />
        ))}
      </div>
      {manual && (
        <button className="sing-follow" onClick={() => setManual(false)}>
          {tr("К текущей строке")}
        </button>
      )}
    </div>
  );
});

// A single smooth contour beneath the words, sampled from the active graph.
export function LyricSpectrum({ playing }: { playing: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const values = useRef(new Float32Array(49));
  const host = useClock(
    () => {
      const el = canvas.current;
      if (!el) return;
      const ctx = el.getContext("2d");
      if (!ctx) return;
      const levels = playing ? spectrum() : null;
      const data = values.current;
      const w = el.width,
        h = el.height;
      ctx.clearRect(0, 0, w, h);
      const points = [];
      for (let i = 0; i < data.length; i++) {
        const f = i / (data.length - 1);
        // Logarithmic bins leave room for low notes. Use the peak within
        // each band so a narrow harmonic cannot fall between two points.
        let peak = 0;
        if (levels) {
          const split = (n: number) =>
            Math.floor(Math.pow(levels.length * 0.52, n / data.length));
          const lo = split(i);
          const hi = Math.max(lo + 1, split(i + 1));
          for (let k = lo; k < hi; k++) peak = Math.max(peak, levels[k]);
        }
        const target = Math.min(1, peak / 211);
        data[i] += (target - data[i]) * (target > data[i] ? 0.23 : 0.085);
        points.push(h - 5 - data[i] * Math.sin(f * Math.PI) ** 0.6 * (h - 12));
      }
      ctx.beginPath();
      ctx.moveTo(0, h - 5);
      const step = w / (data.length - 1);
      for (let i = 1; i < data.length; i++) {
        ctx.quadraticCurveTo(
          (i - 1) * step,
          points[i - 1],
          (i - 0.5) * step,
          (points[i - 1] + points[i]) / 2,
        );
      }
      ctx.lineTo(w, h - 5);
      ctx.strokeStyle = "#ff94482e";
      ctx.lineWidth = 12;
      ctx.stroke();
      ctx.strokeStyle = "#ffb47e";
      ctx.lineWidth = 3.6;
      ctx.stroke();
      ctx.lineTo(w, h);
      ctx.lineTo(0, h);
      const fill = ctx.createLinearGradient(0, 0, 0, h);
      fill.addColorStop(0, "#ff9657af");
      fill.addColorStop(1, "#ff865008");
      ctx.fillStyle = fill;
      ctx.fill();
    },
    playing,
    0,
  );
  return (
    <div ref={host} className="sing-spectrum" aria-hidden="true">
      <canvas width="1100" height="156" ref={canvas} />
    </div>
  );
}
