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
const UNKNOWN_ARTIST =
  /^(неизвестный исполнитель|unknown artist|unknown|various artists)$/i;
const TITLE_NOISE =
  /\s*[\[(](?:official\s*(?:music\s*)?(?:video|audio|lyric(?:s)?\s*video|visualizer)|lyrics?|audio|hd|hq|4k|explicit|clean|live(?:\s+at[^)\]]*)?|remaster(?:ed)?(?:\s+\d{4})?|feat\.?[^)\]]*|ft\.?[^)\]]*)[\])]/gi;
const FEAT_TAIL = /\s+(?:feat\.?|ft\.?)\s+.+$/i;
const ARTIST_NOISE = /\s*(?:-\s*topic|vevo|official)$/i;

export function cleanLyricQuery(title: string, artist: string) {
  const cleanTitle = title
    .replace(TITLE_NOISE, "")
    .replace(FEAT_TAIL, "")
    .replace(/\s+/g, " ")
    .trim();
  let cleanArtist = artist
    .replace(ARTIST_NOISE, "")
    .replace(/\s+/g, " ")
    .trim();
  if (UNKNOWN_ARTIST.test(cleanArtist)) cleanArtist = "";
  const split = cleanTitle.match(/^(.+?)\s[-–—]\s(.+)$/);
  if (
    split &&
    (!cleanArtist ||
      cleanTitle.toLowerCase().startsWith(cleanArtist.toLowerCase()))
  ) {
    const [, left, right] = split;
    if (!cleanArtist) cleanArtist = left.trim();
    return { title: right.trim(), artist: cleanArtist };
  }
  return { title: cleanTitle || title.trim(), artist: cleanArtist };
}

async function queryLrclib(
  params: Record<string, string>,
  signal?: AbortSignal,
): Promise<LyricResult[]> {
  const q = new URLSearchParams(params);
  const response = await fetch(`https://lrclib.net/api/search?${q}`, {
    signal: signal
      ? AbortSignal.any([signal, AbortSignal.timeout(15000)])
      : AbortSignal.timeout(15000),
  });
  if (!response.ok) throw Error(`LRCLIB: ${response.status}`);
  const data = await response.json();
  if (!Array.isArray(data)) throw Error("LRCLIB: некорректный ответ");
  return data.filter(
    (r) => typeof r.id === "number" && typeof r.trackName === "string",
  );
}

export async function searchLyrics(
  track: Track,
  signal?: AbortSignal,
): Promise<LyricResult[]> {
  const { title, artist } = cleanLyricQuery(track.title, track.artist);
  if (!title && !artist) return [];
  let results = await queryLrclib(
    artist ? { track_name: title, artist_name: artist } : { track_name: title },
    signal,
  );
  if (!results.length && artist) {
    results = await queryLrclib({ q: `${artist} ${title}` }, signal);
  }
  if (!results.length) {
    results = await queryLrclib({ q: title }, signal);
  }
  const hasLyrics = (r: LyricResult) =>
    r.syncedLyrics?.trim() ? 2 : r.plainLyrics?.trim() ? 1 : 0;
  return results
    .sort((a, b) => {
      if (track.duration > 0) {
        const diffA = Math.abs(a.duration - track.duration);
        const diffB = Math.abs(b.duration - track.duration);
        if (Math.abs(diffA - diffB) > 3) return diffA - diffB;
      }
      const rank = hasLyrics(b) - hasLyrics(a);
      if (rank !== 0) return rank;
      return track.duration > 0
        ? Math.abs(a.duration - track.duration) -
            Math.abs(b.duration - track.duration)
        : 0;
    })
    .slice(0, 20);
}
export function pickBestLyric(results: LyricResult[]): LyricResult | undefined {
  return (
    results.find((r) => Boolean(r.syncedLyrics?.trim())) ||
    results.find((r) => Boolean(r.plainLyrics?.trim())) ||
    results.find((r) => r.instrumental)
  );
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
