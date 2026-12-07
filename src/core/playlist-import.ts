import { tr } from "./i18n";
import { api, searchRemote } from "./api";
import {
  androidCatalog,
  catalogConnection,
  playlistNative,
  catalogTrack,
} from "./catalog";
import { db } from "./db";
import { type Track, type Playlist, trackSchema } from "./model";
export interface PlaylistPreview {
  name: string;
  url: string;
  source: "youtube" | "soundcloud" | "spotify";
  tracks: Track[];
  skipped: number;
  limited?: boolean;
}
export function normalizePlaylistUrl(input: string) {
  const u = new URL(input.trim());
  if (u.protocol !== "https:" || u.username || u.password)
    throw Error(tr("Нужна HTTPS-ссылка на плейлист"));
  if (
    [
      "youtube.com",
      "www.youtube.com",
      "music.youtube.com",
      "m.youtube.com",
    ].includes(u.hostname) &&
    /^[\w-]{10,160}$/.test(u.searchParams.get("list") || "")
  )
    return `https://www.youtube.com/playlist?list=${u.searchParams.get("list")}`;
  if (
    ["soundcloud.com", "www.soundcloud.com"].includes(u.hostname) &&
    /^\/[^/]+\/sets\/[^/]+\/?$/.test(u.pathname)
  )
    return `https://soundcloud.com${u.pathname.replace(/\/$/, "")}`;
  if (
    u.hostname === "open.spotify.com" &&
    /^\/(?:intl-[a-z]+\/)?playlist\/[A-Za-z0-9]{22}\/?$/.test(u.pathname)
  )
    return `https://open.spotify.com/playlist/${u.pathname.split("/").filter(Boolean).at(-1)}`;
  throw Error(tr("Нужна ссылка на плейлист YouTube, SoundCloud или Spotify"));
}
async function spotifyTrack(item: Record<string, any>, fallbackUrl = "") {
  const t = item.track || item;
  const title = t.trackName || t.title || t.name,
    artist =
      t.artistName ||
      t.subtitle ||
      t.artists?.map((a: any) => a.name).join(", ") ||
      t.artist ||
      "";
  if (!title || typeof title !== "string") return null;
  const rawId = String(t.trackUri || t.uri || t.id || "")
    .split(":")
    .at(-1)!;
  const digest = Array.from(
    new Uint8Array(
      await crypto.subtle.digest(
        "SHA-256",
        new TextEncoder().encode(`${title}:${artist}`),
      ),
    ),
  )
    .map((n) => n.toString(16).padStart(2, "0"))
    .join("")
    .slice(0, 32);
  const id = /^[A-Za-z0-9]{22}$/.test(rawId) ? rawId : digest;
  return trackSchema.parse({
    id: `spotify_${id}`,
    title: title.slice(0, 500),
    artist: String(artist).slice(0, 500),
    album: String(t.albumName || t.album?.name || "").slice(0, 500),
    genre: "",
    duration: Math.max(0, Number(t.duration || t.duration_ms || 0) / 1000),
    source: "spotify",
    sourceUrl: /^[A-Za-z0-9]{22}$/.test(rawId)
      ? `https://open.spotify.com/track/${rawId}`
      : fallbackUrl,
    liked: false,
    addedAt: Date.now(),
    updatedAt: Date.now(),
    deleted: false,
  });
}
export async function parseSpotifyExport(
  data: unknown,
): Promise<PlaylistPreview[]> {
  const value = data as any;
  const playlists = Array.isArray(value?.playlists)
    ? value.playlists
    : [
        {
          name: value?.name || tr("Из Spotify"),
          items: Array.isArray(value)
            ? value
            : value?.items || value?.tracks?.items || value?.tracks,
        },
      ];
  const result: PlaylistPreview[] = [];
  for (const p of playlists) {
    if (!Array.isArray(p.items) || p.items.length > 50000)
      throw Error(tr("В файле нет поддерживаемого списка треков Spotify"));
    const tracks = (
      await Promise.all(p.items.map((t: any) => spotifyTrack(t)))
    ).filter((t): t is Track => !!t);
    result.push({
      name: String(p.name || tr("Из Spotify")).slice(0, 100),
      url: "",
      source: "spotify",
      tracks,
      skipped: p.items.length - tracks.length,
    });
  }
  return result;
}
function spotifyEntity(root: any): any {
  const stack = [root];
  let visited = 0;
  while (stack.length && visited++ < 10000) {
    const value = stack.pop();
    if (value && typeof value === "object") {
      if (Array.isArray(value.trackList)) return value;
      for (const child of Object.values(value))
        if (child && typeof child === "object") stack.push(child);
    }
  }
  return null;
}
export async function fetchPlaylist(
  input: string,
  signal?: AbortSignal,
  progress: (text: string) => void = () => {},
): Promise<PlaylistPreview> {
  const url = normalizePlaylistUrl(input);
  const tracks: Track[] = [];
  let skipped = 0,
    name = tr("Импортированный плейлист"),
    source: PlaylistPreview["source"] = "youtube",
    total: number | undefined;
  for (let offset = 0; offset < 5000; offset += 100) {
    signal?.throwIfAborted();
    progress(tr("Читаем плейлист\u2026 {0} треков", { "0": tracks.length }));
    const data = androidCatalog()
      ? await playlistNative(url, offset, signal)
      : await api<any>(
          "/playlist",
          { method: "POST", body: JSON.stringify({ url, offset }), signal },
          130000,
          await catalogConnection(),
        );
    source = data.source;
    name = String(data.title || name).slice(0, 100);
    if (source === "spotify") {
      const entity = spotifyEntity(data.embed);
      if (!entity)
        throw Error(
          tr(
            "Spotify не открыл список треков. Импортируй playlists.json из выгрузки данных Spotify \u2014 он содержит полный список.",
          ),
        );
      const rows = entity.trackList;
      const items = (
        await Promise.all(rows.map((r: any) => spotifyTrack(r, url)))
      ).filter((t): t is Track => !!t);
      return {
        name: String(entity.name || entity.title || tr("Из Spotify")).slice(
          0,
          100,
        ),
        url,
        source,
        tracks: items,
        skipped: rows.length - items.length,
        limited: true,
      };
    }
    if (!Array.isArray(data.entries))
      throw Error(tr("Источник не вернул плейлист"));
    const rows = await Promise.allSettled(
      data.entries.map((r: any) => {
        if (
          !r ||
          ["private", "unavailable", "needs_auth"].includes(r.availability) ||
          /^\[(?:Deleted|Private) video\]$/i.test(r.title || "")
        )
          return Promise.reject(Error(tr("Недоступная запись")));
        return catalogTrack(r, source);
      }),
    );
    for (const row of rows) {
      if (row.status === "fulfilled") tracks.push(row.value);
      else skipped++;
    }
    total = Number(data.total) || undefined;
    if (data.entries.length < 100 || (total && offset + 100 >= total)) break;
    if (offset === 4900)
      throw Error(
        tr(
          "В плейлисте больше 5000 записей. Раздели его на несколько списков.",
        ),
      );
  }
  return {
    name,
    url,
    source,
    tracks: [...new Map(tracks.map((t) => [t.id, t])).values()],
    skipped,
  };
}
const words = (s: string) =>
  s
    .toLocaleLowerCase()
    .replace(/\([^)]*\)|\[[^\]]*\]/g, " ")
    .replace(/official|audio|video|lyrics|feat\.?/g, " ")
    .match(/[\p{L}\p{N}]+/gu) || [];
