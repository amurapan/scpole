import "fake-indexeddb/auto";
import { beforeEach, it, expect } from "vitest";
import { db } from "../../src/core/db";
import {
  addListening,
  summarizeListening,
  type ListeningDay,
} from "../../src/core/recap";
import { trackSchema } from "../../src/core/model";
beforeEach(async () => {
  await db.listening.clear();
});
it("counts bounded listening time, excludes seek/sleep gaps and accumulates starts separately", async () => {
  const track = trackSchema.parse({
    id: "local_a",
    title: "Song",
    artist: "Artist",
    source: "local",
    duration: 100,
    addedAt: 1,
    updatedAt: 1,
  });
  const now = new Date(2026, 11, 1, 12).getTime();
  await addListening(track, 2, true, now);
  await addListening(track, 2, false, now);
  await addListening(track, 60, false, now);
  await addListening(track, NaN, true, now);
  const rows = await db.listening.toArray();
  expect(rows).toHaveLength(1);
  expect(rows[0]).toMatchObject({ seconds: 4, plays: 1, date: "2026-12-01" });
});
it("limits totals to the selected year and calculates calendar streaks", () => {
  const row = (date: string, seconds: number, id = "a"): ListeningDay => ({
    key: date + ":" + id,
    date,
    trackId: id,
    title: id,
    artist: "Artist",
    genre: "Ambient",
    seconds,
    plays: 1,
  });
  const stats = summarizeListening(
    [
      row("2025-12-31", 900),
      row("2026-03-07", 60),
      row("2026-03-08", 120),
      row("2026-03-09", 30, "b"),
      row("2026-03-11", 50),
    ],
    "2026-01-01",
    "2026-12-31",
  );
  expect(stats.seconds).toBe(260);
  expect(stats.longestStreak).toBe(3);
  expect(stats.activeDays).toBe(4);
  expect(stats.tracks[0].id).toBe("a");
  expect(stats.genres[0].name).toBe("Ambient");
});
