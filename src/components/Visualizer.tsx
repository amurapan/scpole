import { useEffect, useRef } from "react";
import { spectrum, isNative, applyEqualizer } from "../core/player";
import { tr } from "../core/i18n";
export function Visualizer() {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const el = canvas.current;
    if (!el) return;
    void applyEqualizer().catch(() => {});
    const ctx = el.getContext("2d");
    if (!ctx) return;
    let frame = 0;
    const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const draw = () => {
      const data = spectrum();
      const dpr = Math.min(devicePixelRatio, 2),
        w = el.clientWidth,
        h = el.clientHeight;
      if (el.width !== w * dpr || el.height !== h * dpr) {
        el.width = w * dpr;
        el.height = h * dpr;
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);
      ctx.fillStyle = getComputedStyle(el).color;
      for (let i = 0; i < 64; i++) {
        const value =
          data[Math.floor(Math.pow(i / 64, 2) * (data.length - 1))] || 0;
        const height = Math.max(2, (value / 255) * h);
        ctx.fillRect((i * w) / 64, h - height, w / 64 - 2, height);
      }
      frame = requestAnimationFrame(draw);
    };
    if (!reduced) draw();
    return () => cancelAnimationFrame(frame);
  }, []);
  return isNative ? (
    <p className="subtle">
      {tr("Спектр доступен в веб-плеере и на компьютере")}
    </p>
  ) : (
    <canvas
      ref={canvas}
      className="audio-spectrum"
      aria-label={tr("Спектр воспроизводимого звука")}
    />
  );
}
