import { tr } from "./i18n";
import { Capacitor } from "@capacitor/core";
import {
  androidCatalog,
  catalogConnection,
  searchNative,
  resolveNative,
  prepareNative,
  nativeQueueUrl,
  warmNative,
} from "./catalog";
import { useSettings } from "./settings";
import { snapshot, applySnapshot, db, persistMedia, saveTrack } from "./db";
import {
  mergeSnapshots,
  snapshotSchema,
  trackSchema,
  type Track,
} from "./model";
function config() {
  const s = useSettings.getState();
  if (!s.serverUrl || !s.token)
    throw new Error(
      tr("Для синхронизации подключи второе устройство в настройках."),
    );
  return { url: s.serverUrl.replace(/\/$/, ""), token: s.token };
}
export async function api<T>(
  path: string,
  options: RequestInit = {},
  timeout = 30000,
  connection = config(),
): Promise<T> {
  const { url, token } = connection;
  const res = await fetch(`${url}/api${path}`, {
    ...options,
    headers: {
      Authorization: `Bearer ${token}`,
      ...(options.body && !(options.body instanceof Blob)
        ? { "Content-Type": "application/json" }
        : {}),
      ...options.headers,
    },
    signal: options.signal
      ? AbortSignal.any([options.signal, AbortSignal.timeout(timeout)])
      : AbortSignal.timeout(timeout),
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(
      body.error || tr("Ошибка сервера ({0})", { "0": res.status }),
    );
  }
  return res.json();
}
export async function checkServer() {
  return api<{
    version: string;
    providers: boolean;
    ffmpeg: boolean;
  }>("/health");
}
export async function searchRemote(
  q: string,
  source: "youtube" | "soundcloud",
  signal?: AbortSignal,
) {
  if (androidCatalog()) return searchNative(q, source, signal);
  const data = await api<{
    tracks: unknown[];
  }>(
    "/search?" + new URLSearchParams({ q, source }),
    { signal },
    90000,
    await catalogConnection(),
  );
  return data.tracks.map((t) => trackSchema.parse(t));
}
export async function resolveLink(url: string) {
  if (androidCatalog()) return resolveNative(url);
  const data = await api<{
    track: unknown;
  }>(
    "/resolve",
    { method: "POST", body: JSON.stringify({ url }) },
    90000,
    await catalogConnection(),
  );
  return trackSchema.parse(data.track);
}
export async function streamUrl(track: Track, preload = false): Promise<string> {
  if (androidCatalog() && track.source !== "local")
    return nativeQueueUrl(track);
  const connection =
    track.source === "local" ? config() : await catalogConnection();
  const { url } = connection;
  const data = await api<{
    path: string;
  }>(
    track.source === "local" ? "/prepare" : "/stream",
    { method: "POST", body: JSON.stringify({ track, preload }) },
    240000,
    connection,
  );
  return `${url}${data.path}`;
}
export async function downloadTrack(track: Track) {
  if (track.source === "spotify")
    throw Error(tr("Сначала найди доступную запись на YouTube/SoundCloud"));
  if (await db.media.get(track.id)) {
    await saveTrack(track);
    return;
  }
  let url: string;
  if (androidCatalog() && track.source !== "local")
    url = await prepareNative(track);
  else {
    const connection = await catalogConnection();
    const result = await api<{
      path: string;
    }>(
      "/prepare",
      { method: "POST", body: JSON.stringify({ track }) },
      240000,
      connection,
    );
    url = connection.url + result.path;
  }
  const res = await fetch(
    url.startsWith("file:") ? Capacitor.convertFileSrc(url) : url,
    { signal: AbortSignal.timeout(240000) },
  );
  if (!res.ok) throw new Error(tr("Не удалось сохранить аудио"));
  const blob = await res.blob();
  await persistMedia(track.id, blob, true);
  await saveTrack(track);
}
let syncing: Promise<void> | undefined;
export function syncLibrary(
  progress: (s: string) => void = () => {},
): Promise<void> {
  if (syncing) return syncing;
  syncing = performSync(progress).finally(() => {
    syncing = undefined;
  });
  return syncing;
}
async function performSync(progress: (s: string) => void) {
  const connection = config();
  const unchanged = () => {
    const current = useSettings.getState();
    return (
      current.serverUrl.replace(/\/$/, "") === connection.url &&
      current.token === connection.token
    );
  };
  const guard = () => {
    if (!unchanged())
      throw new Error(
        tr(
          "Подключение изменилось. Повтори синхронизацию с выбранным сервером.",
        ),
      );
  };
  try {
    const { url, token } = connection;
    progress(tr("Отправляем аудиофайлы\u2026"));
    const ids = await db.media.toCollection().primaryKeys();
    for (const id of ids) {
      const m = await db.media.get(id);
      if (!m) continue;
      const track = await db.tracks.get(m.id);
      if (m.uploaded || !track || track.deleted || track.source !== "local")
        continue;
      const res = await fetch(`${url}/api/media/${encodeURIComponent(m.id)}`, {
        method: "PUT",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/octet-stream",
        },
        body: m.blob,
        signal: AbortSignal.timeout(240000),
      });
      if (!res.ok)
        throw new Error(
          tr("Не удалось отправить \u00AB{0}\u00BB", { "0": track.title }),
        );
      guard();
      await db.media.update(m.id, { uploaded: true });
    }
    progress(tr("Объединяем библиотеку\u2026"));
    for (let attempt = 0; attempt < 4; attempt++) {
      guard();
      const remote = await api<{
        revision: number;
        library: unknown;
      }>("/library", {}, 30000, connection);
      const merged = mergeSnapshots(
        await snapshot(),
        snapshotSchema.parse(remote.library),
      );
      try {
        guard();
        await api(
          "/library",
          {
            method: "PUT",
            headers: { "If-Match": String(remote.revision) },
            body: JSON.stringify(merged),
          },
          30000,
          connection,
        );
        guard();
        await applySnapshot(merged);
        useSettings.getState().set({ lastSync: Date.now(), syncError: "" });
        return;
      } catch (e) {
        if (
          !(e instanceof Error) ||
          !e.message.includes(tr("Конфликт")) ||
          attempt === 3
        )
          throw e;
      }
    }
  } catch (error) {
    if (unchanged())
      useSettings.getState().set({
        syncError:
          error instanceof Error
            ? error.message
            : tr("Не удалось синхронизировать"),
      });
    throw error;
  }
}
const warmed = new Map<string, number>();
let warming = 0;
export async function warmTrack(track: Track) {
  if (
    track.source === "local" ||
    track.source === "spotify" ||
    !navigator.onLine ||
    warming >= 2 ||
    Date.now() - (warmed.get(track.id) || 0) < 30000
  )
    return;
  warmed.set(track.id, Date.now());
  while (warmed.size > 100) warmed.delete(warmed.keys().next().value!);
  warming++;
  try {
    if (await db.media.get(track.id)) return;
    if (androidCatalog()) await warmNative(track);
    else await (await import("./preload")).prebuffer(track);
  } catch {
    warmed.delete(track.id);
  } finally {
    warming--;
  }
}
