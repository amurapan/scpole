import { describe, expect, it, vi } from "vitest";
import {
  parseLyrics,
  activeLyric,
  pickBestLyric,
  cleanLyricQuery,
  searchLyrics,
} from "../../src/core/lyrics";
import { parseGraphicEQ, exportGraphicEQ } from "../../src/core/sound";
import { parseTrackText } from "../../src/core/transfer";
import {
  trackSchema,
  playlistSchema,
  mergeSnapshots,
} from "../../src/core/model";
import { safeCustomCss } from "../../src/core/appearance";
describe("lyrics timing", () => {
  it("parses repeated LRC timestamps, fractional seconds, word timing and offsets", () => {
    const lines = parseLyrics(
      "[ar:Artist]\n[offset:-250]\n[00:01.50][00:03.500]<00:01.50>First <00:02.0>word\n[01:02]Last",
    );
    expect(lines.map((l) => l.time)).toEqual([1.25, 3.25, 61.75]);
    expect(lines[0].words).toEqual([
      { time: 1.25, text: "First " },
      { time: 1.75, text: "word" },
    ]);
    expect(activeLyric(lines, 1)).toBe(-1);
    expect(activeLyric(lines, 3.25)).toBe(1);
  });
  it("retains opening words and a final release marker across repeated lines", () => {
    const lines = parseLyrics("[00:02][00:10]Над <00:02.70>полем<00:03.9>");
    expect(lines[1].words.map((w) => w.text).join("")).toBe("Над полем");
    expect(lines[1].words[0].time).toBe(10);
    expect(lines[1].words[1].time).toBeCloseTo(10.7);
    expect(lines[1].endTime).toBeCloseTo(11.9);
    expect(activeLyric(lines, 10)).toBe(1);
  });
  it("preserves plain lyrics and clamps negative offset", () => {
    expect(parseLyrics("One\nTwo").map((l) => l.time)).toEqual([-1, -1]);
    expect(parseLyrics("[offset:-5000]\n[00:01]One")[0].time).toBe(0);
    expect(activeLyric(parseLyrics("One"), 20)).toBe(-1);
  });
  it("prefers synced lyrics over plain lyrics when picking best match", () => {
    const plain = {
      id: 1,
      trackName: "Song",
      artistName: "Artist",
      duration: 180,
      plainLyrics: "Plain",
      syncedLyrics: null,
      instrumental: false,
    };
    const synced = {
      id: 2,
      trackName: "Song",
      artistName: "Artist",
      duration: 181,
      plainLyrics: "Plain",
      syncedLyrics: "[00:01.00]Synced",
      instrumental: false,
    };
    expect(pickBestLyric([plain, synced])?.id).toBe(2);
    expect(pickBestLyric([plain])?.id).toBe(1);
    expect(pickBestLyric([])).toBeUndefined();
  });
  it("cleans noisy video/topic metadata and extracts artist from title when missing", () => {
    expect(
      cleanLyricQuery(
        "Linkin Park - Numb (Official Music Video) [HD]",
        "Неизвестный исполнитель",
      ),
    ).toEqual({ title: "Numb", artist: "Linkin Park" });
    expect(
      cleanLyricQuery("Numb (feat. Jay-Z) [Lyrics]", "Linkin Park - Topic"),
    ).toEqual({ title: "Numb", artist: "Linkin Park" });
  });
  it("falls back to free-text LRCLIB search when structured query returns empty", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        json: async () => [],
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => [
          {
            id: 10,
            trackName: "Numb",
            artistName: "Linkin Park",
            duration: 185,
            plainLyrics: "Plain",
            syncedLyrics: "[00:01.00]Synced",
            instrumental: false,
          },
        ],
      });
    vi.stubGlobal("fetch", fetchMock);
    try {
      const results = await searchLyrics({
        id: "t1",
        source: "youtube",
        title: "Numb (Official Video)",
        artist: "Linkin Park - Topic",
        duration: 0,
        addedAt: 1,
        updatedAt: 1,
        deleted: false,
        liked: false,
      });
      expect(fetchMock).toHaveBeenCalledTimes(2);
      expect(results[0]?.id).toBe(10);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
it("round-trips GraphicEQ, interpolates arbitrary bands and rejects invalid gains", () => {
  const values = [0, 1, 2, 3, 4, 5, 4, 3, 2, 1];
  expect(parseGraphicEQ(exportGraphicEQ(values))).toEqual(values);
  expect(parseGraphicEQ("GraphicEQ: 32 -6; 128 6")[1]).toBe(0);
  expect(() => parseGraphicEQ("GraphicEQ: 32 900; 64 0")).toThrow();
  expect(() => parseGraphicEQ("GraphicEQ: NaN 1; 100 0")).toThrow();
});
it("imports text exports without silently dropping malformed rows", () => {
  expect(parseTrackText("1. Artist — Song\nSecond\tTitle")).toEqual([
    { artist: "Artist", title: "Song", duration: 0 },
    { artist: "Second", title: "Title", duration: 0 },
  ]);
  expect(() => parseTrackText("Artist — Song\nMissing separator")).toThrow();
});
it("preserves track enhancements and playlist artwork through validated sync merges", () => {
  const t = trackSchema.parse({
    id: "fixture",
    title: "Track",
    artist: "Artist",
    source: "local",
    addedAt: 1,
    updatedAt: 2,
    lyrics: { text: "[00:01]Line", offset: 0.5 },
    superliked: true,
    language: "ru",
    effects: {
      rate: 0.8,
      pitch: -2,
      reverb: 0.2,
      room: 2,
      spatial: 0.1,
      bass: 4,
    },
    videoUrl: "https://example.com/video.mp4",
  });
  const p = playlistSchema.parse({
    id: "p",
    name: "List",
    trackIds: [t.id],
    createdAt: 1,
    updatedAt: 2,
    artwork: "data:image/jpeg;base64,eA==",
  });
  const result = mergeSnapshots(
    { version: 1, tracks: [], playlists: [] },
    { version: 1, tracks: [t], playlists: [p] },
  );
  expect(result.tracks[0].lyrics?.offset).toBe(0.5);
  expect(result.tracks[0].effects?.rate).toBe(0.8);
  expect(result.playlists[0].artwork).toBe(p.artwork);
  expect(() =>
    trackSchema.parse({ ...t, effects: { ...t.effects, rate: 9 } }),
  ).toThrow();
});
it("custom themes cannot import external styles or image URLs", () => {
  expect(
    safeCustomCss(
      '@import "https://example.com/x.css"; body {background:url(https://example.com/x);color:red}',
    ),
  ).toBe(" body {background:none;color:red}");
});
import { parseCommand, parseCommands } from "../../src/core/voice-commands";
it("voice commands distinguish artist searches from controls and safely bound numeric values", () => {
  expect(parseCommand("Поле, включи Earth Wind and Fire")).toEqual({
    kind: "search",
    value: "Earth Wind and Fire",
  });
  expect(parseCommands("Включи джаз и громкость 50")).toEqual([
    { kind: "search", value: "джаз" },
    { kind: "volume", value: 50 },
  ]);
  expect(parseCommand("громкость 900").value).toBe(100);
  expect(parseCommand("таймер -10").value).toBe(0);
  expect(parseCommand("перемотай на 2 минуты назад").value).toBe(-120);
  expect(() => parseCommand("удали библиотеку")).toThrow();
});

it("parses quoted CSV and named columns without importing its header", () => {
  expect(
    parseTrackText('Title,Artist,Album\n"Song, part 2","Artist ""A""",Album'),
  ).toEqual([{ artist: 'Artist "A"', title: "Song, part 2", duration: 0 }]);
  expect(parseTrackText("Исполнитель;Название\nOne;Track")).toHaveLength(1);
  expect(() => parseTrackText('Artist,Title\n"unfinished,Song')).toThrow();
});
