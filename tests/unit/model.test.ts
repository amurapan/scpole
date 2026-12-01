import { describe, it, expect } from "vitest";
import {
  normalizeProviderUrl,
  mergeSnapshots,
  shuffled,
  snapshotSchema,
  safeArtwork,
  formatTime,
  formatCount,
  type Track,
} from "../../src/core/model";
const track: Track = {
  id: "local_abc",
  title: "A",
  artist: "B",
  album: "",
  genre: "",
  duration: 1,
  source: "local",
  liked: false,
  addedAt: 1,
  updatedAt: 1,
  deleted: false,
};
describe("library merging", () => {
  it("preserves independent edits and newer deletions", () => {
    const local = {
      version: 1 as const,
      tracks: [{ ...track, liked: true, updatedAt: 4 }],
      playlists: [],
    };
    const remote = {
      version: 1 as const,
      tracks: [
        { ...track, deleted: true, updatedAt: 5 },
        { ...track, id: "new", updatedAt: 3 },
      ],
      playlists: [],
    };
    const merged = mergeSnapshots(local, remote);
    expect(merged.tracks).toHaveLength(2);
    expect(merged.tracks[0].deleted).toBe(true);
    expect(
      mergeSnapshots(remote, local).tracks.find((t) => t.id === track.id)
        ?.deleted,
    ).toBe(true);
  });
  it("resolves equal timestamps deterministically", () => {
    const a = { version: 1 as const, tracks: [track], playlists: [] };
    const b = { ...a, tracks: [{ ...track, liked: true }] };
    expect(mergeSnapshots(a, b)).toEqual(mergeSnapshots(b, a));
  });
  it("rejects malicious backup identifiers and unknown schema versions", () => {
    expect(() =>
      snapshotSchema.parse({ version: 2, tracks: [], playlists: [] }),
    ).toThrow();
    expect(() =>
      snapshotSchema.parse({
        version: 1,
        tracks: [{ ...track, id: "../../passwd" }],
        playlists: [],
      }),
    ).toThrow();
  });
});
describe("source URLs", () => {
  it("canonicalizes supported links and removes tracking", () => {
    expect(
      normalizeProviderUrl("https://youtu.be/jfKfPfyJRdk?si=test")?.url,
    ).toBe("https://www.youtube.com/watch?v=jfKfPfyJRdk");
    expect(
      normalizeProviderUrl(
        "https://music.youtube.com/watch?v=jfKfPfyJRdk&list=123",
      )?.source,
    ).toBe("youtube");
    expect(
      normalizeProviderUrl("https://soundcloud.com/artist/song?tracking=1")
        ?.url,
    ).toBe("https://soundcloud.com/artist/song");
  });
  it("rejects lookalike domains, insecure URLs and playlists", () => {
    for (const url of [
      "http://youtube.com/watch?v=jfKfPfyJRdk",
      "https://youtube.com.evil.test/watch?v=jfKfPfyJRdk",
      "https://127.0.0.1/private",
      "https://soundcloud.com/artist/sets/test",
      "https://youtube.com/playlist?list=abc",
    ])
      expect(normalizeProviderUrl(url)).toBeNull();
  });
});
it("does not allow arbitrary image schemes", () => {
  expect(safeArtwork("javascript:alert(1)")).toBeUndefined();
  expect(safeArtwork("data:image/svg+xml,<svg/>")).toBeUndefined();
  expect(safeArtwork("https://example.com/a.jpg")).toBeTruthy();
});
it("shuffles without mutating or losing tracks", () => {
  const a = [1, 2, 3, 4];
  const b = shuffled(a, () => 0);
  expect(a).toEqual([1, 2, 3, 4]);
  expect([...b].sort()).toEqual(a);
  expect(b).not.toEqual(a);
});
it("formats duration and Russian counts", () => {
  expect(formatTime(NaN)).toBe("0:00");
  expect(formatTime(65)).toBe("1:05");
  expect(formatCount(11)).toBe("11 треков");
  expect(formatCount(21)).toBe("21 трек");
});
