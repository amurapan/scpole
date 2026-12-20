import { useEffect } from "react";
import { useSettings, type Settings } from "./settings";
export const themes = [
  {
    id: "field",
    name: "Поле",
    background: "#111212",
    panel: "#1c1e1d",
    accent: "#ff7048",
    theme: "dark",
  },
  {
    id: "forest",
    name: "Лес",
    background: "#101710",
    panel: "#1b271a",
    accent: "#c8f79d",
    theme: "dark",
  },
  {
    id: "midnight",
    name: "Полночь",
    background: "#0e1424",
    panel: "#19233a",
    accent: "#a9c7ff",
    theme: "dark",
  },
  {
    id: "ember",
    name: "Закат",
    background: "#211614",
    panel: "#33231f",
    accent: "#ffb492",
    theme: "dark",
  },
  {
    id: "paper",
    name: "Бумага",
    background: "#f8f5ed",
    panel: "#ede8dd",
    accent: "#b93510",
    theme: "light",
  },
  {
    id: "rose",
    name: "Розовый сад",
    background: "#fff0f4",
    panel: "#f4dce6",
    accent: "#9d3c69",
    theme: "light",
  },
] as const;
export function safeCustomCss(css: string) {
  return css
    .replace(/@import[^;]*(;|$)/gi, "")
    .replace(/url\s*\([^)]*\)/gi, "none")
    .replace(/<\/?style[^>]*>/gi, "");
}
export function useAppearance() {
  const preset = useSettings((s) => s.themePreset),
    accent = useSettings((s) => s.accent),
    wallpaper = useSettings((s) => s.wallpaper),
    blur = useSettings((s) => s.wallpaperBlur),
    dim = useSettings((s) => s.wallpaperDim),
    css = useSettings((s) => s.customCss),
    theme = useSettings((s) => s.theme),
    palette = useSettings((s) => s.colorTheme);
  useEffect(() => {
    const style = document.createElement("style");
    style.id = "pole-custom-theme";
    const selected = themes.find((t) => t.id === preset);
    const declarations: string[] = [];
    if (selected && selected.id !== "field") {
      declarations.push(
        `--md-surface:${selected.background}`,
        `--md-surface-container:${selected.panel}`,
        `--md-primary:${selected.accent}`,
      );
      if (selected.theme === "light")
        declarations.push(
          "--md-on-primary:#ffffff",
          "--md-on-surface:#20251d",
          "--md-on-surface-variant:#50594b",
        );
      else
        declarations.push(
          "--md-on-primary:#17200e",
          "--md-on-surface:#e8eee2",
          "--md-on-surface-variant:#adb9a3",
        );
    }
    if (/^#[a-f\d]{6}$/i.test(accent))
      declarations.push(`--md-primary:${accent}`);
    style.textContent = `:root:root {${declarations.join(";")}}\n${safeCustomCss(css)}`;
    document.head.append(style);
    let wall: HTMLDivElement | undefined;
    if (/^data:image\/(jpeg|png|webp);base64,/.test(wallpaper)) {
      wall = document.createElement("div");
      wall.className = "pole-wallpaper";
      wall.style.backgroundImage = `url("${wallpaper}")`;
      wall.style.filter = `blur(${Math.max(0, Math.min(40, blur))}px)`;
      wall.style.opacity = String(1 - Math.max(0, Math.min(0.95, dim)));
      document.body.prepend(wall);
      document.documentElement.dataset.wallpaper = "true";
    }
    return () => {
      style.remove();
      wall?.remove();
      delete document.documentElement.dataset.wallpaper;
    };
  }, [preset, accent, wallpaper, blur, dim, css, theme, palette]);
}
export type AppearanceSnapshot = Pick<
  Settings,
  "themePreset" | "theme" | "accent"
>;
