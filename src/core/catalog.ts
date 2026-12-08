import { tr } from "./i18n";
import { Capacitor, registerPlugin } from "@capacitor/core";
import { normalizeProviderUrl, trackSchema, type Track } from "./model";
import { useSettings } from "./settings";
interface CatalogPlugin {
  setSystemSurface(options: { color: string }): Promise<void>;
  warm(options: { url: string }): Promise<void>;
  getPalette(options: { dark: boolean }): Promise<{
    colors: Record<string, string>;
  }>;
  playlist(options: {
    url: string;
    offset: number;
    requestId: string;
  }): Promise<{
    data: string;
  }>;
  search(options: {
    query: string;
    source: string;
    requestId: string;
  }): Promise<{
    data: string;
  }>;
  resolve(options: { url: string; requestId: string }): Promise<{
    data: string;
  }>;
  prepare(options: { url: string }): Promise<{
    uri: string;
  }>;
  cancel(options: { requestId: string }): Promise<void>;
}
const native = registerPlugin<CatalogPlugin>("PoleCatalog");
export function setSystemSurface(color: string) {
  return native.setSystemSurface({ color });
}
export const androidCatalog = () => Capacitor.getPlatform() === "android";
type Connection = {
  serverUrl: string;
  token: string;
};
function desktop() {
  return typeof window !== "undefined"
    ? (
        window as unknown as {
          poleDesktop?: {
            bootstrap(): Promise<Connection>;
          };
        }
      ).poleDesktop
    : undefined;
}
export function hasBuiltInCatalog() {
  return androidCatalog() || !!desktop();
}
let bootstrap: Promise<Connection> | undefined;
export async function catalogConnection() {
  const host = desktop();
  // Listening always uses the bundled desktop provider, even when an optional
  // synchronization server is selected in settings.
  const connection = host
    ? await (bootstrap ||= host.bootstrap().catch((error) => {
        bootstrap = undefined;
        throw error;
      }))
    : useSettings.getState();
  if (!connection.serverUrl || !connection.token)
    throw new Error(
      tr(
        "Для поиска без настройки установи приложение Поле для Android или компьютера.",
      ),
    );
  return {
    url: connection.serverUrl.replace(/\/$/, ""),
    token: connection.token,
  };
}
export async function catalogTrack(
  info: Record<string, any>,
  source?: string,
): Promise<Track> {
  const raw =
    info.webpage_url ||
    info.original_url ||
    (source === "youtube"
      ? `https://www.youtube.com/watch?v=${info.id}`
      : info.url);
  const ref = normalizeProviderUrl(raw);
  if (!ref) throw new Error(tr("Источник вернул неподдерживаемую ссылку"));
  ref.url = ref.url.replace(/\/$/, "");
  const id =
    ref.source === "youtube"
      ? `youtube_${new URL(ref.url).searchParams.get("v")}`
      : "soundcloud_" +
        Array.from(
          new Uint8Array(
            await crypto.subtle.digest(
              "SHA-256",
              new TextEncoder().encode(ref.url),
            ),
          ),
        )
          .map((n) => n.toString(16).padStart(2, "0"))
          .join("")
          .slice(0, 32);
  const artwork =
    info.thumbnail ||
    info.thumbnails
      ?.filter((t: { url?: string }) => t.url?.startsWith("https://"))
      .at(-1)?.url;
  const now = Date.now();
  return trackSchema.parse({
    id,
    source: ref.source,
    sourceUrl: ref.url,
    title: String(info.track || info.title || tr("Без названия")).slice(0, 500),
    artist: String(
      info.artist ||
        info.uploader ||
        info.channel ||
        tr("Неизвестный исполнитель"),
    ).slice(0, 500),
    album: String(info.album || "").slice(0, 500),
    genre: String(info.genre || "").slice(0, 200),
    duration: Math.max(0, Number(info.duration) || 0),
    artwork: artwork?.startsWith("https://") ? artwork : undefined,
    liked: false,
    addedAt: now,
    updatedAt: now,
    deleted: false,
  });
}
export async function searchNative(
  query: string,
  source: "youtube" | "soundcloud",
  signal?: AbortSignal,
) {
  signal?.throwIfAborted();
  const requestId = crypto.randomUUID();
  const cancel = () => {
    void native.cancel({ requestId }).catch(() => {});
  };
  signal?.addEventListener("abort", cancel, { once: true });
  try {
    const result = await native.search({ query, source, requestId });
    signal?.throwIfAborted();
    const data = JSON.parse(result.data);
    const tracks = await Promise.allSettled(
      (data.entries || [])
        .filter(Boolean)
        .map((item: Record<string, any>) => catalogTrack(item, source)),
    );
    return tracks.flatMap((t) =>
      t.status === "fulfilled" ? [t.value as Track] : [],
    );
  } finally {
    signal?.removeEventListener("abort", cancel);
  }
}
export async function resolveNative(url: string) {
  const ref = normalizeProviderUrl(url);
  if (!ref) throw new Error(tr("Нужна ссылка YouTube или SoundCloud"));
  const result = await native.resolve({
    url: ref.url,
    requestId: crypto.randomUUID(),
  });
  return catalogTrack(JSON.parse(result.data), ref.source);
}
export async function prepareNative(track: Track) {
  if (!track.sourceUrl) throw new Error(tr("У трека нет ссылки на источник"));
  return (await native.prepare({ url: track.sourceUrl })).uri;
}
export function nativeQueueUrl(track: Track) {
  if (!track.sourceUrl || !normalizeProviderUrl(track.sourceUrl)) return "";
  return `pole://audio?url=${encodeURIComponent(track.sourceUrl)}`;
}
export async function playlistNative(
  url: string,
  offset: number,
  signal?: AbortSignal,
) {
  signal?.throwIfAborted();
  const requestId = crypto.randomUUID();
  const cancel = () => {
    void native.cancel({ requestId }).catch(() => {});
  };
  signal?.addEventListener("abort", cancel, { once: true });
  try {
    const result = await native.playlist({ url, offset, requestId });
    signal?.throwIfAborted();
    return JSON.parse(result.data);
  } finally {
    signal?.removeEventListener("abort", cancel);
  }
}
export function systemPalette(dark: boolean) {
  return native.getPalette({ dark });
}
export function warmNative(track: Track) {
  return native.warm({ url: track.sourceUrl! });
}