export function matchScore(original: Track, candidate: Track) {
  const similarity = (a: string, b: string) => {
    const x = new Set(words(a)),
      y = new Set(words(b));
    return x.size ? [...x].filter((w) => y.has(w)).length / x.size : 0;
  };
  let score =
    similarity(original.title, candidate.title) * 0.65 +
    Math.max(
      similarity(original.artist, candidate.artist),
      similarity(original.artist, candidate.title),
    ) *
      0.35;
  if (
    original.duration > 0 &&
    candidate.duration > 0 &&
    Math.abs(original.duration - candidate.duration) >
      Math.max(20, original.duration * 0.15)
  )
    score -= 0.35;
  if (
    /\b(live|remix|cover|sped|slowed)\b/i.test(candidate.title) &&
    !/\b(live|remix|cover|sped|slowed)\b/i.test(original.title)
  )
    score -= 0.3;
  return score;
}
export async function findRecording(
  track: Track,
  source: "youtube" | "soundcloud",
  signal?: AbortSignal,
) {
  const candidates = await searchRemote(
    `${track.artist} ${track.title}`.slice(0, 200),
    source,
    signal,
  );
  const sorted = candidates
    .map((t) => ({ track: t, score: matchScore(track, t) }))
    .sort((a, b) => b.score - a.score);
  return sorted[0]?.score >= 0.82
    ? { ...sorted[0].track, originalUrl: track.sourceUrl }
    : null;
}
export async function saveImportedPlaylist(
  preview: PlaylistPreview,
  autoRefresh = false,
  existingId?: string,
) {
  if (!preview.tracks.length)
    throw Error(tr("В плейлисте нет доступных записей для импорта"));
  const old = existingId
    ? await db.playlists.get(existingId)
    : preview.url
      ? await db.playlists
          .filter((p) => !p.deleted && p.external?.url === preview.url)
          .first()
      : undefined;
  const now = Date.now();
  await db.transaction("rw", db.tracks, db.playlists, async () => {
    const current = old ? await db.playlists.get(old.id) : undefined;
    if (existingId && (!current || current.deleted))
      throw Error(tr("Плейлист уже удалён"));
    if (current) Object.assign(old!, current);
    // Preserve matched recordings, local edits and manual additions on refresh.
    const previous = old ? await db.tracks.bulkGet(old.trackIds) : [];
    const replacements = new Map(
      previous
        .filter((t): t is Track => !!t?.originalUrl)
        .map((t) => [t.originalUrl, t.id]),
    );
    const incomingReplacements = new Map(
      preview.tracks
        .filter((t) => t.originalUrl)
        .map((t) => [t.originalUrl, t.id]),
    );
    const retained = (old?.trackIds || []).map(
      (id, i) => incomingReplacements.get(previous[i]?.sourceUrl) || id,
    );
    const ids: string[] = [];
    for (const track of preview.tracks) {
      const mapped =
        track.source === "spotify" && replacements.get(track.sourceUrl);
      if (mapped) {
        ids.push(mapped);
        continue;
      }
      const stored = await db.tracks.get(track.id);
      if (!stored) await db.tracks.put(track);
      else if (track.originalUrl && !stored.originalUrl)
        await db.tracks.update(track.id, {
          originalUrl: track.originalUrl,
          updatedAt: now,
        });
      ids.push(track.id);
    }
    const playlist: Playlist = {
      id: old?.id || crypto.randomUUID(),
      name: old?.name || preview.name,
      description:
        old?.description || tr("Импорт {0}", { "0": preview.source }),
      createdAt: old?.createdAt || now,
      updatedAt: now,
      deleted: false,
      trackIds: [...new Set([...retained, ...ids])],
      ...(preview.url
        ? {
            external: {
              url: preview.url,
              source: preview.source,
              refreshedAt: now,
              autoRefresh,
            },
          }
        : {}),
    };
    await db.playlists.put(playlist);
    existingId = playlist.id;
  });
  return existingId!;
}
