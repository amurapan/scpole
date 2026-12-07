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
