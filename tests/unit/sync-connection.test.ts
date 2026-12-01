import "fake-indexeddb/auto";
import { it, expect, vi } from "vitest";
import { db } from "../../src/core/db";
import { useSettings } from "../../src/core/settings";
import { syncLibrary } from "../../src/core/api";
it("switching servers during an upload never marks audio as uploaded to the new server", async () => {
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  await db.media.clear();
  await db.tracks.clear();
  await db.playlists.clear();
  const id = "local_test";
  await db.tracks.put({
    id,
    title: "Test",
    artist: "",
    album: "",
    genre: "",
    source: "local",
    duration: 1,
    liked: false,
    addedAt: 1,
    updatedAt: 1,
    deleted: false,
  });
  await db.media.put({ id, blob: new Blob(["audio"]), uploaded: false });
  useSettings
    .getState()
    .set({
      serverUrl: "https://first.example",
      token: "test-token-1111111111111111",
    });
  let finish!: (r: Response) => void;
  let started!: () => void;
  const called = new Promise<void>((resolve) => {
    started = resolve;
  });
  const fetchMock = vi.fn(() => {
    started();
    return new Promise<Response>((resolve) => {
      finish = resolve;
    });
  });
  vi.stubGlobal("fetch", fetchMock);
  try {
    const pending = syncLibrary();
    await called;
    useSettings.getState().set({ serverUrl: "https://second.example" });
    finish(new Response(JSON.stringify({ ok: true }), { status: 200 }));
    await expect(pending).rejects.toThrow("Подключение изменилось");
    expect((await db.media.get(id))?.uploaded).toBe(false);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  } finally {
    vi.unstubAllGlobals();
    warn.mockRestore();
  }
});
