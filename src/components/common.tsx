import { sampleFor } from "../core/sampler";
import { tr } from "../core/i18n";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { X, Music2, LoaderCircle, MoreHorizontal } from "lucide-react";
import { useBackHandler } from "../core/back-navigation";
import { safeArtwork, type Track } from "../core/model";
export function Cover({
  track,
  className = "",
  size = 48,
}: {
  track?: Pick<Track, "title" | "artist" | "artwork"> & { id?: string };
  className?: string;
  size?: number;
}) {
  let src = safeArtwork(track?.artwork);
  if (src) {
    const url = new URL(src);
    if (url.hostname.endsWith(".ytimg.com") && size <= 180)
      url.pathname = url.pathname.replace(
        /\/(maxresdefault|hqdefault|sddefault)\.jpg$/,
        "/mqdefault.jpg",
      );
    if (url.hostname.endsWith(".sndcdn.com"))
      url.pathname = url.pathname.replace(
        /-(large|t500x500|t200x200)\.(jpg|png)$/,
        `-${size <= 180 ? "t200x200" : "t500x500"}.$2`,
      );
    src = url.href;
  }
  src = sampleFor(track?.id)?.cover || src;
  let hash = 0;
  for (const c of track ? track.artist + track.title : tr("поле"))
    hash = (hash * 31 + c.charCodeAt(0)) | 0;
  const hue = Math.abs(hash) % 360;
  return (
    <div
      className={`cover ${className}`}
      style={{
        width: size,
        height: size,
        background: `linear-gradient(145deg,hsl(${hue} 25% 36%),hsl(${(hue + 50) % 360} 28% 12%))`,
      }}
    >
      {src ? (
        <img
          key={src}
          src={src}
          alt=""
          loading={size > 300 ? "eager" : "lazy"}
          decoding="async"
          width={size}
          height={size}
          referrerPolicy="no-referrer"
          onError={(e) => {
            e.currentTarget.style.display = "none";
          }}
        />
      ) : (
        <svg
          className="field-print"
          viewBox="0 0 100 100"
          width="100%"
          height="100%"
          aria-hidden="true"
        >
          <circle
            cx={28 + (hue % 45)}
            cy={27 + (hue % 18)}
            r="20"
            fill={`hsl(${(hue + 132) % 360} 95% 74%)`}
          />
          {Array.from({ length: 15 }, (_, i) => (
            <path
              key={i}
              d={`M-10 ${46 + i * 4}Q${hue % 40} ${i * 5 + 10 + (hue % 50)},50 ${54 + i * 4}T115 ${44 + i * 4}`}
              fill="none"
              stroke="white"
              strokeOpacity=".75"
              strokeWidth="1.1"
            />
          ))}
        </svg>
      )}
    </div>
  );
}
export function Modal({
  title,
  children,
  onClose,
  wide = false,
}: {
  title: string;
  children: ReactNode;
  onClose: () => void;
  wide?: boolean;
}) {
  useBackHandler(onClose);
  const ref = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const previous = document.activeElement as HTMLElement;
    const bodyOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const frame = requestAnimationFrame(() =>
      ref.current
        ?.querySelector<HTMLElement>(
          'input,button,select,textarea,[tabindex="0"]',
        )
        ?.focus(),
    );
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        close.current();
      }
      if (e.key === "Tab") {
        const list = [
          ...(ref.current?.querySelectorAll<HTMLElement>(
            'button:not(:disabled),input:not(:disabled),textarea,select,a[href],[tabindex="0"]',
          ) || []),
        ].filter((el) => el.offsetParent !== null);
        const first = list[0],
          last = list.at(-1);
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last?.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first?.focus();
        }
      }
    };
    document.addEventListener("keydown", key);
    return () => {
      cancelAnimationFrame(frame);
      document.body.style.overflow = bodyOverflow;
      document.removeEventListener("keydown", key);
      previous?.focus();
    };
  }, []);
  return (
    <div
      className="modal-backdrop"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className={`modal ${wide ? "wide" : ""}`}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        ref={ref}
      >
        <div className="modal-heading">
          <h2>{title}</h2>
          <button
            className="icon-button"
            aria-label={tr("Закрыть")}
            onClick={onClose}
          >
            <X />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}
export function LibraryMenu({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDetailsElement>(null);
  const [open, setOpen] = useState(false);
  const close = () => {
    if (ref.current) ref.current.open = false;
  };
  useBackHandler(close, open);
  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => {
      if (!ref.current?.contains(event.target as Node)) close();
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        close();
        ref.current?.querySelector("summary")?.focus();
      }
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);
  return (
    <details
      className="library-more"
      ref={ref}
      onToggle={(e) => setOpen(e.currentTarget.open)}
      onClick={(e) => {
        if ((e.target as HTMLElement).closest(".action-list button")) close();
      }}
    >
      <summary aria-label={tr("Ещё")}>
        <MoreHorizontal size={22} />
        <span>{tr("Ещё")}</span>
      </summary>
      {children}
    </details>
  );
}
export function Empty({
  icon = <Music2 />,
  title,
  children,
  action,
}: {
  icon?: ReactNode;
  title: string;
  children: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="empty-state">
      <div className="empty-icon">{icon}</div>
      <h3>{title}</h3>
      <p>{children}</p>
      {action}
    </div>
  );
}
export function Spinner({ label = tr("Загрузка\u2026") }: { label?: string }) {
  return (
    <span className="loading">
      <LoaderCircle className="spin" size={18} />
      {label}
    </span>
  );
}
