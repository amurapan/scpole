import { it, expect } from "vitest";
import { fingerprint } from "../../src/core/recognition/fingerprint";
// @ts-expect-error node module
import { recognizeSignature } from "../../server/recognition.mjs";
it("rejects silence and unreasonable capture sizes", () => {
  expect(() => fingerprint(new Int16Array(16000 * 12))).toThrow();
  expect(() => fingerprint(new Int16Array(16000 * 21))).toThrow();
});
it("serializes bounded fingerprints with a valid CRC and duration", () => {
  let seed = 123;
  const pcm = Int16Array.from({ length: 16000 * 6 }, (_, i) => {
    seed = (Math.imul(seed, 1664525) + 1013904223) | 0;
    return (
      Math.sin(i * 0.1) * 10000 +
      Math.sin(i * 0.13) * 5000 +
      ((seed >>> 0) % 3000)
    );
  });
  const sig = fingerprint(pcm),
    bytes = Uint8Array.from(atob(sig.uri.split(",")[1]), (c) =>
      c.charCodeAt(0),
    ),
    view = new DataView(bytes.buffer);
  expect(view.getUint32(0, true)).toBe(0xcafe2580);
  expect(sig.samplems).toBeLessThanOrEqual(6000);
  let crc = 0xffffffff;
  for (const b of bytes.slice(8)) {
    crc ^= b;
    for (let i = 0; i < 8; i++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
  }
  expect(view.getUint32(4, true)).toBe((crc ^ 0xffffffff) >>> 0);
});
it("recognition rejects oversized or invalid payload before network access", async () => {
  let called = false;
  const fetcher = () => {
    called = true;
    throw Error("network");
  };
  await expect(
    recognizeSignature({ uri: "https://private", samplems: 1000 }, fetcher),
  ).rejects.toThrow();
  expect(called).toBe(false);
});
