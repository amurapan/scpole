// Geometry is measured in layout coordinates. CSS transforms never feed back
// into these measurements, even while a filter changes the number of covers.
export const clamp = (v: number) => Math.min(1, Math.max(0, v));
export function ease(v: number, a: number, b: number) {
  const t = clamp((v - a) / (b - a));
  return t * t * (3 - 2 * t);
}

export function handoff(stage: HTMLElement, section: HTMLElement) {
  const vista = stage.querySelector<HTMLElement>(".vista")!;
  const caption = stage.querySelector<HTMLElement>(".journey-caption a")!;
  const words = caption.querySelector("span")!;
  const wrap = section.querySelector<HTMLElement>(".wrap")!;
  const title = wrap.querySelector<HTMLElement>("h2")!;
  const records = wrap.querySelector<HTMLElement>(".albums")!;
  let covers: { node: HTMLElement; x: number; y: number }[] = [];
  let size = 0,
    dx = 0,
    dy = 0,
    tx = 0,
    ty = 0,
    ratio = 1,
    height = 0,
    width = 0;
  let previous = -1,
    origin = 0,
    textHeight = 0;
  function measure() {
    previous = -1;
    width = stage.clientWidth;
    height = stage.clientHeight;
    covers = Array.from(records.children, (item) => {
      const node = item as HTMLElement;
      return {
        node,
        x: wrap.offsetLeft + node.offsetLeft,
        y: wrap.offsetTop + node.offsetTop,
      };
    });
    size = covers[0]?.node.offsetWidth ?? Math.min(width, height) * 0.2;
    dx = (covers[0]?.x ?? wrap.offsetLeft) + size / 2 - width / 2;
    dy =
      (covers[0]?.y ?? wrap.offsetTop + title.offsetHeight) +
      size / 2 -
      height / 2;
    origin = caption.offsetLeft;
    textHeight = words.offsetHeight;
    tx = wrap.offsetLeft + title.offsetLeft - origin;
    ty = wrap.offsetTop + title.offsetTop + title.offsetHeight / 2 - height / 2;
    ratio = title.offsetWidth / Math.max(1, words.offsetWidth);
  }
  // Fold the moving landscape down to a square, then deal the remaining
  // sleeves out from behind it. At either end the page has its natural layout.
  function draw(t: number, remaining: number) {
    if (previous === t) return;
    previous = t;
    if (t === 0 || t === 1) {
      vista.style.transform = "";
      vista.style.clipPath = "";
      vista.style.visibility = t === 1 ? "hidden" : "";
      caption.style.transform = "";
      stage.style.setProperty("--exit", String(t));
      stage.style.setProperty("--field", String(1 - t));
      stage.toggleAttribute("data-folding", false);
      stage.toggleAttribute("data-ended", t === 1);
      words.style.removeProperty("--mask");
      stage.style.setProperty("--arrow", String(1 - t));
      section.removeAttribute("data-arranging");
      wrap.style.transform = "";
      return;
    }
    stage.toggleAttribute("data-folding", true);
    stage.toggleAttribute("data-ended", false);
    const close = ease(t, 0.06, 0.81);
    const w = width + (size - width) * close,
      h = height + (size - height) * close;
    const scale = Math.max(w / width, h / height);
    const insetX = (width - w / scale) / 2,
      insetY = (height - h / scale) / 2;
    const arc = Math.sin(close * Math.PI);
    const x = dx * ease(t, 0.1, 0.81),
      y = dy * close + 0.065 * height * arc;
    vista.style.visibility = "";
    vista.style.transform = `translate3d(${x}px,${y}px,0) rotate(${-4 * arc}deg) scale(${scale})`;
    vista.style.clipPath = `inset(${insetY}px ${insetX}px round ${(22 * arc + 6 * close) / scale}px)`;
    const move = ease(t, 0.025, 0.74);
    // White letters inside the travelling frame, dark ink on the page.
    const fontScale = 1 + (ratio - 1) * move;
    const angle = (-4 * arc * Math.PI) / 180;
    const c = Math.cos(angle),
      s = Math.sin(angle);
    const corner = (i: number, j: number) => {
      const u =
        width / 2 + x + (i * w * c - j * h * s) / 2 - origin - tx * move;
      const v = y + (i * w * s + j * h * c) / 2 - ty * move;
      return `${u / fontScale}px ${v / fontScale + textHeight / 2}px`;
    };
    words.style.setProperty(
      "--mask",
      `polygon(${corner(-1, -1)},${corner(1, -1)},${corner(1, 1)},${corner(-1, 1)})`,
    );

    caption.style.transform = `translate3d(${tx * move}px,${ty * move}px,0) scale(${fontScale})`;
    stage.style.setProperty("--exit", String(Number(t >= 0.8)));
    stage.style.setProperty("--arrow", String(1 - ease(t, 0.02, 0.31)));

    stage.style.setProperty("--field", String(1 - ease(t, 0.66, 0.81)));
    section.dataset.arranging = t > 0.64 ? "ready" : "opening";
    wrap.style.transform = `translate3d(0,${-remaining}px,0)`;
    wrap.style.setProperty("--heading", String(Number(t >= 0.8)));
    wrap.style.setProperty("--details", String(ease(t, 0.69, 0.97)));
    wrap.style.setProperty("--sleeve", String(ease(t, 0.49, 0.63)));
    covers.forEach(({ node, x, y }, i) => {
      if (!i) return;
      const delay = i * 0.032;
      const open = ease(t, 0.36 + delay, 0.82 + delay);
      const f = 1 - open;
      node.style.setProperty(
        "--show",
        String(ease(t, 0.34 + delay, 0.51 + delay)),
      );
      node.style.setProperty(
        "--deal",
        `translate3d(${(covers[0].x - x) * f}px,${(covers[0].y - y) * f - size * 0.17 * Math.sin(open * Math.PI)}px,0) perspective(900px) rotateY(${-49 * f}deg) rotateZ(${(i * 3 - 13) * f}deg) scale(${1 - 0.12 * f})`,
      );
    });
  }
  return { measure, draw };
}
