import { useLayoutEffect, useRef, useState } from "react";
import { FolderPlus, ArrowDownToLine } from "lucide-react";
import ridge from "../src/assets/field/ridge.webp";
import { clamp, ease } from "./handoff";
import { screenRenderer, screenShape } from "./screen";

function useReel() {
  const section = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const el = section.current!;
    const stage = el.querySelector<HTMLElement>(".reel")!;
    const photo = stage.querySelector<HTMLImageElement>("img")!;
    const canvas = stage.querySelector("canvas")!;
    const reduced = matchMedia("(prefers-reduced-motion:reduce)");
    let frame = 0,
      last = 0,
      p = -1,
      ready = false,
      attempted = false,
      w = 0,
      h = 0,
      changed = true;
    let engine: ReturnType<typeof screenRenderer>;
    function request() {
      if (!frame && !document.hidden) frame = requestAnimationFrame(render);
    }
    function resize() {
      w = stage.clientWidth;
      h = stage.clientHeight;
      changed = true;
      request();
    }
    function render(now: number) {
      frame = 0;
      const { top, bottom } = el.getBoundingClientRect();
      // Changing the motion preference also releases the pinned sections
      // above us. Update the resting frame even if that moved it offscreen.
      if (
        !w ||
        !h ||
        (!reduced.matches && (top > innerHeight + 80 || bottom < -80))
      )
        return;
      const dt = Math.min(0.09, (now - last) * 0.001);
      last = now;
      const dest = reduced.matches ? 1 : clamp((0.61 - top / h) / 1.24);
      const diff = dest - p;
      if (!changed && diff === 0) return;
      changed = false;
      p =
        reduced.matches || Math.abs(diff) > 0.5 || Math.abs(diff) < 0.00025
          ? dest
          : p + diff * (1 - Math.exp(-dt * 14));
      const shape = screenShape(w, h, p);
      if (ready && !attempted && !reduced.matches) {
        attempted = true;
        try {
          engine = screenRenderer(canvas, photo);
        } catch {
          engine = undefined;
        }
      }
      const render3d = engine && !reduced.matches;
      if (render3d) engine!.draw(w, h, shape);
      stage.toggleAttribute("data-webgl", !!render3d);
      stage.style.setProperty("--rim", shape.mask);
      stage.style.setProperty("--draw", String(ease(p, 0, 0.43)));
      stage.style.setProperty("--wire", String(1 - ease(p, 0.49, 0.86)));
      stage.style.setProperty("--flow", String(p));
      stage.style.setProperty("--button", String(ease(p, 0.34, 0.63)));
      stage.style.setProperty("--label", String(ease(p, 0.52, 0.7)));
      stage.style.setProperty("--hint", String(ease(p, 0.66, 0.91)));
      stage.style.setProperty("--shift", String(1 - ease(p, 0.015, 0.74)));
      if (p !== dest) request();
    }
    function loaded() {
      ready = photo.naturalWidth > 0;
      changed = true;
      request();
    }
    function lost(e: Event) {
      e.preventDefault();
      engine = undefined;
      stage.removeAttribute("data-webgl");
    }
    function restore() {
      attempted = false;
      resize();
    }
    const observer = new ResizeObserver(resize);
    observer.observe(stage);
    observer.observe(document.body);
    window.addEventListener("scroll", request, { passive: true });
    window.addEventListener("resize", resize);
    document.addEventListener("visibilitychange", resize);
    reduced.addEventListener("change", resize);
    canvas.addEventListener("webglcontextlost", lost);
    canvas.addEventListener("webglcontextrestored", restore);
    photo.addEventListener("load", loaded);
    resize();
    if (photo.complete) loaded();
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", request);
      window.removeEventListener("resize", resize);
      document.removeEventListener("visibilitychange", resize);
      reduced.removeEventListener("change", resize);
      canvas.removeEventListener("webglcontextlost", lost);
      canvas.removeEventListener("webglcontextrestored", restore);
      photo.removeEventListener("load", loaded);
      engine?.dispose();
    };
  }, []);
  return section;
}
export function LocalReel({
  busy,
  onFiles,
}: {
  busy: boolean;
  onFiles: (files: File[]) => void;
}) {
  const ref = useReel();
  const input = useRef<HTMLInputElement>(null);
  const [drag, setDrag] = useState(false);
  const title = (
    <>
      <span>Своя</span> <span>музыка</span>
    </>
  );
  const action = busy
    ? "Добавляем…"
    : drag
      ? "Отпусти, чтобы добавить"
      : "Выбрать файлы";
  return (
    <section
      id="local"
      className="reel-track"
      ref={ref}
      aria-labelledby="local-title"
    >
      <div
        className="reel"
        data-drag={drag}
        onDragOver={(e) => {
          if (!e.dataTransfer.types.includes("Files")) return;
          e.preventDefault();
          e.dataTransfer.dropEffect = busy ? "none" : "copy";
          if (!busy) setDrag(true);
        }}
        onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null))
            setDrag(false);
        }}
        onDrop={(e) => {
          e.preventDefault();
          setDrag(false);
          if (!busy && e.dataTransfer.files.length)
            onFiles(Array.from(e.dataTransfer.files));
        }}
      >
        <svg
          className="cable"
          aria-hidden="true"
          viewBox="0 0 1400 760"
          fill="none"
          preserveAspectRatio="none"
        >
          <defs>
            <linearGradient id="cord" x1="0" x2="1" y1="0" y2=".15">
              <stop stopColor="#506aff" />
              <stop offset=".36" stopColor="#2d3dd8" />
              <stop offset="1" stopColor="#6d94ff" />
            </linearGradient>
          </defs>
          <path
            d="M-65 -180 C 460 -35 620 360 264 389 S 36 34 439 73 C 850 113 865 340 1070 209 S 1365 116 1372 398 C 1374 546 1467 617 1602 613"
            stroke="url(#cord)"
            strokeWidth="34"
            pathLength="1"
            strokeLinecap="round"
          />
        </svg>
        <div className="screen-image">
          <img loading="lazy" alt="" src={ridge} />
        </div>
        <canvas aria-hidden="true" />
        <div className="reel-slice">
          <h2 id="local-title" className="reel-type">
            {title}
          </h2>
        </div>
        <div className="reel-slice reel-light" aria-hidden="true">
          <div className="reel-type">{title}</div>
        </div>
        <input
          ref={input}
          type="file"
          multiple
          hidden
          aria-label="Выбрать свои аудиофайлы"
          accept="audio/*,.flac,.m4a,.opus"
          onChange={(e) => {
            if (e.target.files?.length) onFiles(Array.from(e.target.files));
            e.target.value = "";
          }}
        />
        <button
          className="pick-files"
          disabled={busy}
          aria-label={action}
          onClick={() => input.current?.click()}
        >
          <span className="pick-icon">
            {drag ? <ArrowDownToLine /> : <FolderPlus />}
          </span>
          <span className="pick-label">{action}</span>
        </button>
        <p>Треки останутся в библиотеке этого браузера.</p>
      </div>
    </section>
  );
}
