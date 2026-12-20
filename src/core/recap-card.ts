import { tr, getLocale } from "./i18n";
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
  if (!c) throw Error(tr("Не удалось создать карточку"));
  c.fillStyle = "#f8f5ed";
  c.fillRect(0, 0, 1080, 1440);
  c.fillStyle = "#ff653a";
  c.beginPath();
  c.arc(970, 120, 340, 0, Math.PI * 2);
  c.fill();
  c.fillStyle = "#ffb178";
  c.beginPath();
  c.arc(60, 1380, 260, 0, Math.PI * 2);
  c.fill();
  c.direction = getLocale() === "ar" ? "rtl" : "ltr";
  c.textAlign = getLocale() === "ar" ? "right" : "left";
  const text = (value: string, size: number, y: number, color = "#151815") => {
    c.fillStyle = color;
    c.font = `600 ${size}px "Manrope Variable", sans-serif`;
    let line = value;
    while (c.measureText(line).width > 920 && line.length > 3)
      line = line.slice(0, -2);
    if (line !== value) line += "…";
    c.fillText(line, getLocale() === "ar" ? 1000 : 80, y);
  };
  text(tr("моё поле."), 64, 120);
  text(label, 36, 185);
  text(
    stats.seconds < 60
      ? "<1"
      : Math.floor(stats.seconds / 60).toLocaleString(getLocale()),
    164,
    410,
  );
  text(tr("минут музыки"), 42, 480);
  text(
    tr("{0} треков \u00B7 {1} исполнителей", {
      "0": stats.tracks.length,
      "1": stats.artists.length,
    }),
    32,
    550,
  );
  text(tr("ТВОЙ ИСПОЛНИТЕЛЬ"), 24, 690, "#ad3812");
  text(stats.artists[0]?.name || tr("Твоя музыка"), 52, 760);
  text(tr("ТВОЙ ТРЕК"), 24, 880, "#ad3812");
  text(stats.tracks[0]?.title || "", 48, 950);
  text(stats.tracks[0]?.artist || "", 30, 1005);
  text(tr("{0} дней со звуком", { "0": stats.activeDays }), 40, 1150);
  text(
    tr("Лучшая серия \u2014 {0} дней", { "0": stats.longestStreak }),
    30,
    1210,
  );
  text(tr("Личное пространство для музыки"), 26, 1350);
  return new Promise<Blob>((resolve, reject) =>
    canvas.toBlob(
      (blob) =>
        blob ? resolve(blob) : reject(Error(tr("Не удалось создать карточку"))),
      "image/png",
    ),
  );
}
