import "fake-indexeddb/auto";
import { beforeEach, expect, it, vi } from "vitest";
vi.mock("../../src/core/api", () => ({ api: vi.fn(), searchRemote: vi.fn() }));
vi.mock("../../src/core/catalog", async (original) => ({
  ...(await original<object>()),
  catalogConnection: async () => ({ url: "https://localhost", token: "test" }),
}));
import { api } from "../../src/core/api";
import { db } from "../../src/core/db";
import {
  normalizePlaylistUrl,
  parseSpotifyExport,
  saveImportedPlaylist,
  fetchPlaylist,
  matchScore,
} from "../../src/core/playlist-import";
const url = "https://open.spotify.com/playlist/3cEYpjA9oz9GiPac4AsH4n";
async function fixture() {
  return (
    await parseSpotifyExport({
      playlists: [
        {
          name: "Collection",
          items: [
            {
              track: {
                trackName: "My Song",
                artistName: "An Artist",
                trackUri: "spotify:track:4rzfv0JLZfVhOhbSQ8o5jZ",
              },
            },
          ],
        },
      ],
    })
  )[0];
}
beforeEach(async () => {
  await db.tracks.clear();
  await db.playlists.clear();
  vi.clearAllMocks();
});
it("accepts canonical playlist links and rejects unrelated hosts", () => {
  expect(
    normalizePlaylistUrl(
      "https://music.youtube.com/watch?v=BB49x_uMlGA&list=PLabcdefghijk",
    ),
  ).toBe("https://www.youtube.com/playlist?list=PLabcdefghijk");
  expect(() =>
    normalizePlaylistUrl(
      "https://youtube.com.attacker.test/playlist?list=PLabcdefghijk",
    ),
  ).toThrow();
  expect(() =>
    normalizePlaylistUrl("https://user:password@soundcloud.com/a/sets/b"),
  ).toThrow();
});
it("keeps Spotify-only metadata and replaces its placeholder only after an explicit match import", async () => {
  const p = { ...(await fixture()), url };
  const original = p.tracks[0];
  const id = await saveImportedPlaylist(p);
  expect((await db.tracks.get(original.id))?.source).toBe("spotify");
  const recording = {
    ...original,
    id: "youtube_BB49x_uMlGA",
    source: "youtube" as const,
    sourceUrl: "https://www.youtube.com/watch?v=BB49x_uMlGA",
    originalUrl: original.sourceUrl,
  };
  await saveImportedPlaylist({ ...p, tracks: [recording] }, false, id);
  expect((await db.playlists.get(id))?.trackIds).toEqual([recording.id]);
  await db.tracks.update(recording.id, { liked: true, title: "My edit" });
  await saveImportedPlaylist(p, true, id);
  expect((await db.playlists.get(id))?.trackIds).toEqual([recording.id]);
  expect((await db.tracks.get(recording.id))?.title).toBe("My edit");
  await db.playlists.update(id, { deleted: true });
  await expect(saveImportedPlaylist(p, true, id)).rejects.toThrow("удалён");
  expect((await db.playlists.get(id))?.deleted).toBe(true);
});
it("reads all pages and skips malformed entries without losing later tracks", async () => {
  const entries = Array.from({ length: 100 }, (_, i) => ({
    id: `abc${String(i).padStart(8, "0")}`,
    title: `Song ${i}`,
    duration: 10,
  }));
  vi.mocked(api)
    .mockResolvedValueOnce({ source: "youtube", title: "Long", entries })
    .mockResolvedValueOnce({
      source: "youtube",
      entries: [{ id: "BB49x_uMlGA", title: "Last" }, null],
    });
  const p = await fetchPlaylist(
    "https://youtube.com/playlist?list=PLabcdefghijk",
  );
  expect(p.tracks).toHaveLength(101);
  expect(p.skipped).toBe(1);
  expect(api).toHaveBeenCalledTimes(2);
});
it("rejects covers and substantially different durations when matching", async () => {
  const original = { ...(await fixture()).tracks[0], duration: 180 };
  expect(matchScore(original, { ...original, source: "youtube" })).toBe(1);
  expect(
    matchScore(original, { ...original, title: "My Song (cover)" }),
  ).toBeLessThan(0.82);
  expect(matchScore(original, { ...original, duration: 330 })).toBeLessThan(
    0.82,
  );
});
