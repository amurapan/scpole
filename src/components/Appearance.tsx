import { PlayerLayout } from "./PlayerLayout";
import { useEffect, useRef, useState } from "react";
import { themes, type AppearanceSnapshot } from "../core/appearance";
import { useSettings } from "../core/settings";
import { task } from "../core/ui";
import { tr } from "../core/i18n";
export function Appearance() {
  const s = useSettings(),
    [preview, setPreview] = useState(false),
    [seconds, setSeconds] = useState(20),
    snapshot = useRef<AppearanceSnapshot | null>(null),
    timer = useRef<ReturnType<typeof setInterval> | undefined>(undefined);
  const [css, setCss] = useState(s.customCss);
  const revert = () => {
    clearInterval(timer.current);
    if (snapshot.current) {
      useSettings.getState().set(snapshot.current);
      snapshot.current = null;
    }
    setPreview(false);
  };
  useEffect(
    () => () => {
      clearInterval(timer.current);
      if (snapshot.current) useSettings.getState().set(snapshot.current);
    },
    [],
  );
  function select(id: string) {
    const t = themes.find((t) => t.id === id)!;
    if (!snapshot.current)
      snapshot.current = {
        themePreset: s.themePreset,
        theme: s.theme,
        accent: s.accent,
      };
    clearInterval(timer.current);
    s.set({ themePreset: id, theme: t.theme, accent: "" });
    setPreview(true);
    setSeconds(20);
    const end = Date.now() + 20000;
    timer.current = setInterval(() => {
      const left = Math.ceil((end - Date.now()) / 1000);
      setSeconds(Math.max(0, left));
      if (left <= 0) revert();
    }, 250);
  }
  async function wallpaper(file: File) {
    if (
      !/^image\/(png|jpeg|webp)$/.test(file.type) ||
      file.size > 8 * 1024 * 1024
    )
      throw Error(tr("Выбери PNG, JPEG или WebP до 8 МБ"));
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = bitmap.width * scale;
    canvas.height = bitmap.height * scale;
    canvas
      .getContext("2d")!
      .drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    s.set({ wallpaper: canvas.toDataURL("image/jpeg", 0.75) });
  }
  return (
    <section className="studio-panel">
      <h2>{tr("Каталог тем")}</h2>
      <div className="theme-catalog">
        {themes.map((t) => (
          <button
            key={t.id}
            aria-pressed={s.themePreset === t.id}
            onClick={() => select(t.id)}
            style={{ background: t.background, color: t.accent }}
          >
            <span style={{ background: t.panel }}>
              <i style={{ background: t.accent }} />
            </span>
            <strong>{tr(t.name)}</strong>
          </button>
        ))}
      </div>
      {preview && (
        <div className="theme-preview" role="status">
          <span>
            {tr("Предпросмотр")}: {seconds} s
          </span>
          <button onClick={revert}>{tr("Вернуть")}</button>
          <button
            className="primary-button"
            onClick={() => {
              clearInterval(timer.current);
              snapshot.current = null;
              setPreview(false);
            }}
          >
            {tr("Оставить")}
          </button>
        </div>
      )}
      <label className="field">
        {tr("Цвет акцента")}
        <input
          type="color"
          value={
            s.accent ||
            themes.find((t) => t.id === s.themePreset)?.accent ||
            "#ff7048"
          }
          onChange={(e) => s.set({ accent: e.target.value })}
        />
      </label>
      <label className="field">
        {tr("Фоновое изображение")}
        <input
          type="file"
          accept="image/png,image/jpeg,image/webp"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) task(() => wallpaper(file));
            e.target.value = "";
          }}
        />
      </label>
      {s.wallpaper && (
        <>
          <label>
            {tr("Размытие")}: {s.wallpaperBlur} px
            <input
              aria-label={tr("Размытие")}
              type="range"
              min={0}
              max={40}
              value={s.wallpaperBlur}
              onChange={(e) => s.set({ wallpaperBlur: Number(e.target.value) })}
            />
          </label>
          <label>
            {tr("Затемнение")}: {Math.round(s.wallpaperDim * 100)}%
            <input
              aria-label={tr("Затемнение")}
              type="range"
              min={0}
              max={0.95}
              step={0.05}
              value={s.wallpaperDim}
              onChange={(e) => s.set({ wallpaperDim: Number(e.target.value) })}
            />
          </label>
          <button onClick={() => s.set({ wallpaper: "" })}>
            {tr("Убрать обои")}
          </button>
        </>
      )}
      <PlayerLayout />
      <details>
        <summary>{tr("Свой CSS")}</summary>
        <p className="subtle">
          {tr(
            "Стили применяются локально. Внешние импорты и адреса изображений отключены.",
          )}
        </p>
        <label className="field">
          CSS
          <textarea
            value={css}
            rows={7}
            maxLength={20000}
            onChange={(e) => setCss(e.target.value)}
          />
        </label>
        <div className="button-row">
          <button
            className="primary-button"
            onClick={() => s.set({ customCss: css })}
          >
            {tr("Применить")}
          </button>
          <button
            onClick={() => {
              s.set({ customCss: "" });
              setCss("");
            }}
          >
            {tr("Сбросить CSS")}
          </button>
        </div>
      </details>
    </section>
  );
}
