type Sample = {
  id: string;
  source: string;
  prepared: boolean;
  started: number;
  resolved?: number;
  audible?: number;
  failed?: boolean;
};
const samples: Sample[] = [];
let active: Sample | undefined;
export function beginPlayback(id: string, source: string, prepared: boolean) {
  active = { id, source, prepared, started: performance.now() };
  samples.push(active);
  if (samples.length > 50) samples.shift();
}
export function playbackStage(
  stage: "resolved" | "audible" | "failed",
  id: string,
) {
  if (!active || active.id !== id) return;
  if (stage === "failed") active.failed = true;
  else if (active[stage] === undefined)
    active[stage] = performance.now() - active.started;
}
// Local, bounded diagnostic data. No requests or listening telemetry leave the device.
export function playbackMetrics() {
  return samples.map((s) => ({ ...s }));
}
