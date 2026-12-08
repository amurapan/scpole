import { useEffect } from "react";
import { Capacitor, SystemBars, SystemBarsStyle } from "@capacitor/core";
import { useSettings } from "./settings";
import { systemPalette, setSystemSurface } from "./catalog";
export function useMaterialTheme() {
  const theme = useSettings((s) => s.theme),
    seed = useSettings((s) => s.colorTheme);
  useEffect(() => {
    let cancelled = false;
    document.documentElement.dataset.theme = theme;
    if (Capacitor.isNativePlatform())
      void SystemBars.setStyle({
        style: theme === "dark" ? SystemBarsStyle.Dark : SystemBarsStyle.Light,
      }).catch(() => {});
    document.documentElement.dataset.palette = seed || "system";
    for (const name of [
      "primary",
      "on-primary",
      "primary-container",
      "on-primary-container",
      "secondary",
      "secondary-container",
      "tertiary",
      "tertiary-container",
      "surface",
      "surface-container",
      "on-surface",
      "on-surface-variant",
      "outline",
      "outline-variant",
    ])
      document.documentElement.style.removeProperty(`--md-${name}`);
    const syncSurface = () => {
      const color = getComputedStyle(document.documentElement)
        .getPropertyValue("--md-surface")
        .trim();
      if (!/^#[a-fA-F0-9]{6}$/.test(color)) return;
      document
        .querySelector('meta[name="theme-color"]')
        ?.setAttribute("content", color);
      if (Capacitor.getPlatform() === "android")
        void setSystemSurface(color).catch(() => {});
    };
    syncSurface();
    if (seed === "system" && Capacitor.getPlatform() === "android")
      systemPalette(theme === "dark")
        .then(({ colors }) => {
          if (!cancelled) {
            for (const [key, value] of Object.entries(colors))
              if (/^#[a-fA-F0-9]{6}$/.test(value))
                document.documentElement.style.setProperty(
                  `--md-${key}`,
                  value,
                );
            syncSurface();
          }
        })
        .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [theme, seed]);
}
