import type { Track } from "./model";
import { db, saveTrack } from "./db";

export interface LyricWord {
  time: number;
  text: string;
}
export interface LyricLine {
  time: number;
  endTime?: number;
  text: string;
  words: LyricWord[];
}
const seconds = (m: string, s: string) => Number(m) * 60 + Number(s);
/** LRC, repeated timestamps, enhanced word LRC and the standard millisecond offset. */
export function parseLyrics(text: string): LyricLine[] {
  const embedded =
    Number(text.match(/\[offset:([+-]?\d+)\]/i)?.[1] || 0) / 1000;
  const lines: LyricLine[] = [];
  for (const raw of text.replace(/\r/g, "").split("\n")) {
    const stamps = [...raw.matchAll(/\[(\d{1,3}):(\d{2}(?:\.\d{1,3})?)\]/g)];
    const body = raw.replace(/\[[^\]]*\]/g, "").trim();
    if (!body) continue;
    const tokens = [
      ...body.matchAll(/<(\d{1,3}):(\d{2}(?:\.\d{1,3})?)>([^<]*)/g),
    ];
    const clean = body.replace(/<\d{1,3}:\d{2}(?:\.\d{1,3})?>/g, "");
    if (!stamps.length) {
      lines.push({ time: -1, text: clean, words: [] });
      continue;
    }
    // Enhanced LRC can use the line timestamp for the opening words and
    // an empty timestamp to mark the release of the final note.
    const lead = tokens[0]?.index ? body.slice(0, tokens[0].index) : "";
    const tail = tokens[tokens.length - 1];
    const origin = seconds(stamps[0][1], stamps[0][2]);
    for (const stamp of stamps) {
      const cue = seconds(stamp[1], stamp[2]) + embedded;
      const time = Math.max(0, cue);
      const at = (token: RegExpMatchArray) =>
        Math.max(0, seconds(token[1], token[2]) - origin + cue);
      const words = tokens
        .filter((token) => token[3])
        .map((token) => ({
          time: at(token),
          text: token[3],
        }));
      if (lead) words.unshift({ time, text: lead });
      const line: LyricLine = { time, text: clean, words };
      if (tail && !tail[3] && at(tail) > time) line.endTime = at(tail);
      lines.push(line);
    }
  }
  return lines.sort((a, b) => a.time - b.time);
}
export function activeLyric(lines: LyricLine[], position: number) {
  // parseLyrics returns sorted lines. Find the last cue at or before this
  // audio sample, including the last of any simultaneous cues.
  let low = 0,
    high = lines.length;
  while (low < high) {
    const middle = (low + high) >>> 1;
    if (lines[middle].time <= position) low = middle + 1;
    else high = middle;
  }
  return low > 0 && lines[low - 1].time >= 0 ? low - 1 : -1;
}
export interface LyricResult {
  id: number;
  trackName: string;
  artistName: string;
  duration: number;
  plainLyrics: string | null;
  syncedLyrics: string | null;
  instrumental: boolean;
}
export async function searchLyrics(
  track: Track,
  signal?: AbortSignal,
): Promise<LyricResult[]> {
  const q = new URLSearchParams({
    track_name: track.title,
    artist_name: track.artist,
  });
  const response = await fetch(`https://lrclib.net/api/search?${q}`, {
    signal: signal
      ? AbortSignal.any([signal, AbortSignal.timeout(15000)])
      : AbortSignal.timeout(15000),
  });
  if (!response.ok) throw Error(`LRCLIB: ${response.status}`);
  const data = await response.json();
  if (!Array.isArray(data)) throw Error("LRCLIB: некорректный ответ");
  return data
    .filter((r) => typeof r.id === "number" && typeof r.trackName === "string")
    .sort(
      (a, b) =>
        Math.abs(a.duration - track.duration) -
        Math.abs(b.duration - track.duration),
    )
    .slice(0, 20);
}
export async function saveLyrics(
  track: Track,
  text: string,
  offset = 0,
  source = "user",
) {
  await saveTrack(track);
  await db.tracks.update(track.id, {
    lyrics: {
      text: text.slice(0, 100000),
      offset: Math.max(-120, Math.min(120, offset)),
      source,
    },
    updatedAt: Date.now(),
  });
}
