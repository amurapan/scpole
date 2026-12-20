import type { Track } from "./model";
let resolver: { trackId: string; resolve: () => Promise<string> } | null = null;
export function setRoomStream(trackId: string, resolve: () => Promise<string>) {
  const value = { trackId, resolve };
  resolver = value;
  return () => {
    if (resolver === value) resolver = null;
  };
}
export function roomStream(track: Track) {
  return resolver?.trackId === track.id ? resolver.resolve() : null;
}
