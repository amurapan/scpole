import { tr, getLocale } from "./i18n";
import { z } from "zod";
export const sourceSchema = z.enum([
  "local",
  "youtube",
  "soundcloud",
  "spotify",
]);
export const trackSchema = z.object({
  id: z
    .string()
    .min(1)
    .max(160)
    .regex(/^[a-zA-Z0-9_-]+$/),
  title: z.string().min(1).max(500),
  artist: z.string().max(500),
  album: z.string().max(500).default(""),
  duration: z.number().finite().nonnegative().default(0),
  source: sourceSchema,
  sourceUrl: z.string().max(2048).optional(),
  originalUrl: z.string().max(2048).optional(),
  artwork: z.string().max(350000).optional(),
  genre: z.string().max(200).default(""),
  liked: z.boolean().default(false),
  listenLater: z.boolean().optional(),
  superliked: z.boolean().optional(),
  language: z.string().max(20).optional(),
  lyrics: z
    .object({
      text: z.string().max(100000),
      offset: z.number().finite().min(-120).max(120).default(0),
      source: z.string().max(100).default("user"),
    })
    .optional(),
  videoUrl: z.string().url().max(2048).optional(),
  effects: z
    .object({
      rate: z.number().min(0.5).max(2),
      pitch: z.number().min(-12).max(12),
      reverb: z.number().min(0).max(1),
      room: z.number().min(0.1).max(5),
      spatial: z.number().min(0).max(1),
      bass: z.number().min(0).max(12),
    })
    .optional(),
  tags: z.array(z.string().max(80)).max(40).optional(),
  note: z.string().max(5000).optional(),
  bookmarks: z
    .array(
      z.object({
        id: z.string().max(80),
        position: z.number().finite().nonnegative(),
        text: z.string().max(500),
      }),
    )
    .max(200)
    .optional(),
  addedAt: z.number().finite(),
  updatedAt: z.number().finite(),
  deleted: z.boolean().default(false),
});
export const playlistSchema = z.object({
  id: z.string().min(1).max(160),
  name: z.string().min(1).max(100),
  description: z.string().max(1000).default(""),
  folder: z.string().max(80).optional(),
  artwork: z.string().max(350000).optional(),
  trackIds: z.array(z.string().max(160)).max(50000),
  external: z
    .object({
      url: z.string().max(2048),
      source: z.enum(["youtube", "soundcloud", "spotify"]),
      refreshedAt: z.number(),
      autoRefresh: z.boolean().default(false),
    })
    .optional(),
  updatedAt: z.number().finite(),
  createdAt: z.number().finite(),
  deleted: z.boolean().default(false),
});
export const snapshotSchema = z.object({
  version: z.literal(1),
  tracks: z.array(trackSchema).max(50000),
  playlists: z.array(playlistSchema).max(10000),
});
export type Track = z.infer<typeof trackSchema>;
export type Playlist = z.infer<typeof playlistSchema>;
export type Snapshot = z.infer<typeof snapshotSchema>;
export type Source = Track["source"];
export interface Media {
  id: string;
  blob: Blob;
  nativeUri?: string;
  uploaded?: boolean;
}
export interface HistoryItem {
  id?: number;
  trackId: string;
  playedAt: number;
  track?: Track;
}
export const sourceNames: Record<Source, string> = {
  get local() {
    return tr("Моя музыка");
  },
  get spotify() {
    return tr("Spotify \u00B7 нет найденной записи");
  },
  youtube: "YouTube",
  soundcloud: "SoundCloud",
};
export function formatTime(seconds: number) {
  if (!Number.isFinite(seconds) || seconds < 0) return "0:00";
  const s = Math.floor(seconds);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}
export function formatCount(n: number) {
  const category = new Intl.PluralRules(getLocale()).select(n);
  const word =
    category === "one"
      ? tr("трек")
      : category === "few"
        ? tr("трека")
        : tr("треков");
  return `${new Intl.NumberFormat(getLocale()).format(n)} ${word}`;
}
export function mergeRecords<
  T extends {
    id: string;
    updatedAt: number;
  },
>(a: T[], b: T[]): T[] {
  const map = new Map(a.map((x) => [x.id, x]));
  for (const x of b) {
    const old = map.get(x.id);
    if (
      !old ||
      x.updatedAt > old.updatedAt ||
      (x.updatedAt === old.updatedAt && JSON.stringify(x) > JSON.stringify(old))
    )
      map.set(x.id, x);
  }
  return [...map.values()];
}
export function mergeSnapshots(a: Snapshot, b: Snapshot): Snapshot {
  return {
    version: 1,
    tracks: mergeRecords(a.tracks, b.tracks),
    playlists: mergeRecords(a.playlists, b.playlists),
  };
}
export function safeArtwork(value?: string) {
  if (!value) return undefined;
  return /^(https:\/\/|data:image\/(png|jpeg|webp|gif);base64,)/i.test(value)
    ? value
    : undefined;
}
export function normalizeProviderUrl(input: string): {
  source: Source;
  url: string;
} | null {
  try {
    const u = new URL(input.trim());
    if (u.protocol !== "https:") return null;
    const host = u.hostname.toLowerCase();
    if (
      [
        "youtube.com",
        "www.youtube.com",
        "m.youtube.com",
        "music.youtube.com",
        "youtu.be",
      ].includes(host)
    ) {
      const id =
        host === "youtu.be"
          ? u.pathname.slice(1)
          : u.searchParams.get("v") ||
            u.pathname.match(/^\/(?:shorts|live)\/([\w-]+)/)?.[1];
      if (!id || !/^[\w-]{11}$/.test(id)) return null;
      return {
        source: "youtube",
        url: `https://www.youtube.com/watch?v=${id}`,
      };
    }
    if (
      ["soundcloud.com", "www.soundcloud.com"].includes(host) &&
      /^\/[^/]+\/[^/]+\/?$/.test(u.pathname) &&
      !u.pathname.includes("/sets/")
    )
      return {
        source: "soundcloud",
        url: `https://soundcloud.com${u.pathname}`,
      };
    return null;
  } catch {
    return null;
  }
}
export function shuffled<T>(list: T[], random = Math.random) {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}
