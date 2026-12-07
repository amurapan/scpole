import { describe, expect, it } from "vitest";
import { SearchCache } from "../../src/core/search-cache";
import type { Track } from "../../src/core/model";
describe("provider search cache", () => {
  it("separates sources and queries, retains empty results, expires old responses", () => {
    const cache = new SearchCache();
    const youtube = [{ id: "youtube_a" }] as Track[];
    cache.put(" Ambient ", "youtube", youtube, 1000);
    cache.put("ambient", "soundcloud", [], 1000);
    expect(cache.get("AMBIENT", "youtube", 2000)).toBe(youtube);
    expect(cache.get("ambient", "soundcloud", 2000)).toEqual([]);
    expect(cache.get("jazz", "youtube", 2000)).toBeUndefined();
    expect(cache.get("ambient", "youtube", 301001)).toBeUndefined();
  });
  it("bounds memory and preserves recently replaced results", () => {
    const cache = new SearchCache();
    for (let i = 0; i < 40; i++) cache.put(String(i), "youtube", [], 1);
    cache.put("0", "youtube", [], 2);
    cache.put("40", "youtube", [], 2);
    expect(cache.get("1", "youtube", 3)).toBeUndefined();
    expect(cache.get("0", "youtube", 3)).toEqual([]);
  });
});
