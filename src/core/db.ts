import type { PendingListen } from "./integrations";
import type { ListeningDay } from "./recap";
import Dexie, { type EntityTable } from "dexie";
import type { Track, Playlist, Media, HistoryItem, Snapshot } from "./model";
import { mergeSnapshots } from "./model";
import { Capacitor } from "@capacitor/core";
import { Directory, Filesystem } from "@capacitor/filesystem";
class MusicDB extends Dexie {
  scrobbles!: EntityTable<PendingListen, "id">;
  videos!: EntityTable<Media, "id">;
  tracks!: EntityTable<Track, "id">;
  playlists!: EntityTable<Playlist, "id">;
  media!: EntityTable<Media, "id">;
  history!: EntityTable<HistoryItem, "id">;
  listening!: EntityTable<ListeningDay, "key">;
  constructor() {
    super("pole-music");
    this.version(1).stores({
      tracks: "id,source,artist,album,addedAt,updatedAt",
      playlists: "id,updatedAt",
      media: "id",
      history: "++id,trackId,playedAt",
    });
    this.version(2).stores({ listening: "key,date,trackId" });
    this.version(3).stores({ scrobbles:"id,provider,timestamp", videos:"id" });
  }
}
export const db = new MusicDB();
export async function snapshot(): Promise<Snapshot> {
  return {
    version: 1,
    tracks: await db.tracks.toArray(),
    playlists: await db.playlists.toArray(),
  };
}
export async function applySnapshot(value: Snapshot) {
  await db.transaction("rw", db.tracks, db.playlists, async () => {
    const current: Snapshot = {
      version: 1,
      tracks: await db.tracks.toArray(),
      playlists: await db.playlists.toArray(),
    };
    const merged = mergeSnapshots(current, value);
    await db.tracks.bulkPut(merged.tracks);
    await db.playlists.bulkPut(merged.playlists);
  });
}
export async function toggleLike(track: Track) {
  await db.tracks.put({
    ...track,
    liked: track.deleted || !track.liked,
    deleted: false,
    updatedAt: Date.now(),
  });
}
export async function saveTrack(track: Track) {
  const old = await db.tracks.get(track.id);
  // Playing an existing song is not a metadata edit. Advancing its timestamp
  // would incorrectly overwrite likes or tags changed on another device.
  if (old && !old.deleted) return;
  await db.tracks.put({
    ...track,
    ...old,
    deleted: false,
    updatedAt: Date.now(),
  });
}
export async function deleteTrack(id: string) {
  const media = await db.media.get(id);
  await db.transaction("rw", db.tracks, db.playlists, db.media, async () => {
    await db.tracks.update(id, { deleted: true, updatedAt: Date.now() });
    const ps = await db.playlists.toArray();
    for (const p of ps)
      if (p.trackIds.includes(id))
        await db.playlists.update(p.id, {
          trackIds: p.trackIds.filter((x) => x !== id),
          updatedAt: Date.now(),
        });
    await db.media.delete(id);
  });
  if (Capacitor.isNativePlatform() && media?.nativeUri)
    await Filesystem.deleteFile({ path: media.nativeUri }).catch(() => {});
}
export async function recordPlay(trackId: string) {
  await db.history.add({ trackId, playedAt: Date.now(), track: await db.tracks.get(trackId) });
  const count = await db.history.count();
  if (count > 2000) {
    const ids = await db.history
      .orderBy("playedAt")
      .limit(count - 2000)
      .primaryKeys();
    await db.history.bulkDelete(ids);
  }
}
export async function persistMedia(id: string, blob: Blob, uploaded = false) {
  let nativeUri: string | undefined;
  if (Capacitor.isNativePlatform()) {
    const data = await new Promise<string>((resolve, reject) => {
      const r = new FileReader();
      r.onload = () => resolve(String(r.result).split(",")[1]);
      r.onerror = reject;
      r.readAsDataURL(blob);
    });
    const ext =
      (
        {
          "audio/mpeg": "mp3",
          "audio/mp3": "mp3",
          "audio/flac": "flac",
          "audio/x-flac": "flac",
          "audio/wav": "wav",
          "audio/x-wav": "wav",
          "audio/mp4": "m4a",
          "audio/x-m4a": "m4a",
          "audio/aac": "aac",
          "audio/ogg": "ogg",
          "audio/webm": "webm",
        } as Record<string, string>
      )[blob.type] || "audio";
    const file = await Filesystem.writeFile({
      path: `audio/${id}.${ext}`,
      directory: Directory.Data,
      data,
      recursive: true,
    });
    nativeUri = file.uri;
  }
  await db.media.put({ id, blob, nativeUri, uploaded });
  return nativeUri;
}
export async function createPlaylist(name: string, trackIds: string[] = []) {
  const now = Date.now();
  const p: Playlist = {
    id: crypto.randomUUID(),
    name: name.trim(),
    description: "",
    trackIds: [...new Set(trackIds)],
    createdAt: now,
    updatedAt: now,
    deleted: false,
  };
  await db.playlists.put(p);
  return p;
}
