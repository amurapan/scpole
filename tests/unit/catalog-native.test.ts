import { expect, it, vi } from "vitest";
const native = vi.hoisted(() => ({
  search: vi.fn(),
  resolve: vi.fn(),
  prepare: vi.fn(),
  cancel: vi.fn(async () => {}),
}));
vi.mock("@capacitor/core", () => ({
  Capacitor: { getPlatform: () => "android", isNativePlatform: () => true },
  registerPlugin: () => native,
}));
vi.mock("@capacitor/filesystem", () => ({
  Directory: { Data: "DATA" },
  Filesystem: {},
}));
import { searchRemote, streamUrl } from "../../src/core/api";
it("Android searches and plays through its native provider with empty server settings", async () => {
  const fetch = vi.fn();
  vi.stubGlobal("fetch", fetch);
  try {
    native.search.mockResolvedValue({
      data: JSON.stringify({
        entries: [{ id: "BaW_jenozKc", title: "Test track", duration: 10 }],
      }),
    });
    native.prepare.mockResolvedValue({ uri: "file:///data/cache/track.mp3" });
    const [track] = await searchRemote("test", "youtube");
    expect(track.id).toBe("youtube_BaW_jenozKc");
    expect(await streamUrl(track)).toBe(
      "pole://audio?url=" + encodeURIComponent(track.sourceUrl!),
    );
    expect(native.prepare).not.toHaveBeenCalled();
    expect(fetch).not.toHaveBeenCalled();
  } finally {
    vi.unstubAllGlobals();
  }
});
it("cancelling a native search stops its provider request and discards late results", async () => {
  const controller = new AbortController();
  let finish!: (value: { data: string }) => void;
  native.search.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  const search = searchRemote("test", "youtube", controller.signal);
  controller.abort();
  finish({ data: JSON.stringify({ entries: [] }) });
  await expect(search).rejects.toThrow();
  expect(native.cancel).toHaveBeenCalledWith({ requestId: expect.any(String) });
});
