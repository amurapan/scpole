import "fake-indexeddb/auto";
import { beforeEach, it, expect } from "vitest";
import {
  db,
  applySnapshot,
  deleteTrack,
  createPlaylist,
  saveTrack,
  toggleLike,
} from "../../src/core/db";
import type { Track } from "../../src/core/model";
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
beforeEach(async () => {
  await db.tracks.clear();
  await db.playlists.clear();
  await db.media.clear();
});
it("explicitly liking a deleted search result restores it to saved music", async () => {
  const deleted = { ...track, liked: true, deleted: true };
  await db.tracks.put(deleted);
  await toggleLike(deleted);
  expect(await db.tracks.get(track.id)).toMatchObject({
    liked: true,
    deleted: false,
  });
});
it("playing or queuing existing music does not advance the metadata revision", async () => {
  await db.tracks.put(track);
  await saveTrack({ ...track, liked: true, updatedAt: 999 });
  expect(await db.tracks.get(track.id)).toEqual(track);
});
it("does not overwrite a local edit made during synchronization", async () => {
  await db.tracks.put({ ...track, liked: true, updatedAt: 50 });
  await applySnapshot({
    version: 1,
    tracks: [{ ...track, updatedAt: 10 }],
    playlists: [],
  });
  expect((await db.tracks.get(track.id))?.liked).toBe(true);
});
it("deleting music creates a tombstone and removes playlist references and cached audio", async () => {
  await db.tracks.put(track);
  const p = await createPlaylist("Night", [track.id]);
  await db.media.put({ id: track.id, blob: new Blob(["audio"]) });
  await deleteTrack(track.id);
  expect((await db.tracks.get(track.id))?.deleted).toBe(true);
  expect((await db.playlists.get(p.id))?.trackIds).toEqual([]);
  expect(await db.media.get(track.id)).toBeUndefined();
});
