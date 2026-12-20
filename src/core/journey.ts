import { db } from "./db";
import { trackSchema, type Track } from "./model";
const KEY = "pole-journeys";
export interface Journey {
  id: string;
  at: number;
  queue: Track[];
  index: number;
  position: number;
}
export function journeys(): Journey[] {
  try {
    return JSON.parse(localStorage.getItem(KEY) || "[]")
      .filter(
        (j: Journey) =>
          j.queue?.length &&
          j.queue.every((t) => trackSchema.safeParse(t).success),
      )
      .slice(0, 30);
  } catch {
    return [];
  }
}
export function rememberJourney(
  queue: Track[],
  index: number,
  position: number,
) {
  if (!queue.length || queue.every((t) => t.id.startsWith("pole_take_")))
    return;
  const clean = queue.slice(0, 500).map((t) => ({
    ...t,
    artwork: t.artwork?.startsWith("data:") ? undefined : t.artwork,
  }));
  index = Math.max(0, Math.min(index, clean.length - 1));
  const all = journeys();
  const last = all[0];
  if (
    last &&
    last.queue.map((t) => t.id).join() === queue.map((t) => t.id).join()
  ) {
    last.queue = clean;
    last.index = index;
    last.position = position;
    last.at = Date.now();
  } else
    all.unshift({
      id: crypto.randomUUID(),
      at: Date.now(),
      queue: clean,
      index,
      position,
    });
  try {
    const recent = all.slice(0, 30);
    while (recent.length > 1 && JSON.stringify(recent).length > 1500000)
      recent.pop();
    // Keep the selected track even for unusually large metadata.
    while (
      recent[0].queue.length > 1 &&
      JSON.stringify(recent).length > 1500000
    ) {
      const j = recent[0];
      if (j.index > j.queue.length / 2) {
        j.queue.shift();
        j.index--;
      } else j.queue.pop();
    }
    localStorage.setItem(KEY, JSON.stringify(recent));
  } catch {
    /* queue history may be evicted when storage is full */
  }
}
export async function updateCollection(
  track: Track,
  changes: Partial<
    Pick<
      Track,
      | "listenLater"
      | "tags"
      | "note"
      | "bookmarks"
      | "language"
      | "superliked"
      | "liked"
    >
  >,
) {
  const old = await db.tracks.get(track.id);
  await db.tracks.put({
    ...track,
    ...old,
    ...changes,
    deleted: false,
    updatedAt: Date.now(),
  });
}
