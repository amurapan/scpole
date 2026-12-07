import "fake-indexeddb/auto";
import { it, expect, vi } from "vitest";
const native = vi.hoisted(() => ({
  setQueue: vi.fn(async () => {}),
  configureDiscovery: vi.fn(async () => {}),
  configureAudio: vi.fn(async () => {}),
  setVolume: vi.fn(async () => {}),
  pause: vi.fn(async () => {}),
  addListener: vi.fn(async () => ({ remove: async () => {} })),
}));
vi.mock("@capacitor/core", () => ({
  Capacitor: { getPlatform: () => "android", isNativePlatform: () => true },
  registerPlugin: () => native,
}));
vi.mock("@capacitor/app", () => ({
  App: { addListener: async () => ({ remove: async () => {} }) },
}));
vi.mock("@capacitor/filesystem", () => ({
  Directory: { Data: "DATA" },
  Filesystem: {},
}));
vi.mock("../../src/core/api", () => ({
  api: vi.fn(async () => {
    throw Error("Server offline");
  }),
  streamUrl: vi.fn(async () => {
    throw Error("Server offline");
  }),
}));
it("a cached track plays even when unavailable online songs share its native queue", async () => {
  const interval = vi
    .spyOn(globalThis, "setInterval")
    .mockImplementation(() => 0 as never);
  const storage = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (k: string) => storage.get(k) || null,
    setItem: (k: string, v: string) => storage.set(k, v),
    removeItem: (k: string) => storage.delete(k),
  });
  vi.stubGlobal("window", { addEventListener: () => {} });
  vi.stubGlobal("navigator", { onLine: false });
  try {
    const { db } = await import("../../src/core/db");
    await db.tracks.clear();
    await db.media.clear();
    const { playQueue, usePlayer } = await import("../../src/core/player");
    const local = {
      id: "local_cached",
      title: "Cached",
      artist: "",
      album: "",
      genre: "",
      source: "local" as const,
      duration: 10,
      liked: false,
      addedAt: 1,
      updatedAt: 1,
      deleted: false,
    };
    const remote = {
      ...local,
      id: "youtube_remote",
      source: "youtube" as const,
    };
    await db.media.put({
      id: local.id,
      blob: new Blob(["audio"]),
      nativeUri: "file:///test/cached.wav",
    });
    await playQueue([remote, local], 1);
    expect(native.setQueue).toHaveBeenCalledWith(
      expect.objectContaining({
        index: 0,
        tracks: [
          expect.objectContaining({
            id: local.id,
            url: "file:///test/cached.wav",
          }),
        ],
      }),
    );
    expect(usePlayer.getState().busy).toBe(true);
    expect(usePlayer.getState().queue.map((t) => t.id)).toEqual([local.id]);
    expect(usePlayer.getState().error).toBeNull();
  } finally {
    interval.mockRestore();
    vi.unstubAllGlobals();
  }
});
