import { it, expect } from "vitest";
import {
  smartCollection,
  queryCollection,
  groupRecordings,
} from "../../src/core/collection";
import { trackSchema, snapshotSchema } from "../../src/core/model";
const now = 1800000000000,
  day = 86400000;
const song = (id: string, changes: object = {}) =>
  trackSchema.parse({
    id,
    title: "Song",
    artist: "Artist",
    source: "youtube",
    addedAt: now,
    updatedAt: now,
    duration: 200,
    ...changes,
  });
it("smart lists exclude deleted tracks, ignore future plays and rank actual monthly activity", () => {
  const a = song("a"),
    b = song("b", { listenLater: true }),
    c = song("c", { deleted: true, listenLater: true });
  const history = [
    { trackId: "a", playedAt: now - day },
    { trackId: "a", playedAt: now - 2 * day },
    { trackId: "b", playedAt: now + day },
  ];
  expect(
    smartCollection([a, b, c], history, "later", now).map((t) => t.id),
  ).toEqual(["b"]);
  expect(
    smartCollection([a, b, c], history, "unplayed", now).map((t) => t.id),
  ).toEqual(["b"]);
  expect(
    smartCollection([a, b, c], history, "month", now).map((t) => t.id),
  ).toEqual(["a"]);
});
it("natural library queries combine recency/source and tag text search", () => {
  const a = song("a", { source: "soundcloud", tags: ["night"] }),
    b = song("b", { source: "soundcloud", addedAt: now - 40 * day }),
    c = song("c");
  expect(
    queryCollection([a, b, c], [], "недавно сохранённое SoundCloud", now).map(
      (t) => t.id,
    ),
  ).toEqual(["a"]);
  expect(queryCollection([a, b, c], [], "night", now)).toEqual([a]);
});
it("groups only matching recordings with compatible duration and version", () => {
  const a = song("a"),
    b = song("b", { source: "soundcloud", duration: 202 }),
    c = song("c", { title: "Song live" }),
    d = song("d", { duration: 245 });
  expect(groupRecordings([a, b, c, d]).map((g) => g.length)).toEqual([2, 1, 1]);
});
it("keeps order and version boundaries in a large collection", () => {
  const tracks = Array.from({ length: 10000 }, (_, i) => song(String(i), { title: `Track ${i}` }));
  const first = { ...tracks[0], id: "other-source", source: "soundcloud" as const, duration: 202 };
  const groups = groupRecordings([...tracks, first]);
  expect(groups).toHaveLength(10000);
  expect(groups[0].map(t => t.id)).toEqual(["0", "other-source"]);
  expect(groups.at(-1)![0].id).toBe("9999");
});
it("backup schema preserves annotations, later list and folders", () => {
  const a = song("a", {
    note: "hello",
    tags: ["night"],
    listenLater: true,
    bookmarks: [{ id: "bookmark", position: 34, text: "Solo" }],
  });
  const snapshot = snapshotSchema.parse({
    version: 1,
    tracks: [a],
    playlists: [
      {
        id: "p",
        name: "P",
        folder: "Travel",
        trackIds: ["a"],
        createdAt: now,
        updatedAt: now,
      },
    ],
  });
  expect(snapshot.tracks[0].bookmarks?.[0].position).toBe(34);
  expect(snapshot.playlists[0].folder).toBe("Travel");
  expect(() =>
    song("b", { bookmarks: [{ id: "x", position: -4, text: "" }] }),
  ).toThrow();
});
it("translated recency examples are recognized across supported scripts", () => {
  const recent = song("recent"),
    old = song("old", { addedAt: now - 60 * day });
  for (const q of [
    "guardado recientemente",
    "enregistré récemment",
    "kürzlich gespeichert",
    "最近保存",
    "최근 저장",
    "нещодавно збережене",
    "disimpan baru",
    "हाल में सहेजा",
    "تم الحفظ مؤخرًا",
  ])
    expect(queryCollection([old, recent], [], q, now).map((t) => t.id)).toEqual(
      ["recent"],
    );
});
