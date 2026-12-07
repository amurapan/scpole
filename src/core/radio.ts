import { searchRemote } from "./api";
import { db } from "./db";
import { recordingKey, recordingVersion } from "./collection";
import type { Track } from "./model";
import { create } from "zustand";
import { persist } from "zustand/middleware";
export const useTaste = create<{
  blockedArtists: string[];
  avoidLive: boolean;
  adventure: number;
  autoplay: boolean;
  set: (
    v: Partial<{
      blockedArtists: string[];
      avoidLive: boolean;
      adventure: number;
      autoplay: boolean;
    }>,
  ) => void;
}>()(
  persist(
    (set) => ({
      blockedArtists: [],
      avoidLive: false,
      adventure: 0.5,
      autoplay: false,
      set,
    }),
    { name: "pole-taste" },
  ),
);
export function allowed(track: Track) {
  const p = useTaste.getState();
  return (
    !p.blockedArtists.includes(track.artist.toLocaleLowerCase()) &&
    (!p.avoidLive || !recordingVersion(track.title).includes("live"))
  );
}
export async function radioTracks(
  seed: Track,
  excluded: Track[] = [],
  signal?: AbortSignal,
) {
  const p = useTaste.getState(),
    local = (await db.tracks.toArray()).filter((t) => !t.deleted && allowed(t));
  const query =
    p.adventure > 0.65 && seed.genre
      ? `${seed.genre} independent music`
      : `${seed.artist} ${seed.genre}`.trim();
  const remote = await Promise.allSettled(
    ["youtube", "soundcloud"].map((s) =>
      searchRemote(
        query.length > 1 ? query : seed.title,
        s as "youtube" | "soundcloud",
        signal,
      ),
    ),
  );
  if (signal?.aborted) throw new DOMException("Cancelled", "AbortError");
  const seen = new Set([seed, ...excluded].map(recordingKey));
  return [
    ...local.filter(
      (t) =>
        t.artist === seed.artist || (!!seed.genre && t.genre === seed.genre),
    ),
    ...remote.flatMap((r) => (r.status === "fulfilled" ? r.value : [])),
  ]
    .filter((t) => {
      const k = recordingKey(t);
      if (t.source === "spotify" || seen.has(k) || !allowed(t)) return false;
      seen.add(k);
      return true;
    })
    .slice(0, 30);
}
export async function alternativeTracks(track: Track, signal?: AbortSignal) {
  const results = await Promise.allSettled(
    ["youtube", "soundcloud"].map((s) =>
      searchRemote(
        `${track.artist} ${track.title}`.slice(0, 200),
        s as "youtube" | "soundcloud",
        signal,
      ),
    ),
  );
  if (signal?.aborted) throw new DOMException("Cancelled", "AbortError");
  return results
    .flatMap((r) => (r.status === "fulfilled" ? r.value : []))
    .filter((t) => t.id !== track.id)
    .sort(
      (a, b) =>
        Number(recordingVersion(b.title) === recordingVersion(track.title)) -
        Number(recordingVersion(a.title) === recordingVersion(track.title)),
    );
}
