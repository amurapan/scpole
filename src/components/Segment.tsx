import { useEffect, useState } from "react";
import { Repeat1 } from "lucide-react";
import { db } from "../core/db";
import { usePlayer, seek, audio, isNative } from "../core/player";
import { sampleFor } from "../core/sampler";
import { formatTime } from "../core/model";
import { tr } from "../core/i18n";

// Decode a single temporary mono buffer only while the listener is looking at the recording.
async function envelope(id: string) {
  const sample = sampleFor(id);
  if (sample) return sample.bars;
  const media = await db.media.get(id);
  if (
    !media ||
    media.blob.size > 24000000 ||
    typeof OfflineAudioContext === "undefined"
  )
    return [];
  const context = new OfflineAudioContext(1, 1, 12000);
  const buffer = await context.decodeAudioData(await media.blob.arrayBuffer());
  const data = buffer.getChannelData(0);
  const levels = Array.from({ length: 112 }, (_, i) => {
    const end = Math.floor(((i + 1) * data.length) / 112);
    let sum = 0;
    for (let t = Math.floor((i * data.length) / 112); t < end; t += 6)
      sum += data[t] ** 2;
    return Math.sqrt(sum);
  });
  const loud = Math.max(0.0001, ...levels);
  return levels.map((v) => Math.round((100 * v) / loud));
}
export function Segment({
  id,
  showTools = false,
}: {
  id: string;
  showTools?: boolean;
}) {
  const [bars, setBars] = useState<number[]>(sampleFor(id)?.bars || []);
  const [a, start] = useState<number>(),
    [b, end] = useState<number>(),
    [enabled, loop] = useState(false);
  const duration = usePlayer((s) => s.duration);
  const position = usePlayer((s) => s.position);
  const playing = usePlayer((s) => s.playing);
  const at = () => (isNative || !audio?.src ? position : audio.currentTime);
  useEffect(() => {
    let cancel = false;
    if (duration > 0 && duration < 1000)
      envelope(id)
        .then((data) => {
          if (!cancel) setBars(data);
        })
        .catch(() => {});
    return () => {
      cancel = true;
    };
  }, [id, !!duration]);
  useEffect(() => {
    if (!playing || !enabled || a === undefined || b === undefined) return;
    const timer = setInterval(() => {
      const state = usePlayer.getState();
      if (state.queue[state.index]?.id !== id) return;
      const t = isNative ? state.position : audio?.currentTime || 0;
      if (t >= b - 0.04 || t < a - 0.15) seek(a);
    }, 40);
    return () => clearInterval(timer);
  }, [playing, enabled, a, b, id]);
  if (!duration || (!bars.length && !showTools)) return null;
  return (
    <div className="segment" dir="ltr">
      {!!bars.length && (
        <div className="segment-bars" aria-hidden="true">
          {bars.map((v, i) => (
            <i
              key={i}
              data-progress={i / bars.length < position / duration}
              data-loop={
                enabled &&
                i / bars.length >= (a || 0) / duration &&
                i / bars.length <= (b || 0) / duration
              }
              style={{ height: 6 + Math.pow(v / 100, 2) * 94 + "%" }}
            />
          ))}
        </div>
      )}
      {showTools && (
        <div className="segment-tools">
          <button
            aria-label={tr("Начало фрагмента")}
            title={tr("Начало фрагмента")}
            onClick={() => {
              start(Math.max(0, Math.min(at(), duration - 0.3)));
              end(undefined);
              loop(false);
            }}
          >
            A{a !== undefined && " " + formatTime(a)}
          </button>
          <button
            aria-label={tr("Конец фрагмента")}
            title={tr("Конец фрагмента")}
            disabled={a === undefined || position < a + 0.25}
            onClick={() => {
              end(at());
              seek(a!);
              loop(true);
            }}
          >
            B{b !== undefined && " " + formatTime(b)}
          </button>
          <button
            aria-label={tr("Повтор фрагмента")}
            title={tr("Повтор фрагмента")}
            aria-pressed={enabled}
            disabled={b === undefined}
            onClick={() => {
              if (!enabled) seek(a!);
              loop(!enabled);
            }}
          >
            <Repeat1 size={15} />
          </button>
        </div>
      )}
    </div>
  );
}
