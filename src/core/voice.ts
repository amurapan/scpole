import {
  currentTrack,
  pause,
  togglePlay,
  next,
  previous,
  seek,
  setVolume,
  setSleep,
  playQueue,
  applyEqualizer,
  usePlayer,
} from "./player";
import { useSettings } from "./settings";
import { db, toggleLike, saveTrack } from "./db";
import { searchRemote } from "./api";
import { effectPresets } from "./sound";
import type { Command } from "./voice-commands";
export { parseCommand, parseCommands } from "./voice-commands";
export async function executeCommand(command: Command) {
  const track = currentTrack();
  switch (command.kind) {
    case "pause":
      pause();
      return "Пауза";
    case "play":
      if (!track) throw Error("Сначала включи трек");
      if (!usePlayer.getState().playing) await togglePlay();
      return "Продолжаю";
    case "next":
      await next();
      return "Следующий трек";
    case "previous":
      await previous();
      return "Предыдущий трек";
    case "volume":
      setVolume(Number(command.value) / 100);
      return `Громкость ${command.value}%`;
    case "sleep":
      setSleep(Number(command.value));
      return command.value ? `Таймер: ${command.value} мин` : "Таймер выключен";
    case "seek":
      seek(Math.max(0, usePlayer.getState().position + Number(command.value)));
      return "Готово";
    case "effect":
      usePlayer.getState().set({ trackEffects: null });
      useSettings.getState().set(effectPresets[String(command.value)]);
      await applyEqualizer();
      return String(command.value);
    case "like":
      if (!track) throw Error("Сначала включи трек");
      await toggleLike((await db.tracks.get(track.id)) || track);
      return "Избранное обновлено";
    case "superlike":
      if (!track) throw Error("Сначала включи трек");
      await saveTrack(track);
      await db.tracks.update(track.id, {
        superliked: true,
        liked: true,
        updatedAt: Date.now(),
      });
      return "Суперлайк сохранён";
    case "search": {
      const query = String(command.value);
      const local = (await db.tracks.toArray()).filter(
        (t) =>
          !t.deleted &&
          `${t.title} ${t.artist}`.toLowerCase().includes(query.toLowerCase()),
      );
      const found = local.length
        ? local
        : await searchRemote(query, "soundcloud");
      if (!found.length) throw Error("Ничего не найдено");
      await playQueue(found);
      return `Включаю ${found[0].artist} — ${found[0].title}`;
    }
  }
}
