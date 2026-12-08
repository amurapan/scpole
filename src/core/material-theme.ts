import { useEffect } from "react";
import { Capacitor, SystemBars, SystemBarsStyle } from "@capacitor/core";
import { useSettings } from "./settings";
import { systemPalette } from "./catalog";
export function useMaterialTheme() {
  const theme = useSettings((s) => s.theme),
    seed = useSettings((s) => s.colorTheme);
  useEffect(() => {
    let cancelled = false;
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
    if (seed === "system" && Capacitor.getPlatform() === "android")
      systemPalette(theme === "dark")
        .then(({ colors }) => {
          if (!cancelled)
            for (const [key, value] of Object.entries(colors))
              if (/^#[a-fA-F0-9]{6}$/.test(value))
                document.documentElement.style.setProperty(
                  `--md-${key}`,
                  value,
                );
        })
        .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [theme, seed]);
}
