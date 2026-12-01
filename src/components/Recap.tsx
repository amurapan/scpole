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
      ? now.toLocaleDateString("ru", { month: "long", year: "numeric" })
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
      await Share.share({ title: "Моё Поле", url: saved.uri });
      return;
    }
    if (navigator.canShare?.({ files: [file] })) {
      try {
        await navigator.share({ files: [file], title: "Моё Поле" });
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
    const text = `Моё Поле · ${label}\n${minutes} минут музыки · ${stats.activeDays} дней\n${stats.artists[0] ? `Любимый исполнитель: ${stats.artists[0].name}\n` : ""}${stats.tracks[0] ? `Трек: ${stats.tracks[0].title}\n` : ""}Самая длинная серия: ${stats.longestStreak} дней`;
    if (Capacitor.isNativePlatform()) {
      await Share.share({ title: "Моё Поле", text });
      return;
    }
    if (navigator.share)
      try {
        await navigator.share({ title: "Моё Поле", text });
        return;
      } catch (e) {
        if (e instanceof DOMException && e.name === "AbortError") return;
      }
    await navigator.clipboard.writeText(text);
    notify("Итоги скопированы");
  }
  return (
    <div className="recap-page">
      <div className="page-title">
        <span className="eyebrow">ТВОЯ МУЗЫКАЛЬНАЯ ИСТОРИЯ</span>
        <h1>Моё Поле</h1>
        <p>Не просто цифры. То, чем звучала твоя жизнь.</p>
      </div>
      <div className="recap-toolbar">
        <label className="field">
          Период
          <select value={period} onChange={(e) => setPeriod(e.target.value)}>
            <option value="month">Этот месяц</option>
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
          Поделиться итогами
        </button>
        <button
          className="secondary-button"
          disabled={!stats.seconds}
          onClick={() => task(saveCard)}
        >
          <Download size={18} />
          Карточка PNG
        </button>
      </div>
      {!stats.seconds ? (
        <div className="recap-empty">
          <Sparkles size={64} />
          <h2>Твоя история начинается со звука</h2>
          <p>
            Включи музыку — здесь появятся реальные минуты, любимые треки и
            исполнители. Счётчик работает и в фоне. Прошлые нажатия на Play не
            считаются минутами прослушивания.
          </p>
        </div>
      ) : (
        <>
          <section className="recap-hero">
            <Sparkles size={40} />
            <span>{label}</span>
            <strong>{minutes ? minutes.toLocaleString("ru") : "<1"}</strong>
            <h2>минут в твоём ритме</h2>
            <p>
              {stats.tracks.length} разных треков · {stats.artists.length}{" "}
              исполнителей
            </p>
          </section>
          <div className="recap-metrics">
            {[
              { icon: Headphones, n: stats.plays, title: "прослушиваний" },
              {
                icon: CalendarDays,
                n: stats.activeDays,
                title: "дней с музыкой",
              },
              { icon: Flame, n: stats.longestStreak, title: "дней подряд" },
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
              <h2>Твои исполнители</h2>
              <ol>
                {stats.artists.slice(0, 5).map((a, i) => (
                  <li key={a.name}>
                    <b>{String(i + 1).padStart(2, "0")}</b>
                    <span>
                      {a.name}
                      <small>{Math.floor(a.seconds / 60)} мин</small>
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
                <h2>Твои треки</h2>
                <button
                  className="icon-button"
                  aria-label="Слушать топ треков"
                  onClick={() =>
                    task(async () => {
                      const tracks = await db.tracks.bulkGet(
                        stats.tracks.slice(0, 20).map((t) => t.id),
                      );
                      const available = tracks.filter(
                        (t) => t && !t.deleted && t.source !== "spotify",
                      );
                      if (!available.length)
                        throw Error("Эти треки уже удалены из медиатеки");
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
                        {t.artist} · {Math.floor(t.seconds / 60)} мин
                      </small>
                    </span>
                  </li>
                ))}
              </ol>
            </section>
          </div>
          {stats.genres[0] && (
            <section className="settings-card">
              <h2>Твоё звучание</h2>
              <p>
                {stats.genres
                  .slice(0, 3)
                  .map((g) => g.name)
                  .join(" · ")}
              </p>
            </section>
          )}
          <section className="settings-card">
            <h2>Твой ритм по дням</h2>
            <div className="listening-days">
              {stats.days
                .slice()
                .sort((a, b) => a.name.localeCompare(b.name))
                .map((d) => (
                  <div
                    key={d.name}
                    title={`${d.name}: ${Math.floor(d.seconds / 60)} мин`}
                    style={{
                      opacity:
                        0.25 + (0.75 * d.seconds) / stats.days[0].seconds,
                    }}
                  />
                ))}
            </div>
            <p className="subtle">
              Ярче — больше музыки. Паузы, загрузка и перемотка не добавляют
              минуты.
            </p>
          </section>
        </>
      )}
      <p className="subtle recap-privacy">
        Итоги собираются только на этом устройстве и никуда автоматически не
        отправляются.
      </p>
    </div>
  );
}
