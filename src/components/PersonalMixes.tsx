import { tr, getLocale } from "../core/i18n";
import { useMemo } from "react";
import { Play, ListPlus, Sparkles } from "lucide-react";
import type { Track, HistoryItem } from "../core/model";
import { personalMix, rediscoverMix } from "../core/recommendations";
import { createPlaylist } from "../core/db";
import { playQueue } from "../core/player";
import { task, notify } from "../core/ui";
import { Cover } from "./common";
export function PersonalMixes({
  tracks,
  history,
}: {
  tracks: Track[];
  history: HistoryItem[];
}) {
  const day = Math.floor(Date.now() / 86400000);
  const mixes = useMemo(
    () =>
      [
        {
          name: tr("Мой микс"),
          description: tr(
            "Любимое и близкое по исполнителям и жанрам. Обновляется каждый день.",
          ),
          tracks: personalMix(tracks, history),
        },
        {
          name: tr("Снова открыть"),
          description: tr(
            "Музыка из твоей коллекции, которую ты давно не включал.",
          ),
          tracks: rediscoverMix(tracks, history),
        },
      ].filter((m) => m.tracks.length),
    [tracks, history, day],
  );
  if (tracks.length < 3) return null;
  return (
    <section
      aria-label={tr("Персональные подборки")}
      className="personal-mixes"
    >
      <div className="section-heading">
        <div>
          <h2>{tr("Твоя частота")}</h2>
          <p>
            {tr("Подборки по любимым трекам и истории на этом устройстве.")}
          </p>
        </div>
        <Sparkles size={22} />
      </div>
      <div className="mix-grid">
        {mixes.map((m) => (
          <article key={m.name} className="mix-card">
            <div className="mix-covers" aria-hidden="true">
              {m.tracks.slice(0, 4).map((t) => (
                <Cover key={t.id} track={t} size={56} />
              ))}
            </div>
            <h3>{m.name}</h3>
            <p>{m.description}</p>
            <small>
              {m.tracks
                .slice(0, 3)
                .map((t) => t.artist || t.title)
                .join(" · ")}
            </small>
            <div className="button-row">
              <button
                className="primary-button"
                onClick={() => task(() => playQueue(m.tracks))}
              >
                <Play size={16} />
                {tr("Слушать ")}
                {m.name.toLowerCase()}
              </button>
              <button
                className="icon-button"
                aria-label={tr("Сохранить подборку \u00AB{0}\u00BB", {
                  "0": m.name,
                })}
                onClick={() =>
                  task(async () => {
                    await createPlaylist(
                      `${m.name} · ${new Date().toLocaleDateString(getLocale())}`,
                      m.tracks.map((t) => t.id),
                    );
                    notify(tr("Подборка сохранена в плейлисты"));
                  })
                }
              >
                <ListPlus size={20} />
              </button>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}
