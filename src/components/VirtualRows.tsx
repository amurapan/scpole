import { memo, useLayoutEffect, useRef, useState, type ReactNode } from "react";

const RowContents = memo(function RowContents({
  index,
  render,
}: {
  index: number;
  render: (index: number) => ReactNode;
}) {
  return render(index);
});

/** One scroll surface for the page; only long lists are windowed. */
export function VirtualRows({
  count,
  height = 72,
  render,
  className = "",
}: {
  count: number;
  height?: number;
  render: (index: number) => ReactNode;
  className?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [range, setRange] = useState({ start: 0, end: 24 });
  const [focused, setFocused] = useState<number | null>(null);
  useLayoutEffect(() => {
    if (count < 60) return;
    const node = ref.current!;
    let parent = node.parentElement;
    while (parent && !/(auto|scroll)/.test(getComputedStyle(parent).overflowY))
      parent = parent.parentElement;
    const scroller = parent || window;
    let frame = 0;
    const update = () => {
      frame = 0;
      const top = node.getBoundingClientRect().top;
      const viewportTop = parent?.getBoundingClientRect().top || 0;
      const viewportHeight = parent?.clientHeight || window.innerHeight;
      const start = Math.max(
        0,
        Math.min(count - 1, Math.floor((viewportTop - top) / height) - 6),
      );
      const end = Math.min(
        count,
        Math.max(
          start + 1,
          Math.ceil((viewportTop + viewportHeight - top) / height) + 6,
        ),
      );
      setRange((old) =>
        old.start === start && old.end === end ? old : { start, end },
      );
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    const observer = new ResizeObserver(schedule);
    observer.observe(node);
    scroller.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    update();
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      scroller.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
    };
  }, [count, height]);
  if (count < 60)
    return (
      <div className={className}>
        {Array.from({ length: count }, (_, i) => render(i))}
      </div>
    );
  const indices = new Set(
    Array.from(
      { length: Math.max(0, range.end - range.start) },
      (_, i) => i + range.start,
    ),
  );
  if (focused !== null && focused < count) indices.add(focused);
  return (
    <div
      className={`virtual-rows ${className}`}
      ref={ref}
      style={{ height: count * height, position: "relative" }}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setFocused(null);
      }}
    >
      {[...indices]
        .sort((a, b) => a - b)
        .map((i) => (
          <div
            key={i}
            data-row-index={i}
            style={{
              position: "absolute",
              insetInline: 0,
              top: i * height,
              height,
            }}
            onFocus={() => setFocused(i)}
            onKeyDown={(e) => {
              if (e.key !== "Tab") return;
              const buttons = [
                ...e.currentTarget.querySelectorAll<HTMLElement>(
                  "button:not(:disabled),select,a[href]",
                ),
              ];
              if (e.target !== (e.shiftKey ? buttons[0] : buttons.at(-1)))
                return;
              const next = i + (e.shiftKey ? -1 : 1);
              if (next < 0 || next >= count) return;
              if (!indices.has(next)) {
                e.preventDefault();
                setFocused(next);
                requestAnimationFrame(() => {
                  const row = ref.current?.querySelector<HTMLElement>(
                    `[data-row-index="${next}"]`,
                  );
                  row?.scrollIntoView({ block: "nearest" });
                  const nodes = row?.querySelectorAll<HTMLElement>(
                    "button:not(:disabled),select,a[href]",
                  );
                  (e.shiftKey
                    ? nodes?.[nodes.length - 1]
                    : nodes?.[0]
                  )?.focus();
                });
              }
            }}
          >
            <RowContents index={i} render={render} />
          </div>
        ))}
    </div>
  );
}
