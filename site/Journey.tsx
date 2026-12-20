import { useLayoutEffect, useRef, type ReactNode } from "react";
import { ArrowDown, Pause, Play } from "lucide-react";
import { spectrum, usePlayer } from "../src/core/player";
import { samples } from "../src/core/sampler";
import photo from "../src/assets/field/horizon.webp";
import { meadow, pose, lane } from "./meadow";

import { clamp, ease, handoff } from "./handoff";

// The covers are DOM planes, so artwork stays sharp on a low-resolution GPU.
// CSS looks down -Z; the grass shader uses +Z and the same focal length.
export function Journey({
  navigation,
  children,
  playingIndex,
  onSelect,
}: {
  navigation: ReactNode;
  children: ReactNode;
  playingIndex: number;
  onSelect: (index: number) => void;
}) {
  const story = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const el = story.current!;
    const stage = el.querySelector<HTMLElement>(".viewfinder")!;
    const canvas = el.querySelector("canvas")!;
    const poster = el.querySelector<HTMLElement>(".poster")!;
    const world = el.querySelector<HTMLElement>(".sleeves")!;
    const gallery = Array.from(world.children) as HTMLElement[];
    const explore = el.querySelector<HTMLElement>(".explore")!;
    const caption = el.querySelector<HTMLElement>(".journey-caption")!;
    const skip = el.querySelector<HTMLElement>(".skip")!;
    const reduced = matchMedia("(prefers-reduced-motion: reduce)");
    const lyricEntry = document.querySelector<HTMLElement>(".lyric-entry")!;
    const wrap = document.querySelector<HTMLElement>(".album-stage")!;
    const room = document.querySelector<HTMLElement>(".looks")!;
    const renderLayers = [lyricEntry, room];
    const fold = handoff(stage, wrap);
    let engine: ReturnType<typeof meadow>;
    let attempted = false,
      frame = 0,
      previous = 0,
      wind = 0,
      width = 0,
      height = 0,
      overlap = 0,
      travel = 1;
    let closing = 0,
      p = 0,
      x = 0,
      y = 0,
      mx = 0,
      my = 0,
      energy = 0,
      dirty = true;
    function resize() {
      width = stage.clientWidth;
      height = stage.clientHeight;
      overlap = -parseFloat(getComputedStyle(el).marginBottom);
      travel = Math.max(1, el.offsetHeight - height - overlap);
      fold.measure();
      dirty = true;
      queue();
    }
    function render(now: number) {
      frame = 0;
      const dt = Math.min((now - previous) / 1000, 0.09);
      previous = now;
      const top = el.getBoundingClientRect().top;
      const remaining = top + travel + overlap;
      const target = overlap ? clamp(1 - remaining / overlap) : 0;
      const positions = dirty
        ? renderLayers.map((node) => node.getBoundingClientRect().top)
        : [];
      const reduce = reduced.matches;
      const requested = reduce ? 0 : clamp(-top / travel);
      const immediate =
        reduce ||
        top > 0 ||
        top <= -travel ||
        Math.abs(requested - p) > 0.4 ||
        requested === 0;
      const delta = 1 - Math.exp(-dt * 15);
      p = immediate ? requested : p + (requested - p) * delta;
      if (Math.abs(p - requested) < 0.0001) p = requested;
      x += (mx - x) * delta;
      y += (my - y) * delta;
      if (dirty) {
        dirty = false;
        positions.forEach((v, i) => {
          const k = reduce
            ? 1
            : ease((innerHeight - v) / innerHeight, 0.01, 0.8);
          const distance = 1 - k;
          const node = renderLayers[i];
          if (i === 0) {
            node.style.setProperty(
              "--turn",
              `perspective(1500px) translate3d(${-11 * distance}%,0,${-430 * distance}px) rotateX(${distance * 36}deg) rotateY(${distance * 12}deg) rotateZ(${distance * -6}deg)`,
            );
          } else
            node.style.setProperty(
              "--tilt",
              `perspective(1400px) rotateY(${-44 * distance}deg) translateZ(${-210 * distance}px)`,
            );
        });
      }
      const gap = target - closing;
      if (
        reduce ||
        Math.abs(gap) > 0.48 ||
        Math.abs(gap) < 0.0003 ||
        remaining < -height * 0.1 ||
        remaining > overlap + height * 0.1
      )
        closing = target;
      else closing += gap * (1 - Math.exp(-dt * 17));
      if (closing !== target) queue();
      fold.draw(closing, Math.max(0, remaining));
      if (closing === 1 || top >= innerHeight) return;
      const grow = ease(p, 0, 0.115),
        dive = ease(p, 0.11, 0.285),
        land = ease(p, 0.86, 1);
      const travelP = clamp((p - 0.16) / 0.84);
      const reveal = ease(p, 0.105, 0.135);
      const camera = pose(travelP, width / height, x, y);
      // Start uploading the buffers early. The photograph remains visible until
      // the descent and the perspective gallery also works without WebGL.
      if (p > 0.015 && !attempted) {
        attempted = true;
        try {
          engine = meadow(canvas);
        } catch {
          engine = undefined;
        }
        canvas.hidden = !engine;
      }
      const visible = !reduce && p > 0.103 && closing < 0.86;
      if (visible) {
        if (usePlayer.getState().playing) {
          const bands = spectrum();
          energy += (bands[3] / 255 - energy) * 0.16;
        } else energy *= 0.89;
        wind += dt;
        engine?.draw(camera, wind, energy, width, height);
        const focal = height * camera.lens;
        world.style.perspective = focal + "px";
        for (const [i, card] of gallery.entries()) {
          const left = i % 2 === 0 ? -1 : 1;
          const z = 11 + i * 8;
          const distance = z - camera.z;
          const alpha =
            (1 - ease(distance, 11, 22)) * ease(distance, 0.8, 2.2) * reveal;
          card.style.visibility = alpha <= 0 ? "hidden" : "visible";
          if (!alpha) continue;
          const spread = Math.min(1, 0.6 * camera.aspect + 0.17);
          const cx = lane(z) - camera.x + left * 2.6 * spread;
          const cy = camera.y - 2.25 - Math.sin(wind * 0.65 + i * 9) * 0.125;
          card.style.opacity = String(alpha);
          card.style.transform = `translateZ(${focal}px) rotateZ(${-camera.roll}rad) rotateX(${camera.pitch}rad) rotateY(${camera.yaw}rad) translate3d(${cx * 100}px,${cy * 100}px,${-distance * 100}px) rotateY(${-left * 0.52 + Math.cos(z * 0.123) * 0.2}rad) rotateZ(${left * 0.076}rad) scale(${0.56 + 0.44 * spread})`;
        }
      }
      stage.style.setProperty("--grow", String(grow));
      stage.style.setProperty("--dive", String(dive));
      stage.style.setProperty("--arrive", String(land));
      stage.style.setProperty("--scene", String(reveal));
      stage.style.setProperty("--chrome", String(1 - ease(p, 0, 0.075)));
      stage.style.setProperty("--headline", String(1 - ease(p, 0.03, 0.158)));
      stage.style.setProperty("--lift", String(ease(p, 0.03, 0.2)));
      poster.style.visibility = dive >= 1 ? "hidden" : "visible";
      explore.inert = p > 0.065;
      poster.inert = p > 0.14;
      caption.inert = land < 0.6 || closing > 0.6;
      skip.inert = reveal < 0.3 || land > 0.68;
      world.inert = reveal < 0.8 || land > 0;
      if (!reduce && (visible || requested !== p)) queue();
    }
    function queue() {
      if (!frame && !document.hidden) frame = requestAnimationFrame(render);
    }
    function request() {
      dirty = true;
      queue();
    }
    function pointer(e: PointerEvent) {
      if (e.pointerType !== "mouse" || p < 0.1 || p > 0.995) return;
      mx = e.clientX / innerWidth - 0.5;
      my = 0.5 - e.clientY / innerHeight;
    }
    function lost(e: Event) {
      e.preventDefault();
      engine = undefined;
      canvas.hidden = true;
    }
    function restore() {
      attempted = false;
      canvas.hidden = false;
      request();
    }
    const observer = new ResizeObserver(resize);
    observer.observe(document.body);
    observer.observe(stage);
    observer.observe(wrap);
    observer.observe(wrap.querySelector(".albums")!);
    const filter = new MutationObserver(resize);
    filter.observe(wrap.querySelector(".albums")!, { childList: true });
    resize();
    render(performance.now());
    window.addEventListener("scroll", request, { passive: true });
    window.addEventListener("resize", resize);
    stage.addEventListener("pointermove", pointer);
    document.addEventListener("visibilitychange", request);
    reduced.addEventListener("change", resize);
    canvas.addEventListener("webglcontextlost", lost);
    canvas.addEventListener("webglcontextrestored", restore);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      filter.disconnect();
      engine?.dispose();
      window.removeEventListener("scroll", request);
      window.removeEventListener("resize", resize);
      stage.removeEventListener("pointermove", pointer);
      document.removeEventListener("visibilitychange", request);
      reduced.removeEventListener("change", resize);
      canvas.removeEventListener("webglcontextlost", lost);
      canvas.removeEventListener("webglcontextrestored", restore);
    };
  }, []);
  return (
    <header className="journey" ref={story}>
      {navigation}
      <div className="viewfinder">
        <div className="vista">
          <canvas aria-hidden="true" />
          <div className="sleeves">
            {samples.map((s, index) => {
              const Icon = playingIndex === index ? Pause : Play;
              return (
                <button
                  type="button"
                  key={s.track.id}
                  aria-label={s.track.title}
                  aria-pressed={playingIndex === index}
                  onClick={() => onSelect(index)}
                >
                  <img alt="" src={s.cover} draggable={false} />
                  <Icon fill="currentColor" size={46} />
                </button>
              );
            })}
          </div>
        </div>
        <div className="poster">
          <img className="scene" src={photo} alt="" fetchPriority="high" />
          <div className="shade" />
          <div className="hero">{children}</div>
        </div>
        <a className="explore" href="#wave">
          <ArrowDown size={18} /> К записям
        </a>
        <a className="skip" href="#wave">
          Пропустить <ArrowDown size={16} />
        </a>
        <div className="journey-caption">
          <a href="#wave">
            <span data-title="Записи Поля">Записи Поля</span>{" "}
            <ArrowDown strokeWidth={1.3} />
          </a>
        </div>
      </div>
    </header>
  );
}
