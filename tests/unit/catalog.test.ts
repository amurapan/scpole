import { afterEach, expect, it, vi } from "vitest";
import {
  catalogConnection,
  catalogTrack,
  nativeQueueUrl,
} from "../../src/core/catalog";
import { useSettings } from "../../src/core/settings";
import { canonicalUrl } from "../../server/provider.mjs";

afterEach(() => vi.unstubAllGlobals());
it("desktop playback uses its bundled provider even when sync points elsewhere", async () => {
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  try {
    useSettings
      .getState()
      .set({ serverUrl: "https://sync.example", token: "sync-only" });
    vi.stubGlobal("window", {
      poleDesktop: {
        bootstrap: async () => ({
          serverUrl: "http://127.0.0.1:47832",
          token: "built-in",
        }),
      },
    });
    expect(await catalogConnection()).toEqual({
      url: "http://127.0.0.1:47832",
      token: "built-in",
    });
  } finally {
    warn.mockRestore();
  }
});
it("native and desktop catalogues generate identical persistent track IDs", async () => {
  for (const url of [
    "https://youtu.be/BaW_jenozKc",
    "https://soundcloud.com/artist/track/",
  ]) {
    const native = await catalogTrack({
      webpage_url: url,
      title: "Track",
      duration: 10,
    });
    const desktop = canonicalUrl(url);
    expect(native.id).toBe(desktop.id);
    expect(native.sourceUrl).toBe(desktop.url);
    expect(nativeQueueUrl(native)).toBe(
      "pole://audio?url=" + encodeURIComponent(desktop.url),
    );
  }
});
it("rejects unsupported provider URLs before handing them to native code", async () => {
  await expect(
    catalogTrack({ webpage_url: "https://example.com/test" }),
  ).rejects.toThrow("неподдерживаемую");
});
