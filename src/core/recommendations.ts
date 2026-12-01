import type { HistoryItem, Track } from "./model";
const DAY = 86400000;
const key = (s: string) => s.trim().toLocaleLowerCase();
function noise(seed: string) {
  let h = 2166136261;
  for (const c of seed) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return (h >>> 0) / 4294967296;
}
/** Private, deterministic daily ranking based only on this device's listening history. */
export function personalMix(
  tracks: Track[],
  history: HistoryItem[],
  now = Date.now(),
  limit = 30,
): Track[] {
  const available = tracks.filter((t) => !t.deleted);
  const byId = new Map(available.map((t) => [t.id, t]));
  const artists = new Map<string, number>(),
    genres = new Map<string, number>();
  const lastPlayed = new Map<string, number>();
  const add = (map: Map<string, number>, value: string, score: number) => {
    if (key(value)) map.set(key(value), (map.get(key(value)) || 0) + score);
  };
  for (const t of available.filter((t) => t.liked)) {
    add(artists, t.artist, 4);
    add(genres, t.genre, 3);
  }
  for (const item of history) {
    const t = byId.get(item.trackId);
    if (!t || item.playedAt > now) continue;
    const age = (now - item.playedAt) / DAY;
    add(artists, t.artist, Math.exp(-age / 14));
    add(genres, t.genre, Math.exp(-age / 14));
    lastPlayed.set(t.id, Math.max(lastPlayed.get(t.id) || 0, item.playedAt));
  }
  const day = Math.floor(now / DAY);
  const scores = available.map((track) => ({
    track,
    score:
      (track.liked ? 2 : 0) +
      Math.log1p(artists.get(key(track.artist)) || 0) * 2 +
      Math.log1p(genres.get(key(track.genre)) || 0) +
      noise(`${day}:${track.id}`) * 2 +
      (!lastPlayed.has(track.id)
        ? 1.5
        : now - lastPlayed.get(track.id)! < DAY
          ? -2
          : 0),
  }));
  const result: Track[] = [],
    usedArtists = new Map<string, number>();
  while (scores.length && result.length < limit) {
    scores.sort((a, b) => {
      const adjusted = (item: typeof a) =>
        item.score - (usedArtists.get(key(item.track.artist)) || 0) * 2;
      return adjusted(b) - adjusted(a) || a.track.id.localeCompare(b.track.id);
    });
    const next = scores.shift()!.track;
    result.push(next);
    add(usedArtists, next.artist, 1);
  }
  return result;
}
export function rediscoverMix(
  tracks: Track[],
  history: HistoryItem[],
  now = Date.now(),
  limit = 30,
) {
  const last = new Map<string, number>();
  for (const item of history)
    last.set(
      item.trackId,
      Math.max(last.get(item.trackId) || 0, item.playedAt),
    );
  return tracks
    .filter(
      (t) => !t.deleted && last.has(t.id) && now - last.get(t.id)! > 7 * DAY,
    )
    .sort(
      (a, b) => last.get(a.id)! - last.get(b.id)! || a.id.localeCompare(b.id),
    )
    .slice(0, limit);
}
