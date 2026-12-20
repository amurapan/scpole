import { sampleFor } from "./sampler";
import { roomStream } from "./room-stream";
import { type SoundEffects, SoundGraph } from "./sound";
import pitchWorkletUrl from "./pitch-worklet.js?url&no-inline";
import { takeBuffered, disposeBuffered } from "./preload";
import { beginPlayback, playbackStage } from "./playback-metrics";
import { rememberJourney } from "./journey";
import { radioTracks, useTaste } from "./radio";
import { tr } from "./i18n";
import type HlsType from "hls.js";
import { hlsEngine } from "./hls-engine";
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
  effects?: SoundEffects;
  id: string;
  url: string;
  title: string;
  artist: string;
  artwork?: string;
  genre?: string;
}
interface NativeState {
  tracks?: unknown[];
  buffering?: boolean;
  trackIds?: string[];
  index: number;
  position: number;
  duration: number;
  playing: boolean;
  error?: string;
}
interface NativeAudioPlugin {
  configureScrobbling(options: {
    listenbrainz: boolean;
    lastfm: boolean;
  }): Promise<void>;
  getScrobbles(): Promise<{
    records: import("./integrations").PendingListen[];
  }>;
  acknowledgeScrobbles(options: { ids: string[] }): Promise<void>;
  getAudioRoute(): Promise<{ name: string }>;
  setAudioProfiles(o: { profiles: Record<string, unknown> }): Promise<void>;
  configureDiscovery(o: {
    autoplay: boolean;
    avoidLive: boolean;
    blockedArtists: string[];
  }): Promise<void>;
  configureAudio(o: {
    eq: number[];
    eqEnabled: boolean;
    normalize: boolean;
    crossfade: number;
    defaultEffects: SoundEffects;
    trackId?: string;
    trackEffects: SoundEffects | null;
    rate: number;
    pitch: number;
    preamp: number;
    autoPreamp: boolean;
    reverb: number;
    room: number;
    spatial: number;
    bass: number;
  }): Promise<void>;
  getListening(): Promise<{
    records: ListeningDay[];
  }>;
  setQueue(o: {
    tracks: NativeSong[];
    index: number;
    position: number;
    repeat: string;
    previewSeconds?: number;
    requestedAt?: number;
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
export const NativeAudio = registerPlugin<NativeAudioPlugin>("PoleAudio");
export const isNative = Capacitor.isNativePlatform();
interface PlayerState {
  trackEffects: SoundEffects | null;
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
  trackEffects: null,
  playing: false,
  busy: false,
  duration: 0,
  error: null,
  sleepAt: null,
  queueOpen: false,
  expanded: false,
  set,
}));
export let audio = typeof Audio !== "undefined" ? new Audio() : null;
let hls: HlsType | undefined;
let generation = 0;
let objectUrl: string | undefined;
let loadedId: string | undefined;
let sleepTimer: ReturnType<typeof setTimeout> | undefined;
let context: AudioContext | undefined;
let bands: BiquadFilterNode[] = [];
let gain: GainNode | undefined;
const connectedAudio = new WeakSet<HTMLMediaElement>();
let effectsGraph: SoundGraph | undefined;
let pitchNode: AudioWorkletNode | undefined;
let pitchLoading: Promise<void> | undefined;
let normalGain: GainNode | undefined;
let analyser: AnalyserNode | undefined;
let normalTimer: ReturnType<typeof setInterval> | undefined;
let sleepFade: ReturnType<typeof setInterval> | undefined;
let nativeReady = false;
let nativeInitializing: Promise<void> | undefined;
let nativeLoading = false;
let previewQueue = false;
let previewLimit = 20;
const state = () => usePlayer.getState();
const patch = (v: Partial<PlayerState>) => state().set(v);
export function currentTrack() {
  return state().queue[state().index];
}
function errorMessage(e: unknown) {
  return e instanceof Error ? e.message : tr("Не удалось воспроизвести трек");
}
let persistTimer: ReturnType<typeof setTimeout> | undefined;
function persistQueue() {
  clearTimeout(persistTimer);
  persistTimer = setTimeout(flushQueue, 350);
}
function flushQueue() {
  const s = state();
  if (s.queue.length && s.queue.every((t) => sampleFor(t.id))) return;
  rememberJourney(s.queue, s.index, s.position);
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
  const sample = sampleFor(track.id);
  if (sample) {
    if (!isNative) return sample.audio;
    const stored = await db.media.get(track.id);
    if (stored?.nativeUri) return stored.nativeUri;
    const response = await fetch(sample.audio);
    if (!response.ok) throw Error(tr("Не удалось воспроизвести трек"));
    return (await persistMedia(track.id, await response.blob()))!;
  }
  const shared = roomStream(track);
  if (shared) return shared;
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
  const requestedAt = Date.now();
  const buffered = isNative ? undefined : takeBuffered(track.id);
  beginPlayback(track.id, track.source, !!buffered);
  clearPrepared();
  finishOverlap();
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
    const effects = (await db.tracks.get(track.id))?.effects;
    if (ticket !== generation) return;
    patch({ trackEffects: effects || null });
    if (!isNative) {
      audio?.pause();
      hls?.destroy();
      hls = undefined;
    } else if (nativeReady) await NativeAudio.pause();
    if (objectUrl) {
      URL.revokeObjectURL(objectUrl);
      objectUrl = undefined;
    }
    const url = buffered ? "" : await resolveAudio(track);
    const Hls =
      buffered?.hls || url.includes("format=hls") ? await hlsEngine() : null;
    playbackStage("resolved", track.id);
    if (ticket !== generation) {
      if (buffered) disposeBuffered(buffered);
      return;
    }
    if (isNative) {
      await initNative();
      let tracks: NativeSong[] = [];
      let nativeIndex = index;
      const remote: Track[] = [];
      const [media, savedTracks] = await Promise.all([
        db.media.bulkGet(s.queue.map((t) => t.id)),
        db.tracks.bulkGet(s.queue.map((t) => t.id)),
      ]);
      for (let i = 0; i < s.queue.length; i++) {
        const t = s.queue[i];
        const m = media[i];
        let uri = m?.nativeUri;
        if (!uri && sampleFor(t.id))
          uri = i === index ? url : await resolveAudio(t);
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
          effects: savedTracks[i]?.effects,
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
        requestedAt,
        tracks,
        index: nativeIndex,
        position: startAt,
        repeat: previewQueue ? "off" : useSettings.getState().repeat,
        previewSeconds: previewQueue ? previewLimit : 0,
      });
      await NativeAudio.setVolume({ volume: useSettings.getState().volume });
      await applyEqualizer();
      await NativeAudio.configureDiscovery({
        ...useTaste.getState(),
        autoplay: !previewQueue && useTaste.getState().autoplay,
      });
      if (useSettings.getState().sleepEnd)
        await NativeAudio.setSleep({ seconds: -1 });
    } else if (audio) {
      if (buffered) {
        audio.removeAttribute("src");
        audio.load();
        audio = buffered.element;
        hls = buffered.hls;
        bindAudio(audio);
        if (hls && Hls)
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
        if (context) await applyEqualizer();
      } else if (Hls && Hls.isSupported()) {
        hls = new Hls({ enableWorker: true, maxBufferLength: 30 });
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
      await applyEqualizer();

      if (startAt > 0) audio.currentTime = startAt;
      await context?.resume();
      await audio.play();
    }
    if (ticket !== generation) return;
    loadedId = track.id;
    const upcoming = state().queue[index + 1];
    if (upcoming && !isNative) {
      void warmTrack(upcoming);
      void prepareUpcoming(upcoming);
    }
    patch({ playing: !isNative, busy: isNative });
    mediaSession(track);
    if (!sampleFor(track.id)) await recordPlay(track.id);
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
        (t, i) =>
          t ||
          existing.find((x) => x.id === s.trackIds![i]) ||
          (s.tracks?.[i] && trackSchema.safeParse(s.tracks[i]).success
            ? trackSchema.parse(s.tracks[i])
            : undefined),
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
  if (s.playing && previous) playbackStage("audible", previous);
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
  if (track && previous !== track.id) {
    const effects = (await db.tracks.get(track.id))?.effects;
    patch({ trackEffects: effects || null });
    await applyEqualizer();
    if (!sampleFor(track.id)) await recordPlay(track.id);
    persistQueue();
  }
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
export async function playQueue(
  tracks: Track[],
  index = 0,
  preview: boolean | number = false,
) {
  if (!tracks.length) return;
  if (tracks.every((t) => t.source === "spotify")) {
    patch({
      error: tr(
        "Для этих записей пока есть только ссылки Spotify. Найди доступные версии при импорте.",
      ),
    });
    return;
  }
  previewQueue = !!preview;
  previewLimit =
    typeof preview === "number" ? Math.max(1, Math.min(60, preview)) : 20;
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
  const previousQueue = state();
  setTimeout(
    () =>
      rememberJourney(
        previousQueue.queue,
        previousQueue.index,
        previousQueue.position,
      ),
    0,
  );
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
  finishOverlap();
  if (isNative)
    NativeAudio.pause().catch((e) => patch({ error: errorMessage(e) }));
  else audio?.pause();
  patch({ playing: false });
  persistQueue();
}
export function stop() {
  clearPrepared();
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
  if (
    !isNative &&
    s.index === s.queue.length - 1 &&
    !sampleFor(s.queue[s.index]?.id) &&
    !previewQueue &&
    useTaste.getState().autoplay &&
    useSettings.getState().repeat === "off"
  ) {
    const ticket = generation;
    const additions = await radioTracks(s.queue[s.index], s.queue).catch(
      () => [],
    );
    if (ticket !== generation) return;
    if (additions.length) {
      patch({ queue: [...s.queue, ...additions] });
      await load(s.index + 1);
      return;
    }
  }
  if (isNative && loadedId) {
    await NativeAudio.next();
    return;
  }
  if (s.index + 1 < s.queue.length) {
    if (!(await adoptPrepared(0))) await load(s.index + 1);
  } else if (!previewQueue && useSettings.getState().repeat === "all")
    await load(0);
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
  finishOverlap();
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
  clearInterval(sleepFade);
  useSettings.getState().set({ sleepEnd: minutes === -1 });
  if (audio) audio.volume = useSettings.getState().volume;
  if (minutes === -1) {
    patch({ sleepAt: null });
    if (isNative) void NativeAudio.setSleep({ seconds: -1 });
    return;
  }
  const seconds = minutes * 60;
  patch({ sleepAt: seconds ? Date.now() + seconds * 1000 : null });
  if (isNative) NativeAudio.setSleep({ seconds }).catch(() => {});
  if (audio) audio.volume = useSettings.getState().volume;
  if (seconds && !isNative)
    sleepFade = setInterval(() => {
      const remaining = (state().sleepAt || 0) - Date.now();
      if (audio)
        audio.volume =
          useSettings.getState().volume *
          Math.max(0, Math.min(1, remaining / 15000));
    }, 250);
  if (seconds)
    sleepTimer = setTimeout(() => {
      pause();
      clearInterval(sleepFade);
      if (audio) audio.volume = useSettings.getState().volume;
      patch({ sleepAt: null });
    }, seconds * 1000);
}
// Landing sound previews survive the in-page transition, never a preference write.
type Audition = SoundEffects & {
  eq: number[];
  eqEnabled: boolean;
  preamp: number;
  autoPreamp: boolean;
};
let audition: Audition | undefined;
export function previewSound(values?: Audition) {
  audition = values;
  if (context) return applyEqualizer();
}
useSettings.subscribe((s, before) => {
  if (
    audition &&
    (Object.keys(audition) as (keyof Audition)[]).some(
      (k) => s[k] !== before[k],
    )
  )
    audition = undefined;
});
export async function applyEqualizer() {
  const s = {
    ...useSettings.getState(),
    ...state().trackEffects,
    ...(sampleFor(currentTrack()?.id) ? audition : undefined),
  };
  if (isNative) {
    await initNative();
    await NativeAudio.configureAudio({
      eq: s.eq,
      eqEnabled: s.eqEnabled,
      normalize: s.normalize,
      crossfade: s.crossfade,
      defaultEffects: {
        rate: useSettings.getState().rate,
        pitch: useSettings.getState().pitch,
        reverb: useSettings.getState().reverb,
        room: useSettings.getState().room,
        spatial: useSettings.getState().spatial,
        bass: useSettings.getState().bass,
      },
      trackId: currentTrack()?.id,
      trackEffects: state().trackEffects,
      rate: s.rate,
      pitch: s.pitch,
      preamp: s.preamp,
      autoPreamp: s.autoPreamp,
      reverb: s.reverb,
      room: s.room,
      spatial: s.spatial,
      bass: s.bass,
    });
    return;
  }
  if (!audio) return;
  if (!context) {
    context = new AudioContext();
    const source = context.createMediaElementSource(audio);
    connectedAudio.add(audio);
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
    analyser = context.createAnalyser();
    analyser.fftSize = 2048;
    normalGain = context.createGain();
    const limiter = context.createDynamicsCompressor();
    limiter.threshold.value = -1;
    limiter.knee.value = 0;
    limiter.ratio.value = 20;
    limiter.attack.value = 0.003;
    limiter.release.value = 0.1;
    bands.forEach((b, i) => b.connect(bands[i + 1] || analyser!));
    effectsGraph = new SoundGraph(context);
    analyser.connect(effectsGraph.input);
    effectsGraph.output.connect(normalGain);
    normalGain.connect(limiter);
    limiter.connect(context.destination);
    const samples = new Float32Array(2048);
    normalTimer = setInterval(() => {
      if (!analyser || !context || !normalGain) return;
      analyser.getFloatTimeDomainData(samples);
      let power = 0;
      for (const x of samples) power += x * x;
      const rms = Math.sqrt(power / samples.length);
      const target =
        useSettings.getState().normalize && rms > 0.003
          ? Math.max(0.25, Math.min(2, 0.12 / rms))
          : 1;
      normalGain.gain.setTargetAtTime(
        target,
        context.currentTime,
        target < normalGain.gain.value ? 0.1 : 2,
      );
    }, 100);
    window.addEventListener("pagehide", () => clearInterval(normalTimer), {
      once: true,
    });
  }
  if (!connectedAudio.has(audio)) {
    context.createMediaElementSource(audio).connect(gain!);
    connectedAudio.add(audio);
  }
  const values = s.eqEnabled ? s.eq : Array(10).fill(0);
  gain!.gain.value =
    10 **
    ((s.preamp - (s.autoPreamp ? Math.max(0, ...values) + s.bass : 0)) / 20);
  audio.playbackRate = Math.max(0.5, Math.min(2, s.rate));
  audio.preservesPitch = true;
  effectsGraph?.update(s);
  if (s.pitch && !pitchNode) {
    if (!pitchLoading)
      pitchLoading = context.audioWorklet
        .addModule(pitchWorkletUrl)
        .then(() => {
          pitchNode = new AudioWorkletNode(context!, "pole-pitch");
          analyser!.disconnect(effectsGraph!.input);
          analyser!.connect(pitchNode);
          pitchNode.connect(effectsGraph!.input);
        })
        .catch((e) => {
          pitchLoading = undefined;
          throw e;
        });
    await pitchLoading;
  }
  pitchNode?.parameters
    .get("semitones")
    ?.setTargetAtTime(s.pitch, context.currentTime, 0.03);
  bands.forEach((b, i) =>
    b.gain.setTargetAtTime(values[i], context!.currentTime, 0.03),
  );
  await context.resume();
}
function bindAudio(element: HTMLAudioElement) {
  if (!audio) return;
  audio.crossOrigin = "anonymous";
  audio.preload = "auto";
  audio.addEventListener("timeupdate", () => {
    if (audio !== element) return;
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
          playbackRate: audio.playbackRate,
        });
      } catch {}
  });
  audio.addEventListener("durationchange", () => {
    if (audio !== element) return;
    if (Number.isFinite(audio.duration)) patch({ duration: audio.duration });
  });
  audio.addEventListener("playing", () => {
    if (audio !== element) return;
    if (currentTrack()) playbackStage("audible", currentTrack()!.id);
    patch({ playing: true, busy: false });
    if ("mediaSession" in navigator)
      navigator.mediaSession.playbackState = "playing";
  });
  audio.addEventListener("pause", () => {
    if (audio !== element) return;
    patch({ playing: false });
    if ("mediaSession" in navigator)
      navigator.mediaSession.playbackState = "paused";
  });
  audio.addEventListener("waiting", () => {
    if (audio !== element) return;
    if (!audio.paused) patch({ busy: true });
  });
  audio.addEventListener("ended", () => {
    if (audio !== element) return;
    if (useSettings.getState().sleepEnd) {
      setSleep(0);
      pause();
      return;
    }
    if (!previewQueue && useSettings.getState().repeat === "one") {
      audio.currentTime = 0;
      audio.play().catch((e) => patch({ error: errorMessage(e) }));
    } else next();
  });
  audio.addEventListener("error", () => {
    if (audio !== element) return;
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
if (audio) bindAudio(audio);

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
if (typeof window !== "undefined")
  window.addEventListener("pagehide", () => {
    clearTimeout(persistTimer);
    flushQueue();
  });
window.addEventListener("pagehide", persistQueue);
export async function importNativeListening() {
  if (!androidCatalog()) return;
  const { records } = await NativeAudio.getListening();
  await db.transaction("rw", db.listening, async () => {
    for (const row of records) {
      if (sampleFor(row.trackId)) continue;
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
    !sampleFor(track.id) &&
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

useTaste.subscribe((p) => {
  if (isNative && nativeReady)
    void NativeAudio.configureDiscovery({
      autoplay: !previewQueue && p.autoplay,
      avoidLive: p.avoidLive,
      blockedArtists: p.blockedArtists,
    });
});

// A second decoded stream is prepared while the current one plays. Only the
// active element owns UI/media-session events; every old source is disposed.
interface Prepared {
  id: string;
  element: HTMLAudioElement;
  hls?: HlsType;
  objectUrl?: string;
}
let prepared: Prepared | undefined;
let preparing = 0;
let overlap: ReturnType<typeof setInterval> | undefined;
let disposeOverlap: (() => void) | undefined;
let transitioning = false;
function disposePrepared(p: Prepared) {
  p.element.pause();
  p.hls?.destroy();
  p.element.removeAttribute("src");
  p.element.load();
  if (p.objectUrl) URL.revokeObjectURL(p.objectUrl);
}
function clearPrepared() {
  preparing++;
  if (prepared) disposePrepared(prepared);
  prepared = undefined;
}
function finishOverlap() {
  clearInterval(overlap);
  disposeOverlap?.();
  disposeOverlap = undefined;
  if (audio) audio.volume = useSettings.getState().volume;
}
async function prepareUpcoming(track: Track) {
  if (isNative || typeof Audio === "undefined") return;
  clearPrepared();
  const ticket = preparing;
  const p: Prepared = { id: track.id, element: new Audio() };
  p.element.crossOrigin = "anonymous";
  p.element.preload = "auto";
  p.element.volume = 0;
  try {
    const media = await db.media.get(track.id);
    const url =
      sampleFor(track.id)?.audio ??
      (media
        ? (p.objectUrl = URL.createObjectURL(media.blob))
        : await streamUrl(track));
    const Hls = url.includes("format=hls") ? await hlsEngine() : null;
    if (ticket !== preparing) {
      disposePrepared(p);
      return;
    }
    if (Hls && Hls.isSupported()) {
      p.hls = new Hls({ enableWorker: true, maxBufferLength: 15 });
      p.hls.loadSource(url);
      p.hls.attachMedia(p.element);
    } else p.element.src = url;
    prepared = p;
  } catch {
    disposePrepared(p);
  }
}
async function adoptPrepared(seconds: number) {
  const nextTrack = state().queue[state().index + 1];
  const p = prepared;
  if (
    isNative ||
    transitioning ||
    !p ||
    p.id !== nextTrack?.id ||
    p.element.readyState < 3 ||
    !audio
  )
    return false;
  transitioning = true;
  prepared = undefined;
  preparing++;
  const old: Prepared = {
    id: currentTrack()?.id || "",
    element: audio,
    hls,
    objectUrl,
  };
  const ticket = generation;
  try {
    p.element.volume = seconds ? 0 : useSettings.getState().volume;
    await p.element.play();
    if (ticket !== generation) {
      disposePrepared(p);
      return false;
    }
    audio = p.element;
    hls = p.hls;
    objectUrl = p.objectUrl;
    bindAudio(audio);
    const effects = (await db.tracks.get(nextTrack.id))?.effects;
    patch({ trackEffects: effects || null });
    if (context) void applyEqualizer().catch(() => {});
    loadedId = p.id;
    generation++;
    patch({
      index: state().index + 1,
      position: audio.currentTime,
      duration: audio.duration,
      playing: true,
      busy: false,
      error: null,
    });
    mediaSession(nextTrack);
    if (!sampleFor(p.id)) void recordPlay(p.id).catch(() => {});
    persistQueue();
    finishOverlap();
    if (seconds) {
      audio.volume = 0;
      const started = performance.now();
      disposeOverlap = () => disposePrepared(old);
      overlap = setInterval(() => {
        const fraction = Math.min(
          1,
          (performance.now() - started) / (seconds * 1000),
        );
        old.element.volume =
          useSettings.getState().volume * Math.cos((fraction * Math.PI) / 2);
        p.element.volume =
          useSettings.getState().volume * Math.sin((fraction * Math.PI) / 2);
        if (fraction === 1) finishOverlap();
      }, 40);
    } else disposePrepared(old);
    const upcoming = state().queue[state().index + 1];
    if (upcoming) void prepareUpcoming(upcoming);
    return true;
  } catch {
    disposePrepared(p);
    return false;
  } finally {
    transitioning = false;
  }
}
setInterval(() => {
  if (
    isNative ||
    !audio ||
    audio.paused ||
    !state().playing ||
    transitioning ||
    useSettings.getState().sleepEnd ||
    (state().sleepAt !== null && state().sleepAt! - Date.now() < 30000) ||
    useSettings.getState().repeat === "one"
  )
    return;
  const seconds = useSettings.getState().crossfade;
  if (
    seconds > 0 &&
    audio.duration > seconds * 2 &&
    audio.duration - audio.currentTime <= seconds
  )
    void adoptPrepared(seconds);
}, 100);

export function spectrum() {
  if (!analyser) return new Uint8Array(64);
  const data = new Uint8Array(analyser.frequencyBinCount);
  analyser.getByteFrequencyData(data);
  return data;
}
