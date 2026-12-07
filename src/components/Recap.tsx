import { tr, getLocale } from "../core/i18n";
import { Capacitor } from "@capacitor/core";
import { Filesystem, Directory } from "@capacitor/filesystem";
import { Share } from "@capacitor/share";
import { useEffect, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import {
  Sparkles,
  Headphones,
  CalendarDays,
  Flame,
  Share2,
  Play,
  Download,
} from "lucide-react";
import { db } from "../core/db";
import { localDay, summarizeListening } from "../core/recap";
import { playQueue, importNativeListening } from "../core/player";
import { recapCard } from "../core/recap-card";
import { task, notify } from "../core/ui";
export function Recap() {
  useEffect(() => {
    void importNativeListening().catch(() => {});
  }, []);
  const now = new Date(),
    year = now.getFullYear();
  const [period, setPeriod] = useState(String(year));
  const rows = useLiveQuery(() => db.listening.toArray(), []) || [];
  const years = [
    ...new Set([year, ...rows.map((r) => Number(r.date.slice(0, 4)))]),
  ].sort((a, b) => b - a);
  const from =
    period === "month"
      ? `${year}-${String(now.getMonth() + 1).padStart(2, "0")}-01`
      : `${period}-01-01`;
  const to = period === "month" ? localDay() : `${period}-12-31`;
  const stats = summarizeListening(rows, from, to),
    minutes = Math.floor(stats.seconds / 60);
  const label =
    period === "month"
      ? now.toLocaleDateString(getLocale(), { month: "long", year: "numeric" })
      : period;
  async function saveCard() {
    const blob = await recapCard(stats, label),
      file = new File([blob], `Pole-${period}.png`, { type: "image/png" });
    if (Capacitor.isNativePlatform()) {
      const data = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result).split(",")[1]);
        reader.onerror = reject;
        reader.readAsDataURL(blob);
      });
      const saved = await Filesystem.writeFile({
        path: file.name,
        directory: Directory.Cache,
        data,
      });
      await Share.share({ title: tr("Моё Поле"), url: saved.uri });
      return;
    }
    if (navigator.canShare?.({ files: [file] })) {
      try {
        await navigator.share({ files: [file], title: tr("Моё Поле") });
        return;
      } catch (e) {
        if (e instanceof DOMException && e.name === "AbortError") return;
      }
    }
    const url = URL.createObjectURL(blob),
      a = document.createElement("a");
    a.href = url;
    a.download = file.name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  async function share() {
    const text = tr(
      "Моё Поле \u00B7 {0}\n{1} минут музыки \u00B7 {2} дней\n{3}{4}Самая длинная серия: {5} дней",
      {
        "0": label,
        "1": minutes,
        "2": stats.activeDays,
        "3": stats.artists[0]
          ? tr("Любимый исполнитель: {0}\n", { "0": stats.artists[0].name })
          : "",
        "4": stats.tracks[0]
          ? tr("Трек: {0}\n", { "0": stats.tracks[0].title })
          : "",
        "5": stats.longestStreak,
      },
    );
    if (Capacitor.isNativePlatform()) {
      await Share.share({ title: tr("Моё Поле"), text });
      return;
    }
    if (navigator.share)
      try {
        await navigator.share({ title: tr("Моё Поле"), text });
        return;
      } catch (e) {
        if (e instanceof DOMException && e.name === "AbortError") return;
      }
    await navigator.clipboard.writeText(text);
    notify(tr("Итоги скопированы"));
  }
  return (
    <div className="recap-page">
      <div className="page-title">
        <span className="eyebrow">{tr("ТВОЯ МУЗЫКАЛЬНАЯ ИСТОРИЯ")}</span>
        <h1>{tr("Моё Поле")}</h1>
        <p>{tr("Не просто цифры. То, чем звучала твоя жизнь.")}</p>
      </div>
      <div className="recap-toolbar">
        <label className="field">
          {tr("Период")}
          <select value={period} onChange={(e) => setPeriod(e.target.value)}>
            <option value="month">{tr("Этот месяц")}</option>
            {years.map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>
        </label>
        <button
          className="secondary-button"
          disabled={!stats.seconds}
          onClick={() => task(share)}
        >
          <Share2 size={18} />
          {tr("Поделиться итогами")}
        </button>
        <button
          className="secondary-button"
          disabled={!stats.seconds}
          onClick={() => task(saveCard)}
        >
          <Download size={18} />
          {tr("Карточка PNG")}
        </button>
      </div>
      {!stats.seconds ? (
        <div className="recap-empty">
          <Sparkles size={64} />
          <h2>{tr("Твоя история начинается со звука")}</h2>
          <p>
            {tr(
              "Включи музыку \u2014 здесь появятся реальные минуты, любимые треки и исполнители. Счётчик работает и в фоне. Прошлые нажатия на Play не считаются минутами прослушивания.",
            )}
          </p>
        </div>
      ) : (
        <>
          <section className="recap-hero">
            <Sparkles size={40} />
            <span>{label}</span>
            <strong>
              {minutes ? minutes.toLocaleString(getLocale()) : "<1"}
            </strong>
            <h2>{tr("минут в твоём ритме")}</h2>
            <p>
              {stats.tracks.length}
              {tr(" разных треков \u00B7 ")}
              {stats.artists.length} {tr("исполнителей")}
            </p>
          </section>
          <div className="recap-metrics">
            {[
              { icon: Headphones, n: stats.plays, title: tr("прослушиваний") },
              {
                icon: CalendarDays,
                n: stats.activeDays,
                title: tr("дней с музыкой"),
              },
              { icon: Flame, n: stats.longestStreak, title: tr("дней подряд") },
            ].map((m) => (
              <article key={m.title}>
                <m.icon />
                <strong>{m.n}</strong>
                <span>{m.title}</span>
              </article>
            ))}
          </div>
          <div className="recap-rankings">
            <section className="settings-card">
              <h2>{tr("Твои исполнители")}</h2>
              <ol>
                {stats.artists.slice(0, 5).map((a, i) => (
                  <li key={a.name}>
                    <b>{String(i + 1).padStart(2, "0")}</b>
                    <span>
                      {a.name}
                      <small>
                        {Math.floor(a.seconds / 60)}
                        {tr(" мин")}
                      </small>
                    </span>
                    <div
                      className="recap-bar"
                      style={{
                        width: `${(a.seconds / stats.artists[0].seconds) * 100}%`,
                      }}
                    />
                  </li>
                ))}
              </ol>
            </section>
            <section className="settings-card">
              <div className="section-heading">
                <h2>{tr("Твои треки")}</h2>
                <button
                  className="icon-button"
                  aria-label={tr("Слушать топ треков")}
                  onClick={() =>
                    task(async () => {
                      const tracks = await db.tracks.bulkGet(
                        stats.tracks.slice(0, 20).map((t) => t.id),
                      );
                      const available = tracks.filter(
                        (t) => t && !t.deleted && t.source !== "spotify",
                      );
                      if (!available.length)
                        throw Error(tr("Эти треки уже удалены из медиатеки"));
                      await playQueue(
                        available as NonNullable<(typeof tracks)[number]>[],
                      );
                    })
                  }
                >
                  <Play />
                </button>
              </div>
              <ol>
                {stats.tracks.slice(0, 5).map((t, i) => (
                  <li key={t.id}>
                    <b>{String(i + 1).padStart(2, "0")}</b>
                    <span>
                      {t.title}
                      <small>
                        {t.artist} · {Math.floor(t.seconds / 60)}
                        {tr(" мин")}
                      </small>
                    </span>
                  </li>
                ))}
              </ol>
            </section>
          </div>
          {stats.genres[0] && (
            <section className="settings-card">
              <h2>{tr("Твоё звучание")}</h2>
              <p>
                {stats.genres
                  .slice(0, 3)
                  .map((g) => g.name)
                  .join(" · ")}
              </p>
            </section>
          )}
          <section className="settings-card">
            <h2>{tr("Твой ритм по дням")}</h2>
            <div className="listening-days">
              {stats.days
                .slice()
                .sort((a, b) => a.name.localeCompare(b.name))
                .map((d) => (
                  <div
                    key={d.name}
                    title={tr("{0}: {1} мин", {
                      "0": d.name,
                      "1": Math.floor(d.seconds / 60),
                    })}
                    style={{
                      opacity:
                        0.25 + (0.75 * d.seconds) / stats.days[0].seconds,
                    }}
                  />
                ))}
            </div>
            <p className="subtle">
              {tr(
                "Ярче \u2014 больше музыки. Паузы, загрузка и перемотка не добавляют минуты.",
              )}
            </p>
          </section>
        </>
      )}
      <p className="subtle recap-privacy">
        {tr(
          "Итоги собираются только на этом устройстве и никуда автоматически не отправляются.",
        )}
      </p>
    </div>
  );
}
