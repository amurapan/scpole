import type { LanguagePreference } from "./i18n";
import { create } from "zustand";
import { persist } from "zustand/middleware";
export interface Settings {
  language: LanguagePreference;
  serverUrl: string;
  token: string;
  volume: number;
  shuffle: boolean;
  repeat: "off" | "all" | "one";
  eq: number[];
  eqEnabled: boolean;
  normalize: boolean;
  crossfade: number;
  sleepEnd: boolean;
  eqProfiles: Record<
    string,
    { eq: number[]; eqEnabled: boolean; normalize: boolean }
  >;
  rate: number;
  pitch: number;
  preamp: number;
  autoPreamp: boolean;
  reverb: number;
  room: number;
  spatial: number;
  bass: number;
  themePreset: string;
  accent: string;
  wallpaper: string;
  wallpaperBlur: number;
  wallpaperDim: number;
  customCss: string;
  voiceReplies: boolean;
  voiceName: string;
  playerOrder: string[];
  theme: "dark" | "light";
  colorTheme: "system" | "lavender" | "mint" | "peach";
  lastSync: number;
  autoSync: boolean;
  syncError: string;
  onboarded: boolean;
  set: (v: Partial<Omit<Settings, "set">>) => void;
}
export const useSettings = create<Settings>()(
  persist(
    (set) => ({
      language: "system",
      serverUrl: "",
      token: "",
      volume: 0.8,
      shuffle: false,
      repeat: "off",
      eq: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
      eqEnabled: false,
      normalize: false,
      crossfade: 0,
      sleepEnd: false,
      eqProfiles: {},
      rate: 1,
      pitch: 0,
      preamp: 0,
      autoPreamp: true,
      reverb: 0,
      room: 1.5,
      spatial: 0,
      bass: 0,
      themePreset: "field",
      accent: "",
      wallpaper: "",
      wallpaperBlur: 12,
      wallpaperDim: 0.65,
      customCss: "",
      voiceReplies: false,
      voiceName: "",
      playerOrder: ["shuffle", "previous", "play", "next", "repeat"],
      theme: "dark",
      colorTheme: "system",
      lastSync: 0,
      autoSync: true,
      syncError: "",
      onboarded: false,
      set,
    }),
    { name: "pole-settings", version: 1 },
  ),
);
export const EQ_FREQUENCIES = [
  32, 64, 125, 250, 500, 1000, 2000, 4000, 8000, 16000,
];
export const EQ_PRESETS: Record<string, number[]> = {
  Ровно: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  "Больше баса": [6, 5, 4, 2, 0, 0, 0, 0, 0, 0],
  Вокал: [-2, -2, -1, 0, 2, 4, 3, 1, 0, -1],
  Электроника: [4, 3, 1, -1, -2, 0, 2, 3, 4, 4],
  Мягко: [0, 0, 1, 2, 2, 1, -1, -3, -4, -5],
};

Object.assign(EQ_PRESETS, {
  Сабвуфер: [9, 7, 4, 0, -2, -2, 0, 1, 1, 0],
  Верха: [-2, -2, -1, 0, 0, 1, 3, 5, 6, 6],
  Рок: [4, 3, 1, -1, -2, 1, 3, 4, 4, 3],
  Классика: [3, 2, 1, 0, -1, -1, 0, 2, 3, 3],
  "V-образный": [5, 3, 1, -1, -3, -3, -1, 1, 3, 5],
  Ночной: [-4, -3, -1, 1, 2, 2, 1, -1, -3, -4],
});
