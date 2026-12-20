import { it, expect } from "vitest";
import { readFile } from "node:fs/promises";
import { runInNewContext } from "node:vm";
it("pitch processor preserves bypass audio and raises a 440 Hz tone by an octave", async () => {
  let Processor;
  runInNewContext(await readFile("src/core/pitch-worklet.js", "utf8"), {
    AudioWorkletProcessor: class {},
    registerProcessor: (_name, value) => (Processor = value),
    Float32Array,
    Math,
  });
  const bypass = new Processor(),
    processor = new Processor(),
    output = [];
  for (let block = 0; block < 450; block++) {
    const input = Float32Array.from(
        { length: 128 },
        (_, i) =>
          Math.sin((2 * Math.PI * 440 * (block * 128 + i)) / 48000) * 0.1,
      ),
      identity = new Float32Array(128),
      shifted = new Float32Array(128);
    bypass.process([[input]], [[identity]], { semitones: [0] });
    expect(identity).toEqual(input);
    processor.process([[input]], [[shifted]], { semitones: [12] });
    if (block > 100) output.push(...shifted);
  }
  const crossings = output.reduce(
      (count, x, i) => count + Number(i > 0 && output[i - 1] <= 0 && x > 0),
      0,
    ),
    frequency = crossings / (output.length / 48000);
  expect(frequency).toBeGreaterThan(840);
  expect(frequency).toBeLessThan(920);
  expect(output.every(Number.isFinite)).toBe(true);
});
