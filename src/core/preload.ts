import type HlsType from "hls.js";
import { hlsEngine } from "./hls-engine";
import type { Track } from "./model";
import { streamUrl } from "./api";

export type BufferedAudio = {
  id: string;
  element: HTMLAudioElement;
  hls?: HlsType;
  at: number;
};
const buffers = new Map<string, BufferedAudio>();
const pending = new Map<string, Promise<void>>();
let quietUntil = 0;
export function disposeBuffered(value: BufferedAudio) {
  value.hls?.destroy();
  value.element.pause();
  value.element.removeAttribute("src");
  value.element.load();
}
export async function prebuffer(track: Track) {
  const connection = (
    navigator as Navigator & {
      connection?: { saveData?: boolean; effectiveType?: string };
    }
  ).connection;
  if (
    typeof Audio === "undefined" ||
    Date.now() < quietUntil ||
    connection?.saveData ||
    /(^|-)2g/.test(connection?.effectiveType || "")
  )
    return;
  const old = buffers.get(track.id);
  if (old && Date.now() - old.at < 90000) return;
  if (old) {
    disposeBuffered(old);
    buffers.delete(track.id);
  }
  if (pending.has(track.id)) return pending.get(track.id);
  // One speculative extraction at a time leaves capacity for a click.
  if (pending.size >= 1) {
    await Promise.allSettled([...pending.values()]);
    return prebuffer(track);
  }
  const work = (async () => {
    const url = await streamUrl(track, true);
    if (Date.now() < quietUntil) return;
    const Hls = url.includes("format=hls") ? await hlsEngine() : null;
    if (Date.now() < quietUntil) return;
    const element = new Audio();
    element.crossOrigin = "anonymous";
    element.preload = "auto";
    element.volume = 0;
    const entry: BufferedAudio = { id: track.id, element, at: Date.now() };
    if (Hls && Hls.isSupported()) {
      entry.hls = new Hls({
        enableWorker: true,
        maxBufferLength: 4,
        maxMaxBufferLength: 6,
        maxBufferSize: 768 * 1024,
      });
      entry.hls.on(Hls.Events.ERROR, (_e, data) => {
        if (data.fatal && buffers.get(track.id) === entry) {
          buffers.delete(track.id);
          disposeBuffered(entry);
        }
      });
      entry.hls.loadSource(url);
      entry.hls.attachMedia(element);
    } else element.src = url;
    buffers.set(track.id, entry);
    while (buffers.size > 3) {
      const first = buffers.keys().next().value!;
      disposeBuffered(buffers.get(first)!);
      buffers.delete(first);
    }
  })().finally(() => pending.delete(track.id));
  pending.set(track.id, work);
  return work;
}
export function takeBuffered(id: string) {
  quietUntil = Date.now() + 5000;
  for (const [key, value] of buffers)
    if (key !== id) {
      // Stop speculative traffic as soon as the user chooses a different track.
      disposeBuffered(value);
      buffers.delete(key);
    }
  const selected = buffers.get(id);
  buffers.delete(id);
  if (selected && Date.now() - selected.at > 90000) {
    disposeBuffered(selected);
    return;
  }
  if (selected?.hls) {
    selected.hls.config.maxBufferLength = 30;
    selected.hls.config.maxMaxBufferLength = 45;
    selected.hls.config.maxBufferSize = 12 * 1024 * 1024;
    selected.hls.startLoad(-1);
  }
  return selected;
}
