import { it, expect, vi } from "vitest";
import express from "express";
import { createHlsProxy } from "../../server/hls.mjs";
it("rewrites HLS playlists and preserves segment range requests without exposing arbitrary proxy URLs", async () => {
  const original = global.fetch,
    seen = [];
  vi.spyOn(global, "fetch").mockImplementation((url, options) => {
    if (String(url).startsWith("https://cdn.example/")) {
      seen.push({ url, options });
      return Promise.resolve(
        String(url).endsWith("list.m3u8")
          ? new Response(
              "#EXTM3U\n#EXT-X-TARGETDURATION:10\n#EXTINF:10,\npart.aac\n#EXT-X-ENDLIST\n",
              { headers: { "content-type": "application/vnd.apple.mpegurl" } },
            )
          : new Response("audio", {
              status: 206,
              headers: {
                "content-range": "bytes 0-4/9",
                "content-type": "audio/aac",
              },
            }),
      );
    }
    return original(url, options);
  });
  const app = express(),
    send = createHlsProxy(app);
  app.get("/start", async (req, res) =>
    send(
      {
        url: "https://cdn.example/list.m3u8",
        headers: { "User-Agent": "Pole" },
      },
      res,
      new AbortController().signal,
    ),
  );
  const server = await new Promise((r) => {
    const s = app.listen(0, "127.0.0.1", () => r(s));
  });
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    const manifest = await (await fetch(base + "/start")).text();
    expect(manifest).not.toContain("cdn.example");
    const resource = manifest
      .split("\n")
      .find((line) => line.startsWith("/hls/"));
    expect(resource).toBeTruthy();
    const audio = await fetch(base + resource, {
      headers: { Range: "bytes=0-4" },
    });
    expect(audio.status).toBe(206);
    expect(await audio.text()).toBe("audio");
    expect(seen[1].options.headers.Range).toBe("bytes=0-4");
    expect(seen[1].options.headers["User-Agent"]).toBe("Pole");
    expect(
      (await fetch(base + "/hls/unknown?url=https://attacker.test")).status,
    ).toBe(404);
  } finally {
    vi.restoreAllMocks();
    await new Promise((r) => server.close(r));
  }
});
