import { expect, it } from "vitest";
import { parseLyrics } from "../../src/core/lyrics";
import { trackSchema } from "../../src/core/model";
import { samples, sampleFor } from "../../src/core/sampler";

it("bundles distinct recordings with seekable lyrics and waveform metadata", () => {
  expect(samples).toHaveLength(6);
  expect(new Set(samples.map((s) => s.audio)).size).toBe(6);
  expect(new Set(samples.map((s) => s.cover)).size).toBe(6);
  expect(sampleFor("pole_take_999")).toBeUndefined();
  for (const s of samples) {
    expect(trackSchema.parse(s.track)).toMatchObject(s.track);
    expect(sampleFor(s.track.id)).toBe(s);
    expect(s.bars).toHaveLength(112);
    expect(s.bars.every((v) => v >= 0 && v <= 100)).toBe(true);
    const lyrics = parseLyrics(s.track.lyrics!.text);
    expect(lyrics.map((l) => l.text)).toEqual(s.lines);
    const offsets = lyrics.flatMap((line) => line.words.map((w) => w.time));
    expect(offsets[0]).toBe(0);
    expect(
      offsets.every(
        (v, i) => v < s.track.duration && (!i || v > offsets[i - 1]),
      ),
    ).toBe(true);
  }
});
