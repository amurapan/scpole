import { tr } from "../i18n";
import {
  registerPlugin,
  Capacitor,
  type PluginListenerHandle,
} from "@capacitor/core";

import { api } from "../api";
import { catalogConnection } from "../catalog";
export interface Match {
  track?: {
    key: string;
    title: string;
    subtitle: string;
    url?: string;
    images?: { coverart?: string };
    sections?: { metadata?: { title: string; text: string }[] }[];
  };
}
export const recognitionNative = registerPlugin<{
  addListener(
    event: "recognize",
    listener: () => void,
  ): Promise<PluginListenerHandle>;
  capture(o: { device: boolean }): Promise<{ pcm: string }>;
  cancel(): Promise<void>;
  launchAction(): Promise<{ recognize: boolean }>;
  match(o: { uri: string; samplems: number }): Promise<Match>;
}>("PoleRecognition");
export async function captureMusic(
  device: boolean,
  signal: AbortSignal,
): Promise<Int16Array> {
  if (Capacitor.isNativePlatform()) {
    const cancel = () => {
      void recognitionNative.cancel();
    };
    signal.addEventListener("abort", cancel, { once: true });
    try {
      const { pcm } = await recognitionNative.capture({ device });
      if (signal.aborted) throw new DOMException("Cancelled", "AbortError");
      const raw = Uint8Array.from(atob(pcm), (c) => c.charCodeAt(0));
      return new Int16Array(raw.buffer);
    } finally {
      signal.removeEventListener("abort", cancel);
    }
  }
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: {
      echoCancellation: false,
      noiseSuppression: false,
      autoGainControl: false,
    },
  });
  if (signal.aborted) {
    stream.getTracks().forEach((t) => t.stop());
    throw new DOMException("Cancelled", "AbortError");
  }
  const context = new AudioContext(),
    source = context.createMediaStreamSource(stream),
    processor = context.createScriptProcessor(4096, 1, 1),
    chunks: Float32Array[] = [];
  try {
    source.connect(processor);
    processor.connect(context.destination);
    processor.onaudioprocess = (e) => {
      chunks.push(e.inputBuffer.getChannelData(0).slice());
    };
    await new Promise<void>((resolve, reject) => {
      const finish = () => {
        signal.removeEventListener("abort", abort);
        resolve();
      };
      const timeout = setTimeout(finish, 12000);
      const abort = () => {
        clearTimeout(timeout);
        reject(new DOMException("Cancelled", "AbortError"));
      };
      signal.addEventListener("abort", abort, { once: true });
    });
    const samples = new Float32Array(chunks.reduce((n, c) => n + c.length, 0));
    let offset = 0;
    for (const c of chunks) {
      samples.set(c, offset);
      offset += c.length;
    }
    const offline = new OfflineAudioContext(
        1,
        Math.floor((samples.length * 16000) / context.sampleRate),
        16000,
      ),
      buffer = offline.createBuffer(1, samples.length, context.sampleRate);
    buffer.copyToChannel(samples, 0);
    const node = offline.createBufferSource();
    node.buffer = buffer;
    node.connect(offline.destination);
    node.start();
    const rendered = await offline.startRendering();
    return Int16Array.from(rendered.getChannelData(0), (v) =>
      Math.round(Math.max(-1, Math.min(1, v)) * 32767),
    );
  } finally {
    processor.disconnect();
    source.disconnect();
    stream.getTracks().forEach((t) => t.stop());
    await context.close();
  }
}
async function makeSignature(pcm: Int16Array, signal: AbortSignal) {
  return new Promise<{
    uri: string;
    samplems: number;
    peaks: number;
  }>((resolve, reject) => {
    const worker = new Worker(
      new URL("./fingerprint-worker.ts", import.meta.url),
      { type: "module" },
    );
    const cleanup = () => {
      worker.terminate();
      signal.removeEventListener("abort", abort);
    };
    const abort = () => {
      cleanup();
      reject(new DOMException("Cancelled", "AbortError"));
    };
    signal.addEventListener("abort", abort, { once: true });
    worker.onmessage = (e) => {
      cleanup();
      if (e.data.error)
        reject(
          Error(
            tr(
              "Не слышно музыки. Поднеси микрофон ближе или проверь, разрешает ли приложение захват звука.",
            ),
          ),
        );
      else resolve(e.data.result);
    };
    worker.onerror = () => {
      cleanup();
      reject(Error(tr("Не удалось обработать звук")));
    };
    if (signal.aborted) {
      abort();
      return;
    }
    worker.postMessage(pcm.buffer, [pcm.buffer]);
  });
}
export async function recognize(pcm: Int16Array, signal: AbortSignal) {
  const cancel = () => {
    if (Capacitor.isNativePlatform()) void recognitionNative.cancel();
  };
  signal.addEventListener("abort", cancel, { once: true });
  try {
    // A quiet intro or short interruption need not invalidate the whole recording.
    // Try at most two overlapping windows; raw audio never leaves this device.
    const offsets = pcm.length >= 16000 * 8 ? [0, 16000 * 4] : [0];
    let result: Match = {};
    for (const offset of offsets) {
      const signature = await makeSignature(pcm.slice(offset), signal);
      if (signal.aborted) throw new DOMException("Cancelled", "AbortError");
      result = Capacitor.isNativePlatform()
        ? await recognitionNative.match(signature)
        : await api<Match>(
            "/recognize",
            { method: "POST", body: JSON.stringify(signature), signal },
            30000,
            await catalogConnection(),
          );
      if (signal.aborted) throw new DOMException("Cancelled", "AbortError");
      if (result.track) break;
    }
    return result;
  } finally {
    signal.removeEventListener("abort", cancel);
  }
}
