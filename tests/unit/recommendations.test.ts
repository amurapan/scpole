import { it, expect } from "vitest";
import { personalMix, rediscoverMix } from "../../src/core/recommendations";
import type { Track } from "../../src/core/model";
const now = 1800000000000,
  day = 86400000;
const track = (id: string, artist = id): Track => ({
  id,
  title: id,
  artist,
  album: "",
  genre: "ambient",
  duration: 1,
  source: "local",
  liked: false,
  addedAt: now,
  updatedAt: now,
  deleted: false,
});
it("mix uses likes and listening preferences, stays stable today and excludes deleted tracks", () => {
  const tracks = [
    { ...track("fav", "Artist"), liked: true },
    track("same", "Artist"),
    { ...track("other"), genre: "metal" },
    { ...track("deleted"), liked: true, deleted: true },
  ];
  const history = [{ trackId: "fav", playedAt: now - day * 2 }];
  const mix = personalMix(tracks, history, now);
  expect(mix.map((t) => t.id)).not.toContain("deleted");
  expect(new Set(mix.map((t) => t.id)).size).toBe(mix.length);
  expect(mix[0].id).toBe("fav");
  expect(personalMix(tracks, history, now)).toEqual(mix);
  expect(personalMix([...tracks].reverse(), history, now)).toEqual(mix);
});
it("diversifies artists and handles a new library without fake music", () => {
  expect(personalMix([], [], now)).toEqual([]);
  const tracks = Array.from({ length: 10 }, (_, i) =>
    track(`a${i}`, "Same"),
  ).concat([track("b", "Different"), track("c", "Third")]);
  const mix = personalMix(tracks, [], now, 6);
  expect(new Set(mix.map((t) => t.artist)).size).toBe(3);
});
it("rediscovery only contains real previously played music absent for over a week", () => {
  const tracks = [track("old"), track("recent"), track("new")];
  expect(
    rediscoverMix(
      tracks,
      [
        { trackId: "old", playedAt: now - day * 9 },
        { trackId: "recent", playedAt: now - day },
      ],
      now,
    ).map((t) => t.id),
  ).toEqual(["old"]);
  expect(
    rediscoverMix(
      tracks,
      [
        { trackId: "old", playedAt: now - day * 9 },
        { trackId: "old", playedAt: now - day },
      ],
      now,
    ),
  ).toEqual([]);
});
