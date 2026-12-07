import { tr } from "./i18n";
import Hls from "hls.js";
import { addListening, type ListeningDay } from "./recap";
import { androidCatalog, nativeQueueUrl } from "./catalog";
import { create } from "zustand";
import {
  Capacitor,
  registerPlugin,
  type PluginListenerHandle,
} from "@capacitor/core";
import { App as NativeApp } from "@capacitor/app";
import { db, recordPlay, persistMedia } from "./db";
import { type Track, shuffled, trackSchema } from "./model";
import { streamUrl, api, warmTrack } from "./api";
import { useSettings, EQ_FREQUENCIES } from "./settings";
import { notify } from "./ui";
interface NativeSong {
  id: string;
  url: string;
  title: string;
  artist: string;
  artwork?: string;
  genre?: string;
}
interface NativeState {
  buffering?: boolean;
  trackIds?: string[];
  index: number;
  position: number;
  duration: number;
  playing: boolean;
  error?: string;
}
interface NativeAudioPlugin {
  getListening(): Promise<{
    records: ListeningDay[];
  }>;
  setQueue(o: {
    tracks: NativeSong[];
    index: number;
    position: number;
    repeat: string;
  }): Promise<void>;
  play(): Promise<void>;
  pause(): Promise<void>;
  stop(): Promise<void>;
  seek(o: { position: number }): Promise<void>;
  next(): Promise<void>;
  previous(): Promise<void>;
  setVolume(o: { volume: number }): Promise<void>;
  setRepeat(o: { repeat: string }): Promise<void>;
  setSleep(o: { seconds: number }): Promise<void>;
  getState(): Promise<NativeState>;
  addListener(
    event: "state",
    fn: (s: NativeState) => void,
  ): Promise<PluginListenerHandle>;
}
const NativeAudio = registerPlugin<NativeAudioPlugin>("PoleAudio");
export const isNative = Capacitor.isNativePlatform();
interface PlayerState {
  queue: Track[];
  index: number;
  playing: boolean;
  busy: boolean;
  position: number;
  duration: number;
  error: string | null;
  sleepAt: number | null;
  queueOpen: boolean;
  expanded: boolean;
  set: (s: Partial<Omit<PlayerState, "set">>) => void;
}
function restoreQueue() {
  try {
    const saved = JSON.parse(localStorage.getItem("pole-queue") || "{}");
    const queue = (saved.queue || [])
      .slice(0, 500)
      .map((t: unknown) => trackSchema.parse(t));
    return {
      queue,
      index: Math.max(0, Math.min(saved.index || 0, queue.length - 1)),
      position: Math.max(0, Number(saved.position) || 0),
    };
  } catch {
    return { queue: [], index: 0, position: 0 };
  }
}
export const usePlayer = create<PlayerState>((set) => ({
  ...restoreQueue(),
  playing: false,
  busy: false,
  duration: 0,
  error: null,
  sleepAt: null,
  queueOpen: false,
  expanded: false,
  set,
}));
export const audio = typeof Audio !== "undefined" ? new Audio() : null;
let hls: Hls | undefined;
let generation = 0;
let objectUrl: string | undefined;
let loadedId: string | undefined;
let sleepTimer: ReturnType<typeof setTimeout> | undefined;
let context: AudioContext | undefined;
let bands: BiquadFilterNode[] = [];
let gain: GainNode | undefined;
let nativeReady = false;
let nativeInitializing: Promise<void> | undefined;
let nativeLoading = false;
const state = () => usePlayer.getState();
const patch = (v: Partial<PlayerState>) => state().set(v);
export function currentTrack() {
  return state().queue[state().index];
}
function errorMessage(e: unknown) {
  return e instanceof Error ? e.message : tr("Не удалось воспроизвести трек");
}
function persistQueue() {
  const s = state();
  try {
    localStorage.setItem(
      "pole-queue",
      JSON.stringify({
        queue: s.queue.slice(0, 500),
        index: s.index,
        position: s.position,
      }),
    );
  } catch {
    /* Storage may be full; audio remains usable. */
  }
}
function mediaSession(track: Track) {
  if (isNative || !("mediaSession" in navigator)) return;
  navigator.mediaSession.metadata = new MediaMetadata({
    title: track.title,
    artist: track.artist,
    album: track.album,
    artwork: track.artwork ? [{ src: track.artwork }] : [],
  });
}
async function resolveAudio(track: Track): Promise<string> {
  if (track.source === "spotify")
    throw Error(
      tr(
        "Запись ещё не найдена на YouTube/SoundCloud. Открой оригинал Spotify из меню трека.",
      ),
    );
  const media = await db.media.get(track.id);
  if (media) {
    if (isNative) {
      if (media.nativeUri) return media.nativeUri;
      return (await persistMedia(track.id, media.blob, media.uploaded))!;
    }
    objectUrl = URL.createObjectURL(media.blob);
    return objectUrl;
  }
  return streamUrl(track);
}
async function load(index: number, startAt = 0) {
  const s = state();
  const track = s.queue[index];
  if (!track) return;
  const ticket = ++generation;
  if (isNative) nativeLoading = true;
  patch({
    index,
    busy: true,
    error: null,
    playing: false,
    position: startAt,
    duration: track.duration,
  });
  persistQueue();
  try {
    if (!isNative) {
      audio?.pause();
      hls?.destroy();
      hls = undefined;
    } else if (nativeReady) await NativeAudio.pause();
    if (objectUrl) {
      URL.revokeObjectURL(objectUrl);
      objectUrl = undefined;
    }
    const url = await resolveAudio(track);
    if (ticket !== generation) return;
    if (isNative) {
      await initNative();
      let tracks: NativeSong[] = [];
      let nativeIndex = index;
      const remote: Track[] = [];
      const media = await db.media.bulkGet(s.queue.map((t) => t.id));
      for (let i = 0; i < s.queue.length; i++) {
        const t = s.queue[i];
        const m = media[i];
        let uri = m?.nativeUri;
        if (m && !uri) uri = await persistMedia(t.id, m.blob, m.uploaded);
        if (
          !uri &&
          i !== index &&
          androidCatalog() &&
          navigator.onLine &&
          t.source !== "local"
        )
          uri = nativeQueueUrl(t);
        if (!uri && i !== index) remote.push(t);
        tracks.push({
          id: t.id,
          url: i === index ? url : uri || "",
          title: t.title,
          artist: t.artist,
          artwork: t.artwork,
          genre: t.genre,
        });
      }
      if (remote.length) {
        try {
          if (!navigator.onLine) throw new Error(tr("Нет сети"));
          const result = await api<{
            paths: Record<string, string>;
          }>(
            "/tickets",
            { method: "POST", body: JSON.stringify({ tracks: remote }) },
            5000,
          );
          const base = useSettings.getState().serverUrl.replace(/\/$/, "");
          for (const t of tracks) if (!t.url) t.url = base + result.paths[t.id];
        } catch {
          if (ticket !== generation) return;
          const available = tracks.flatMap((song, i) => (song.url ? [i] : []));
          tracks = available.map((i) => tracks[i]);
          nativeIndex = available.indexOf(index);
          patch({
            queue: available.map((i) => s.queue[i]),
            index: nativeIndex,
          });
          notify(
            tr("Часть треков недоступна. В очереди осталась доступная музыка."),
          );
        }
      }
      if (ticket !== generation) return;
      await NativeAudio.setQueue({
        tracks,
        index: nativeIndex,
        position: startAt,
        repeat: useSettings.getState().repeat,
      });
      await NativeAudio.setVolume({ volume: useSettings.getState().volume });
    } else if (audio) {
      if (url.includes("format=hls") && Hls.isSupported()) {
        hls = new Hls({ enableWorker: false, maxBufferLength: 30 });
        hls.on(Hls.Events.ERROR, (_event, data) => {
          if (data.fatal && ticket === generation) {
            hls?.destroy();
            hls = undefined;
            loadedId = undefined;
            patch({
              busy: false,
              playing: false,
              error: tr("Поток прерван. Запусти трек ещё раз."),
            });
          }
        });
        hls.loadSource(url);
        hls.attachMedia(audio);
      } else audio.src = url;
      audio.volume = useSettings.getState().volume;
      if (startAt > 0) audio.currentTime = startAt;
      await context?.resume();
      await audio.play();
    }
    if (ticket !== generation) return;
    loadedId = track.id;
    const upcoming = state().queue[index + 1];
    if (upcoming && !isNative) void warmTrack(upcoming);
    patch({ playing: !isNative, busy: isNative });
    mediaSession(track);
    await recordPlay(track.id);
    persistQueue();
  } catch (e) {
    if (ticket === generation)
      patch({ busy: false, playing: false, error: errorMessage(e) });
  } finally {
    if (ticket === generation) nativeLoading = false;
  }
}
async function acceptNativeState(s: NativeState) {
  if (nativeLoading) return;
  if (s.trackIds?.length) {
    const existing = state().queue;
    if (s.trackIds.join("|") !== existing.map((t) => t.id).join("|")) {
      const saved = await db.tracks.bulkGet(s.trackIds);
      // Keep the native and visible indices aligned; never drop a queue entry.
      const queue = saved.map(
        (t, i) => t || existing.find((x) => x.id === s.trackIds![i]),
      );
      if (queue.some((t) => !t)) return;
      patch({ queue: queue as Track[] });
    }
  } else if (s.trackIds) {
    // An idle service must not erase the persisted queue after a cold start.
    loadedId = undefined;
    patch({ playing: false });
    return;
  }
  const previous = currentTrack()?.id;
  patch({
    index: s.index,
    position: s.position,
    duration: s.duration,
    playing: s.playing,
    busy: !!s.buffering,
    error: s.error || null,
    ...(s.error ? { busy: false } : {}),
  });
  const track = currentTrack();
  const upcoming = state().queue[s.index + 1];
  if (s.playing && upcoming) void warmTrack(upcoming);
  if (s.error) loadedId = undefined;
  else if (track) loadedId = track.id;
  if (track && previous !== track.id) await recordPlay(track.id);
  persistQueue();
}
export async function restoreNativePlayer() {
  if (!isNative) return;
  await initNative();
  await acceptNativeState(await NativeAudio.getState());
  await importNativeListening();
}
async function initializeNativeListeners() {
  await NativeAudio.addListener("state", (s) => {
    acceptNativeState(s).catch(() => {});
  });
  await NativeApp.addListener("appStateChange", async (event) => {
    if (event.isActive) {
      try {
        await acceptNativeState(await NativeAudio.getState());
        await importNativeListening();
      } catch {
        /* A stopped native service is resumed when play is requested. */
      }
    }
  });
  nativeReady = true;
}
async function initNative() {
  if (nativeReady) return;
  nativeInitializing ??= initializeNativeListeners().catch((error) => {
    nativeInitializing = undefined;
    throw error;
  });
  await nativeInitializing;
}
export async function playQueue(tracks: Track[], index = 0) {
  if (!tracks.length) return;
  if (tracks.every((t) => t.source === "spotify")) {
    patch({
      error: tr(
        "Для этих записей пока есть только ссылки Spotify. Найди доступные версии при импорте.",
      ),
    });
    return;
  }
  const selected =
    tracks[index]?.source === "spotify"
      ? tracks.find((t) => t.source !== "spotify")?.id
      : tracks[index]?.id;
  let queue = tracks.filter((t) => t.source !== "spotify");
  index = Math.max(
    0,
    queue.findIndex((t) => t.id === selected),
  );
  if (useSettings.getState().shuffle) {
    const first = queue[index];
    queue = [first, ...shuffled(queue.filter((_, i) => i !== index))];
    index = 0;
  }
  patch({ queue });
  await load(index);
}
export async function togglePlay() {
  if (state().busy) {
    stop();
    return;
  }
  if (state().playing) {
    pause();
    return;
  }
  if (!currentTrack()) return;
  if (loadedId !== currentTrack()?.id) {
    await load(state().index, state().position);
    return;
  }
  try {
    if (isNative) await NativeAudio.play();
    else {
      await context?.resume();
      await audio?.play();
    }
    patch({ playing: true, error: null });
  } catch (e) {
    patch({ error: errorMessage(e), playing: false });
  }
}
export function pause() {
  if (isNative)
    NativeAudio.pause().catch((e) => patch({ error: errorMessage(e) }));
  else audio?.pause();
  patch({ playing: false });
  persistQueue();
}
export function stop() {
  generation++;
  nativeLoading = false;
  hls?.destroy();
  hls = undefined;
  pause();
  loadedId = undefined;
  if (isNative && nativeReady)
    NativeAudio.stop().catch((e) => patch({ error: errorMessage(e) }));
  if ("mediaSession" in navigator) {
    navigator.mediaSession.metadata = null;
    navigator.mediaSession.playbackState = "none";
  }
  if (audio) {
    audio.removeAttribute("src");
    audio.load();
  }
  if (objectUrl) {
    URL.revokeObjectURL(objectUrl);
    objectUrl = undefined;
  }
  patch({ position: 0, busy: false });
}
export async function next() {
  const s = state();
  if (!s.queue.length) return;
  if (isNative && loadedId) {
    await NativeAudio.next();
    return;
  }
  if (s.index + 1 < s.queue.length) await load(s.index + 1);
  else if (useSettings.getState().repeat === "all") await load(0);
  else {
    pause();
    patch({ position: 0 });
    loadedId = undefined;
  }
}
export async function previous() {
  if (state().position > 3) {
    seek(0);
    return;
  }
  if (isNative && loadedId) {
    await NativeAudio.previous();
    return;
  }
  await load(Math.max(0, state().index - 1));
}
export function seek(position: number) {
  const value = Math.max(0, Math.min(position, state().duration || Infinity));
  if (isNative)
    NativeAudio.seek({ position: value }).catch((e) =>
      patch({ error: errorMessage(e) }),
    );
  else if (audio && loadedId) audio.currentTime = value;
  patch({ position: value });
  persistQueue();
}
export async function jumpTo(index: number) {
  await load(index);
}
export async function addToQueue(track: Track, nextUp = false) {
  if (track.source === "spotify")
    throw Error(tr("Для этого трека ещё не найдена доступная запись"));
  const queue = [...state().queue];
  if (nextUp) queue.splice(state().index + 1, 0, track);
  else queue.push(track);
  patch({ queue });
  persistQueue();
  if (isNative && loadedId) await refreshNativeQueue();
}
async function refreshNativeQueue() {
  const wasPlaying = state().playing;
  await load(state().index, state().position);
  if (!wasPlaying) pause();
}
export async function removeFromQueue(index: number) {
  const s = state();
  const queue = s.queue.filter((_, i) => i !== index);
  if (!queue.length) {
    stop();
    patch({ queue: [], index: 0 });
  } else if (index === s.index) {
    patch({ queue });
    await load(Math.min(index, queue.length - 1));
  } else {
    patch({ queue, index: index < s.index ? s.index - 1 : s.index });
    if (isNative && loadedId) await refreshNativeQueue();
  }
  persistQueue();
}
export async function removeTrackFromQueue(id: string) {
  const indices = state()
    .queue.flatMap((t, i) => (t.id === id ? [i] : []))
    .reverse();
  for (const i of indices) await removeFromQueue(i);
}
export async function moveInQueue(from: number, to: number) {
  const s = state();
  if (to < 0 || to >= s.queue.length) return;
  const indexed = s.queue.map((track, i) => ({ track, i }));
  const [item] = indexed.splice(from, 1);
  indexed.splice(to, 0, item);
  patch({
    queue: indexed.map((x) => x.track),
    index: indexed.findIndex((x) => x.i === s.index),
  });
  persistQueue();
  if (isNative && loadedId) await refreshNativeQueue();
}
export function clearQueue() {
  stop();
  patch({ queue: [], index: 0, duration: 0 });
  persistQueue();
}
export function setVolume(volume: number) {
  useSettings.getState().set({ volume });
  if (audio) audio.volume = volume;
  if (isNative) NativeAudio.setVolume({ volume }).catch(() => {});
}
export async function toggleShuffle() {
  const enabled = !useSettings.getState().shuffle;
  useSettings.getState().set({ shuffle: enabled });
  if (enabled) {
    const s = state();
    patch({
      queue: [
        ...s.queue.slice(0, s.index + 1),
        ...shuffled(s.queue.slice(s.index + 1)),
      ],
    });
    persistQueue();
    if (isNative && loadedId) await refreshNativeQueue();
  }
}
export function cycleRepeat() {
  const current = useSettings.getState().repeat;
  const repeat = current === "off" ? "all" : current === "all" ? "one" : "off";
  useSettings.getState().set({ repeat });
  if (isNative) NativeAudio.setRepeat({ repeat }).catch(() => {});
}
export function setSleep(minutes: number) {
  clearTimeout(sleepTimer);
  const seconds = minutes * 60;
  patch({ sleepAt: seconds ? Date.now() + seconds * 1000 : null });
  if (isNative) NativeAudio.setSleep({ seconds }).catch(() => {});
  if (seconds)
    sleepTimer = setTimeout(() => {
      pause();
      patch({ sleepAt: null });
    }, seconds * 1000);
}
export async function applyEqualizer() {
  if (isNative || !audio) return;
  const s = useSettings.getState();
  if (!context) {
    context = new AudioContext();
    const source = context.createMediaElementSource(audio);
    gain = context.createGain();
    bands = EQ_FREQUENCIES.map((f) => {
      const node = context!.createBiquadFilter();
      node.type = "peaking";
      node.frequency.value = f;
      node.Q.value = 1;
      return node;
    });
    source.connect(gain);
    gain.connect(bands[0]);
    bands.forEach((b, i) => b.connect(bands[i + 1] || context!.destination));
  }
  const values = s.eqEnabled ? s.eq : Array(10).fill(0);
  gain!.gain.value = 10 ** (-Math.max(0, ...values) / 20);
  bands.forEach((b, i) =>
    b.gain.setTargetAtTime(values[i], context!.currentTime, 0.03),
  );
  await context.resume();
}
if (audio) {
  audio.crossOrigin = "anonymous";
  audio.preload = "auto";
  audio.addEventListener("timeupdate", () => {
    patch({ position: audio.currentTime });
    if (
      "mediaSession" in navigator &&
      Number.isFinite(audio.duration) &&
      audio.duration > 0
    )
      try {
        navigator.mediaSession.setPositionState({
          duration: audio.duration,
          position: Math.min(audio.currentTime, audio.duration),
          playbackRate: 1,
        });
      } catch {}
  });
  audio.addEventListener("durationchange", () => {
    if (Number.isFinite(audio.duration)) patch({ duration: audio.duration });
  });
  audio.addEventListener("playing", () => {
    patch({ playing: true, busy: false });
    if ("mediaSession" in navigator)
      navigator.mediaSession.playbackState = "playing";
  });
  audio.addEventListener("pause", () => {
    patch({ playing: false });
    if ("mediaSession" in navigator)
      navigator.mediaSession.playbackState = "paused";
  });
  audio.addEventListener("waiting", () => {
    if (!audio.paused) patch({ busy: true });
  });
  audio.addEventListener("ended", () => {
    if (useSettings.getState().repeat === "one") {
      audio.currentTime = 0;
      audio.play().catch((e) => patch({ error: errorMessage(e) }));
    } else next();
  });
  audio.addEventListener("error", () => {
    if (audio.src)
      patch({
        error: tr(
          "Не удалось прочитать аудио. Проверь соединение или формат файла и попробуй ещё раз.",
        ),
        playing: false,
        busy: false,
      });
    loadedId = undefined;
  });
}
if ("mediaSession" in navigator && !isNative) {
  for (const [action, fn] of Object.entries({
    play: () => togglePlay(),
    pause: () => pause(),
    previoustrack: () => previous(),
    nexttrack: () => next(),
    seekto: (d: MediaSessionActionDetails) => seek(d.seekTime || 0),
    seekbackward: () => seek(state().position - 10),
    seekforward: () => seek(state().position + 10),
  }))
    try {
      navigator.mediaSession.setActionHandler(action as MediaSessionAction, fn);
    } catch {}
}
setInterval(persistQueue, 10000);
window.addEventListener("pagehide", persistQueue);
export async function importNativeListening() {
  if (!androidCatalog()) return;
  const { records } = await NativeAudio.getListening();
  await db.transaction("rw", db.listening, async () => {
    for (const row of records) {
      if (
        !/^\d{4}-\d{2}-\d{2}$/.test(row.date) ||
        row.key !== `${row.date}:${row.trackId}` ||
        !Number.isFinite(row.seconds) ||
        row.seconds < 0 ||
        !Number.isFinite(row.plays) ||
        row.plays < 0
      )
        continue;
      const old = await db.listening.get(row.key);
      if (!old || row.seconds > old.seconds) await db.listening.put(row);
    }
  });
}
let listeningClock = performance.now(),
  listeningTrack = "",
  listeningPosition = 0,
  listeningStart = true,
  lastNativeStats = 0;
setInterval(() => {
  if (androidCatalog()) {
    if (
      typeof document !== "undefined" &&
      document.visibilityState === "visible" &&
      Date.now() - lastNativeStats > 30000
    ) {
      lastNativeStats = Date.now();
      void importNativeListening().catch(() => {});
    }
    return;
  }
  const now = performance.now(),
    elapsed = (now - listeningClock) / 1000;
  listeningClock = now;
  const track = currentTrack(),
    s = state();
  const advanced =
    track?.id === listeningTrack ? s.position - listeningPosition : s.position;
  if (track?.id !== listeningTrack || advanced < -1) listeningStart = true;
  if (
    track &&
    s.playing &&
    !s.busy &&
    elapsed <= 6 &&
    advanced > 0 &&
    advanced <= elapsed + 1
  ) {
    void addListening(track, Math.min(elapsed, advanced), listeningStart).catch(
      () => {},
    );
    listeningStart = false;
  }
  if (track && s.playing) listeningTrack = track.id;
  listeningPosition = s.position;
}, 2000);
