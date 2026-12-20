import type { Track, HistoryItem } from "./model";
import { personalMix } from "./recommendations";
import { allowed } from "./radio";
import { create } from "zustand";
import { persist } from "zustand/middleware";
export const useWave = create<{
  languages: string[];
  fresh: boolean;
  hideLiked: boolean;
  skips: Record<string, number>;
  set: (
    v: Partial<{
      languages: string[];
      fresh: boolean;
      hideLiked: boolean;
      skips: Record<string, number>;
    }>,
  ) => void;
}>()(
  persist(
    (set) => ({
      languages: [],
      fresh: false,
      hideLiked: false,
      skips: {},
      set,
    }),
    { name: "pole-wave" },
  ),
);
export function waveTracks(tracks: Track[], history: HistoryItem[]) {
  const p = useWave.getState();
  const heard = new Set(history.map((h) => h.trackId));
  return personalMix(
    tracks.filter(
      (t) =>
        allowed(t) &&
        t.source !== "spotify" &&
        (!p.hideLiked || !t.liked) &&
        (!p.fresh || !heard.has(t.id)) &&
        (!p.languages.length ||
          (!!t.language && p.languages.includes(t.language))),
    ),
    history,
    Date.now(),
    100,
  ).sort(
    (a, b) =>
      Number(!!b.superliked) * 3 -
      (p.skips[b.id] || 0) -
      (Number(!!a.superliked) * 3 - (p.skips[a.id] || 0)),
  );
}
export function rememberSkip(id: string) {
  const s = useWave.getState();
  const entries = Object.entries({
    ...s.skips,
    [id]: Math.min(20, (s.skips[id] || 0) + 1),
  }).slice(-1000);
  s.set({ skips: Object.fromEntries(entries) });
}
const moods: Record<string, string> = {
  ночь: "night atmospheric electronic",
  дождь: "rain ambient piano",
  дорога: "driving indie synthwave",
  грусть: "sad melancholic acoustic",
  фонк: "phonk",
  бег: "running energetic drum bass",
  утро: "morning jazz chill",
  зима: "winter ambient",
  космос: "space ambient electronic",
  танцы: "dance house disco",
  спокойно: "calm chill lo-fi",
  работа: "focus instrumental",
  сон: "sleep soft ambient",
};
export function vibeQuery(input: string) {
  const clean = input.trim().slice(0, 200);
  const words = clean.toLocaleLowerCase().split(/[\s,·]+/);
  return [...new Set(words.map((w) => moods[w] || w))].join(" ").slice(0, 200);
}
export function soundProfile(tracks: Track[], history: HistoryItem[]) {
  const scores = new Map<string, number>(),
    byId = new Map(tracks.map((t) => [t.id, t]));
  const add = (t: Track | undefined, weight: number) => {
    if (t?.genre) scores.set(t.genre, (scores.get(t.genre) || 0) + weight);
  };
  tracks
    .filter((t) => t.liked || t.superliked)
    .forEach((t) => add(t, t.superliked ? 6 : 3));
  history.forEach((h) => add(byId.get(h.trackId) || h.track, 1));
  const entries = [...scores].sort((a, b) => b[1] - a[1]).slice(0, 8),
    total = entries.reduce((s, x) => s + x[1], 0);
  return entries.map(([genre, value]) => ({
    genre,
    percent: Math.round((value / total) * 100),
  }));
}
