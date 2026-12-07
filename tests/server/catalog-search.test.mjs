import { expect, test, vi } from "vitest";
import { initialData, youtubeEntries } from "../../server/catalog-search.mjs";
test("public YouTube search parses escaped braces, nested results and duplicates", () => {
  const video = {
    videoRenderer: {
      videoId: "abcdefghijk",
      title: { runs: [{ text: 'A } \\" song' }] },
      ownerText: { simpleText: "Artist" },
      lengthText: { simpleText: "1:02:03" },
      thumbnail: { thumbnails: [{ url: "https://example.com/art.jpg" }] },
    },
  };
  const data = { contents: { items: [video, { nest: [video] }] } };
  const html = `<script>var ytInitialData = ${JSON.stringify(data)};</script><other>{}</other>`;
  expect(initialData(html)).toEqual(data);
  const rows = youtubeEntries(initialData(html));
  expect(rows).toHaveLength(1);
  expect(rows[0]).toMatchObject({
    id: "abcdefghijk",
    uploader: "Artist",
    duration: 3723,
  });
  expect(() => initialData("consent page")).toThrow();
  expect(() => youtubeEntries({ contents: {} })).toThrow();
});

test("SoundCloud reuses public search metadata for current AAC HLS without an extractor", async () => {
  vi.resetModules();
  const requests = [];
  vi.stubGlobal("fetch", async (url) => {
    const address = String(url);
    requests.push(address);
    if (address === "https://soundcloud.com/")
      return new Response(
        '<script src="https://a-v2.sndcdn.com/assets/test.js"></script>',
      );
    if (address.includes("/assets/"))
      return new Response('client_id:"' + "a".repeat(32) + '"');
    if (address.includes("/search/tracks?"))
      return Response.json({
        collection: [
          {
            id: 1,
            title: "Public track",
            policy: "ALLOW",
            permalink_url: "https://soundcloud.com/artist/song",
            duration: 100000,
            user: { username: "Artist" },
            track_authorization: "public-track-token",
            media: {
              transcodings: [
                {
                  snipped: false,
                  url: "https://api-v2.soundcloud.com/media/test/stream/hls",
                  format: {
                    protocol: "hls",
                    mime_type: 'audio/mp4; codecs="mp4a.40.2"',
                  },
                },
              ],
            },
          },
        ],
      });
    if (address.includes("/stream/hls"))
      return Response.json({
        url: "https://playback.media-streaming.soundcloud.cloud/public/playlist.m3u8",
      });
    throw Error("Unexpected endpoint: " + address);
  });
  try {
    const { publicSearch, publicSoundcloudStream } =
      await import("../../server/catalog-search.mjs");
    const rows = await publicSearch("public", "soundcloud");
    const result = await publicSoundcloudStream(rows[0].webpage_url);
    expect(result.protocol).toBe("m3u8_native");
    expect(new URL(result.url).hostname).toBe(
      "playback.media-streaming.soundcloud.cloud",
    );
    expect(requests).toHaveLength(4);
    expect(requests.at(-1)).toContain("track_authorization=public-track-token");
    expect(
      await publicSoundcloudStream("https://soundcloud.com/unknown/song"),
    ).toBeNull();
  } finally {
    vi.unstubAllGlobals();
  }
});
