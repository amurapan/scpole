import { db } from "./db";
import type { Track } from "./model";
export interface ListeningDay {
  key: string;
  date: string;
  trackId: string;
  title: string;
  artist: string;
  genre: string;
  seconds: number;
  plays: number;
}
export function localDay(time = Date.now()) {
  const date = new Date(time);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}
export async function addListening(
  track: Track,
  seconds: number,
  start: boolean,
  now = Date.now(),
) {
  if (!(seconds > 0 && seconds <= 10)) return;
  const date = localDay(now),
    key = `${date}:${track.id}`;
  await db.transaction("rw", db.listening, async () => {
    const old = await db.listening.get(key);
    await db.listening.put({
      key,
      date,
      trackId: track.id,
      title: track.title,
      artist: track.artist,
      genre: track.genre,
      seconds: (old?.seconds || 0) + seconds,
      plays: (old?.plays || 0) + (start ? 1 : 0),
    });
  });
}
export function summarizeListening(
  rows: ListeningDay[],
  from: string,
  to: string,
) {
  const selected = rows.filter(
    (r) =>
      r.date >= from &&
      r.date <= to &&
      Number.isFinite(r.seconds) &&
      r.seconds > 0,
  );
  const tracks = new Map<
    string,
    {
      id: string;
      title: string;
      artist: string;
      seconds: number;
      plays: number;
    }
  >();
  const artists = new Map<string, number>(),
    genres = new Map<string, number>(),
    days = new Map<string, number>();
  for (const r of selected) {
    const item = tracks.get(r.trackId) || {
      id: r.trackId,
      title: r.title,
      artist: r.artist,
      seconds: 0,
      plays: 0,
    };
    item.seconds += r.seconds;
    item.plays += r.plays;
    tracks.set(r.trackId, item);
    if (r.artist.trim())
      artists.set(r.artist, (artists.get(r.artist) || 0) + r.seconds);
    if (r.genre.trim())
      genres.set(r.genre, (genres.get(r.genre) || 0) + r.seconds);
    days.set(r.date, (days.get(r.date) || 0) + r.seconds);
  }
  const ranking = (map: Map<string, number>) =>
    [...map]
      .map(([name, seconds]) => ({ name, seconds }))
      .sort((a, b) => b.seconds - a.seconds || a.name.localeCompare(b.name));
  let streak = 0,
    longestStreak = 0,
    last = "";
  for (const day of [...days.keys()].sort()) {
    const next = new Date(`${day}T12:00:00`);
    next.setDate(next.getDate() - 1);
    streak = localDay(next.getTime()) === last ? streak + 1 : 1;
    longestStreak = Math.max(streak, longestStreak);
    last = day;
  }
  return {
    seconds: selected.reduce((n, r) => n + r.seconds, 0),
    plays: selected.reduce((n, r) => n + r.plays, 0),
    tracks: [...tracks.values()].sort(
      (a, b) => b.seconds - a.seconds || a.id.localeCompare(b.id),
    ),
    artists: ranking(artists),
    genres: ranking(genres),
    days: ranking(days),
    activeDays: days.size,
    longestStreak,
  };
}
