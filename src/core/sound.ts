import { EQ_FREQUENCIES } from "./settings";
export interface SoundEffects {
  rate: number;
  pitch: number;
  reverb: number;
  room: number;
  spatial: number;
  bass: number;
}
export const dryEffects: SoundEffects = {
  rate: 1,
  pitch: 0,
  reverb: 0,
  room: 1.5,
  spatial: 0,
  bass: 0,
};
export const effectPresets: Record<string, SoundEffects> = {
  Выкл: dryEffects,
  "Замедленно + реверб": { ...dryEffects, rate: 0.8, reverb: 0.28, room: 2.8 },
  Ускоренно: { ...dryEffects, rate: 1.25 },
  "8D": { ...dryEffects, spatial: 0.2, reverb: 0.12 },
  "Усиление баса": { ...dryEffects, bass: 6 },
};
export function parseGraphicEQ(text: string) {
  const match = text.match(/GraphicEQ:\s*([^\r\n]+)/i);
  if (!match) throw Error("Нужна строка GraphicEQ: частота усиление; …");
  const points = match[1]
    .split(";")
    .map((pair) => pair.trim().split(/\s+/).map(Number));
  if (
    points.length < 2 ||
    points.some(
      (p) =>
        p.length !== 2 ||
        !p.every(Number.isFinite) ||
        p[0] <= 0 ||
        Math.abs(p[1]) > 24,
    )
  )
    throw Error("Некорректные значения GraphicEQ");
  points.sort((a, b) => a[0] - b[0]);
  return EQ_FREQUENCIES.map((f) => {
    const next = points.findIndex((p) => p[0] >= f);
    if (next === -1) return Math.max(-12, Math.min(12, points.at(-1)![1]));
    if (!next) return Math.max(-12, Math.min(12, points[0][1]));
    const a = points[next - 1],
      b = points[next];
    const weight =
      (Math.log(f) - Math.log(a[0])) / (Math.log(b[0]) - Math.log(a[0]));
    return (
      Math.round(
        Math.max(-12, Math.min(12, a[1] + weight * (b[1] - a[1]))) * 10,
      ) / 10 || 0
    );
  });
}
export const exportGraphicEQ = (eq: number[]) =>
  "GraphicEQ: " + EQ_FREQUENCIES.map((f, i) => `${f} ${eq[i] || 0}`).join("; ");

/** Stereo convolution and a continuous pan oscillator. Dry signal always remains connected. */
export class SoundGraph {
  input: GainNode;
  output: GainNode;
  private bass: BiquadFilterNode;
  private convolver: ConvolverNode;
  private wet: GainNode;
  private dry: GainNode;
  private pan: StereoPannerNode;
  private oscillator: OscillatorNode;
  private depth: GainNode;
  private room = 0;
  constructor(private context: AudioContext) {
    this.input = context.createGain();
    this.output = context.createGain();
    this.bass = context.createBiquadFilter();
    this.bass.type = "lowshelf";
    this.bass.frequency.value = 120;
    this.convolver = context.createConvolver();
    this.wet = context.createGain();
    this.dry = context.createGain();
    this.pan = context.createStereoPanner();
    this.oscillator = context.createOscillator();
    this.depth = context.createGain();
    this.input.connect(this.bass);
    this.bass.connect(this.dry);
    this.dry.connect(this.pan);
    this.bass.connect(this.convolver);
    this.convolver.connect(this.wet);
    this.wet.connect(this.pan);
    this.pan.connect(this.output);
    this.oscillator.connect(this.depth);
    this.depth.connect(this.pan.pan);
    this.oscillator.start();
    this.update(dryEffects);
  }
  update(s: SoundEffects) {
    const t = this.context.currentTime;
    this.bass.gain.setTargetAtTime(s.bass, t, 0.03);
    this.wet.gain.setTargetAtTime(s.reverb * 0.7, t, 0.03);
    this.dry.gain.setTargetAtTime(1 - s.reverb * 0.25, t, 0.03);
    this.depth.gain.setTargetAtTime(s.spatial ? 0.9 : 0, t, 0.1);
    this.oscillator.frequency.setTargetAtTime(0.04 + s.spatial * 0.46, t, 0.1);
    if (this.room !== s.room) {
      this.room = s.room;
      const length = Math.ceil(
        this.context.sampleRate * Math.max(0.1, Math.min(5, s.room)),
      );
      const buffer = this.context.createBuffer(
        2,
        length,
        this.context.sampleRate,
      );
      for (let channel = 0; channel < 2; channel++) {
        const data = buffer.getChannelData(channel);
        for (let i = 0; i < length; i++)
          data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / length, 2.5);
      }
      this.convolver.buffer = buffer;
    }
  }
}
