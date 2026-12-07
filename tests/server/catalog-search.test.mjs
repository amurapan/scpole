import { expect, test } from "vitest";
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
