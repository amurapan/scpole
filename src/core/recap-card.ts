import type { summarizeListening } from "./recap";
/** A portable image drawn from the user's actual totals, without remote artwork. */
export async function recapCard(
  stats: ReturnType<typeof summarizeListening>,
  label: string,
) {
  const canvas = document.createElement("canvas");
  canvas.width = 1080;
  canvas.height = 1440;
  const c = canvas.getContext("2d");
  if (!c) throw Error("Не удалось создать карточку");
  c.fillStyle = "#eaddff";
  c.fillRect(0, 0, 1080, 1440);
  c.fillStyle = "#d0bcff";
  c.beginPath();
  c.arc(970, 120, 340, 0, Math.PI * 2);
  c.fill();
  c.fillStyle = "#efb8c8";
  c.beginPath();
  c.arc(60, 1380, 260, 0, Math.PI * 2);
  c.fill();
  const text = (value: string, size: number, y: number, color = "#21005d") => {
    c.fillStyle = color;
    c.font = `600 ${size}px Manrope, sans-serif`;
    let line = value;
    while (c.measureText(line).width > 920 && line.length > 3)
      line = line.slice(0, -2);
    if (line !== value) line += "…";
    c.fillText(line, 80, y);
  };
  text("моё поле.", 64, 120);
  text(label, 36, 185);
  text(
    stats.seconds < 60
      ? "<1"
      : Math.floor(stats.seconds / 60).toLocaleString("ru"),
    164,
    410,
  );
  text("минут музыки", 42, 480);
  text(
    `${stats.tracks.length} треков · ${stats.artists.length} исполнителей`,
    32,
    550,
  );
  text("ТВОЙ ИСПОЛНИТЕЛЬ", 24, 690, "#6750a4");
  text(stats.artists[0]?.name || "Твоя музыка", 52, 760);
  text("ТВОЙ ТРЕК", 24, 880, "#6750a4");
  text(stats.tracks[0]?.title || "", 48, 950);
  text(stats.tracks[0]?.artist || "", 30, 1005);
  text(`${stats.activeDays} дней со звуком`, 40, 1150);
  text(`Лучшая серия — ${stats.longestStreak} дней`, 30, 1210);
  text("Личное пространство для музыки", 26, 1350);
  return new Promise<Blob>((resolve, reject) =>
    canvas.toBlob(
      (blob) =>
        blob ? resolve(blob) : reject(Error("Не удалось создать карточку")),
      "image/png",
    ),
  );
}
