import { useEffect } from "react";
import { db } from "./db";
import { fetchPlaylist, saveImportedPlaylist } from "./playlist-import";
const attempted = new Map<string, number>();
export function usePlaylistRefresh() {
  useEffect(() => {
    let running = false;
    const controller = new AbortController();
    const run = async () => {
      if (
        running ||
        !navigator.onLine ||
        document.visibilityState !== "visible"
      )
        return;
      running = true;
      try {
        for (const p of await db.playlists.toArray()) {
          if (controller.signal.aborted) break;
          if (
            p.deleted ||
            !p.external?.autoRefresh ||
            Date.now() -
              Math.max(p.external.refreshedAt, attempted.get(p.id) || 0) <
              6 * 3600000
          )
            continue;
          attempted.set(p.id, Date.now());
          try {
            const preview = await fetchPlaylist(
              p.external.url,
              controller.signal,
            );
            const current = await db.playlists.get(p.id);
            if (
              !controller.signal.aborted &&
              current &&
              !current.deleted &&
              current.external?.autoRefresh
            )
              await saveImportedPlaylist(preview, true, p.id);
          } catch {
            /* Preserve the library; manual refresh reports source errors. */
          }
        }
      } finally {
        running = false;
      }
    };
    const first = setTimeout(() => void run(), 15000),
      timer = setInterval(() => void run(), 60000);
    return () => {
      controller.abort();
      clearTimeout(first);
      clearInterval(timer);
    };
  }, []);
}
