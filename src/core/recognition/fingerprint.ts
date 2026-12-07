// Port of shazamlite signature.py (MIT, Daniel Richard Todd Back, 2026).
// See LICENSE-shazamlite. PCM input: signed 16-bit mono, 16000 Hz.
type Peak = [number, number, number];
function spectrum(input: Float64Array) {
  const n = input.length,
    re = input.slice(),
    im = new Float64Array(n);
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) [re[i], re[j]] = [re[j], re[i]];
  }
  for (let len = 2; len <= n; len *= 2) {
    const angle = (-2 * Math.PI) / len;
    for (let i = 0; i < n; i += len) {
      for (let j = 0; j < len / 2; j++) {
        const c = Math.cos(angle * j),
          s = Math.sin(angle * j),
          k = i + j,
          l = k + len / 2,
          r = re[l] * c - im[l] * s,
          v = re[l] * s + im[l] * c;
        re[l] = re[k] - r;
        im[l] = im[k] - v;
        re[k] += r;
        im[k] += v;
      }
    }
  }
  return Float64Array.from(re.subarray(0, 1025), (v, i) =>
    Math.max(1e-10, (v * v + im[i] * im[i]) / 131072),
  );
}
export function fingerprint(pcm: Int16Array) {
  if (pcm.length < 16000 || pcm.length > 16000 * 20)
    throw Error("Expected 1–20 seconds of 16 kHz mono audio");
  const frames = Array.from({ length: 256 }, () => new Float64Array(1025)),
    spread = Array.from({ length: 256 }, () => new Float64Array(1025));
  const ring = new Float64Array(2048),
    window = Float64Array.from(
      { length: 2048 },
      (_, i) => (1 - Math.cos((2 * Math.PI * (i + 1)) / 2049)) / 2,
    ),
    bands: Peak[][] = [[], [], [], []];
  let pos = 0,
    count = 0,
    used = 0,
    peaks = 0;
  for (let offset = 0; offset + 128 <= pcm.length; offset += 128) {
    ring.set(pcm.subarray(offset, offset + 128), pos);
    pos = (pos + 128) % 2048;
    const fft = spectrum(
      Float64Array.from(window, (w, i) => w * ring[(pos + i) % 2048]),
    );
    frames[count % 256] = fft;
    const expanded = Float64Array.from(fft, (v, i) =>
      i < 1022 ? Math.max(v, fft[i + 1], fft[i + 2]) : v,
    );
    for (let i = 0; i < 1025; i++) {
      let value = expanded[i];
      for (const d of [-1, -3, -6]) {
        const row = spread[(count + d + 256) % 256];
        value = Math.max(value, row[i]);
        row[i] = value;
      }
    }
    spread[count % 256] = expanded;
    count++;
    used += 128;
    if (count < 46) continue;
    const candidate = frames[(count - 46 + 256) % 256],
      neighbors = spread[(count - 49 + 256) % 256];
    for (let b = 10; b < 1015; b++) {
      const value = candidate[b];
      if (value < 1 / 64 || value < neighbors[b - 1]) continue;
      let maximum = 0;
      for (const d of [-10, -7, -4, -3, 1, 2, 5, 8])
        maximum = Math.max(maximum, neighbors[b + d]);
      if (value <= maximum) continue;
      for (const d of [
        -53, -45, 165, 172, 179, 186, 193, 200, 214, 221, 228, 235, 242, 249,
      ])
        maximum = Math.max(maximum, spread[(count + d + 256) % 256][b - 1]);
      if (value <= maximum) continue;
      const mag = (v: number) => Math.log(Math.max(1 / 64, v)) * 1477.3 + 6144,
        m = mag(value),
        before = mag(candidate[b - 1]),
        after = mag(candidate[b + 1]),
        variation = 2 * m - before - after;
      if (variation <= 0) continue;
      const corrected = b * 64 + ((after - before) * 32) / variation,
        hz = (corrected * 16000) / 2 / 1024 / 64;
      const band =
        hz > 250 && hz < 520
          ? 0
          : hz > 520 && hz < 1450
            ? 1
            : hz > 1450 && hz < 3500
              ? 2
              : hz > 3500 && hz <= 5500
                ? 3
                : -1;
      if (band >= 0) {
        bands[band].push([count - 46, Math.trunc(m), Math.trunc(corrected)]);
        peaks++;
      }
    }
    if (used >= 16000 * 3.1 && peaks >= 255) break;
  }
  if (peaks < 5) throw Error("No usable music fingerprint");
  const body: number[] = [];
  const u32 = (a: number[], n: number) => {
    for (let i = 0; i < 4; i++) a.push((n >>> (i * 8)) & 255);
  };
  bands.forEach((list, band) => {
    if (!list.length) return;
    const bytes: number[] = [];
    let pass = 0;
    for (const [frame, mag, freq] of list) {
      if (frame - pass >= 255) {
        bytes.push(255);
        u32(bytes, frame);
        pass = frame;
      }
      bytes.push(
        frame - pass,
        mag & 255,
        (mag >> 8) & 255,
        freq & 255,
        (freq >> 8) & 255,
      );
      pass = frame;
    }
    u32(body, 0x60030040 + band);
    u32(body, bytes.length);
    body.push(...bytes);
    while (body.length % 4) body.push(0);
  });
  const bytes: number[] = [];
  [
    0xcafe2580,
    0,
    body.length + 8,
    0x94119c00,
    0,
    0,
    0,
    3 << 27,
    0,
    0,
    used + 3840,
    (15 << 19) + 0x40000,
    0x40000000,
    body.length + 8,
  ].forEach((n) => u32(bytes, n));
  bytes.push(...body);
  let crc = 0xffffffff;
  for (const b of bytes.slice(8)) {
    crc ^= b;
    for (let i = 0; i < 8; i++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
  }
  crc = (crc ^ 0xffffffff) >>> 0;
  for (let i = 0; i < 4; i++) bytes[4 + i] = (crc >>> (i * 8)) & 255;
  return {
    uri:
      "data:audio/vnd.shazam.sig;base64," + btoa(String.fromCharCode(...bytes)),
    samplems: used / 16,
    peaks,
  };
}
