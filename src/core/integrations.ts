import { useSettings } from "./settings";
import { Capacitor } from "@capacitor/core";
import { create } from "zustand";
import { persist } from "zustand/middleware";
import { useEffect } from "react";
import { usePlayer, NativeAudio } from "./player";
import { api } from "./api";
import { catalogConnection } from "./catalog";
import { db } from "./db";
import { activeLyric, parseLyrics } from "./lyrics";
export interface PendingListen {
  id: string;
  provider: "listenbrainz" | "lastfm";
  title: string;
  artist: string;
  album: string;
  duration: number;
  timestamp: number;
}
interface IntegrationPrefs {
  listenbrainz: boolean;
  lastfm: boolean;
  discord: boolean;
  clientId: string;
  mode: "track" | "artist" | "activity";
  lyrics: boolean;
  hidePaused: boolean;
  error: string;
  set: (v: Partial<Omit<IntegrationPrefs, "set">>) => void;
}
export const useIntegrations = create<IntegrationPrefs>()(
  persist(
    (set) => ({
      listenbrainz: false,
      lastfm: false,
      discord: false,
      clientId: "",
      mode: "track",
      lyrics: false,
      hidePaused: true,
      error: "",
      set,
    }),
    { name: "pole-integrations" },
  ),
);
export async function integrationApi<T>(
  path = "",
  body?: object,
  method = "POST",
) {
  return api<T>(
    "/integrations" + path,
    {
      method: body || method !== "POST" ? method : "GET",
      ...(body ? { body: JSON.stringify(body) } : {}),
    },
    20000,
    await catalogConnection(),
  );
}
let flushing = false;
export async function flushListens() {
  if (flushing) return;
  flushing = true;
  try {
    const prefs = useIntegrations.getState();
    const pending = await db.scrobbles
      .orderBy("timestamp")
      .filter((item) => prefs[item.provider])
      .limit(50)
      .toArray();
    for (const item of pending) {
      if (!useIntegrations.getState()[item.provider]) continue;
      await integrationApi("/listen", item);
      await db.scrobbles.delete(item.id);
    }
    prefs.set({ error: "" });
  } catch (e) {
    useIntegrations.getState().set({ error: (e as Error).message });
  } finally {
    flushing = false;
  }
}
export const desktopIntegrations = () =>
  (
    window as unknown as {
      poleDesktop?: {
        presence: (
          data: unknown,
        ) => Promise<{ connected: boolean; error?: string }>;
        mini: () => Promise<void>;
      };
    }
  ).poleDesktop;
/** Count elapsed audible time; seeks, buffering and a paused tab never count as listening. */
export function useIntegrationPlayback() {
  useEffect(() => {
    const native = Capacitor.getPlatform() === "android";
    const configure = () => {
      const s = useIntegrations.getState();
      if (native)
        void NativeAudio.configureScrobbling({
          listenbrainz: s.listenbrainz,
          lastfm: s.lastfm,
        }).catch((e) => s.set({ error: e.message }));
    };
    configure();
    const unsubscribe = useIntegrations.subscribe((next, previous) => {
      if (
        next.listenbrainz !== previous.listenbrainz ||
        next.lastfm !== previous.lastfm
      )
        configure();
    });
    let nativePending = false;
    const collectNative = async () => {
      if (!native || nativePending) return;
      nativePending = true;
      try {
        const { records } = await NativeAudio.getScrobbles();
        if (records.length) {
          await db.scrobbles.bulkPut(records);
          await NativeAudio.acknowledgeScrobbles({
            ids: records.map((r) => r.id),
          });
          void flushListens();
        }
      } catch (e) {
        useIntegrations.getState().set({ error: (e as Error).message });
      } finally {
        nativePending = false;
      }
    };
    const nativeTimer = setInterval(() => void collectNative(), 15000);
    void collectNative();
    let id = "",
      instance = "",
      heard = 0,
      previous = 0,
      lastTick = performance.now(),
      sent = false,
      nowSent = false,
      startedAt = 0,
      lastPresence = 0;
    const tick = async () => {
      const now = performance.now(),
        p = usePlayer.getState(),
        t = p.queue[p.index]?.id.startsWith("pole_take_")
          ? undefined
          : p.queue[p.index],
        prefs = useIntegrations.getState();
      const elapsed = Math.max(0, Math.min(2, (now - lastTick) / 1000));
      lastTick = now;
      if (t && (t.id !== id || (previous > 10 && p.position < 1))) {
        id = t.id;
        instance = crypto.randomUUID();
        heard = 0;
        sent = false;
        nowSent = false;
        startedAt = Date.now();
        previous = p.position;
      }
      if (t && p.playing && !p.busy && !nowSent && t.artist) {
        nowSent = true;
        for (const provider of ["listenbrainz", "lastfm"] as const)
          if (prefs[provider])
            void integrationApi("/listen", {
              id: instance,
              provider,
              title: t.title,
              artist: t.artist,
              album: t.album,
              duration: p.duration || t.duration,
              timestamp: Math.floor(Date.now() / 1000),
              now: true,
            }).catch((e) => prefs.set({ error: e.message }));
      }
      const advanced = p.position - previous;
      const rate = p.trackEffects?.rate ?? useSettings.getState().rate;
      if (
        t &&
        p.playing &&
        !p.busy &&
        advanced > 0 &&
        advanced <= elapsed * rate + 1
      )
        heard += elapsed;
      previous = p.position;
      if (
        t &&
        !sent &&
        !native &&
        t.artist &&
        (p.duration || t.duration) > 30 &&
        heard >= Math.min(240, (p.duration || t.duration) / 2)
      ) {
        sent = true;
        for (const provider of ["listenbrainz", "lastfm"] as const)
          if (prefs[provider])
            await db.scrobbles.put({
              id: `${instance}-${provider}`,
              provider,
              title: t.title,
              artist: t.artist,
              album: t.album,
              duration: p.duration || t.duration,
              timestamp: Math.floor(startedAt / 1000),
            });
        void flushListens();
      }
      if (now - lastPresence >= 15000) {
        lastPresence = now;
        const desktop = desktopIntegrations();
        if (desktop?.presence) {
          let lyric = "";
          if (prefs.lyrics && t) {
            const saved = await db.tracks.get(t.id);
            const lines = parseLyrics(saved?.lyrics?.text || "");
            lyric =
              lines[
                activeLyric(lines, p.position + (saved?.lyrics?.offset || 0))
              ]?.text || "";
          }
          void desktop
            .presence({
              enabled: prefs.discord,
              clientId: prefs.clientId,
              mode: prefs.mode,
              hidePaused: prefs.hidePaused,
              playing: p.playing,
              track: t
                ? {
                    title: t.title,
                    artist: t.artist,
                    artwork: t.artwork,
                    url: t.sourceUrl,
                  }
                : null,
              position: p.position,
              duration: p.duration,
              lyric,
            })
            .then((r) => {
              if (r.error && prefs.discord) prefs.set({ error: r.error });
            })
            .catch((e) => prefs.set({ error: e.message }));
        }
      }
    };
    let pending = false;
    const timer = setInterval(() => {
        if (pending) return;
        pending = true;
        void tick()
          .catch((e) => useIntegrations.getState().set({ error: e.message }))
          .finally(() => (pending = false));
      }, 1000),
      retry = setInterval(() => void flushListens(), 60000);
    const online = () => void flushListens();
    window.addEventListener("online", online);
    void flushListens();
    return () => {
      unsubscribe();
      clearInterval(nativeTimer);
      clearInterval(timer);
      clearInterval(retry);
      window.removeEventListener("online", online);
    };
  }, []);
}
