import type { Track } from "./model";

/** Bounded, session-only cache: switching providers never loses a search. */
export class SearchCache {
  private entries = new Map<string, { at: number; tracks: Track[] }>();
  private key(query: string, source: string) {
    return `${source}:${query.trim().toLocaleLowerCase()}`;
  }
  get(query: string, source: string, now = Date.now()) {
    const value = this.entries.get(this.key(query, source));
    return value && now - value.at < 5 * 60_000 ? value.tracks : undefined;
  }
  put(query: string, source: string, tracks: Track[], now = Date.now()) {
    const key = this.key(query, source);
    this.entries.delete(key);
    this.entries.set(key, { at: now, tracks });
    if (this.entries.size > 40)
      this.entries.delete(this.entries.keys().next().value!);
  }
}
