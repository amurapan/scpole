import { useState } from "react";
import { useSettings } from "../core/settings";
import { applyEqualizer, currentTrack, usePlayer } from "../core/player";
import { db, saveTrack } from "../core/db";
import {
  effectPresets,
  parseGraphicEQ,
  exportGraphicEQ,
  type SoundEffects as EffectSettings,
} from "../core/sound";
import { task, notify } from "../core/ui";
import { tr } from "../core/i18n";
export function SoundEffects() {
  const preferences = useSettings(),
    trackEffects = usePlayer((s) => s.trackEffects),
    s = { ...preferences, ...trackEffects },
    [apo, setApo] = useState("");
  const change = (values: Partial<typeof s>) => {
    usePlayer.getState().set({ trackEffects: null });
    s.set({ ...trackEffects, ...values });
    task(applyEqualizer);
  };
  const sliders: [keyof EffectSettings, string, number, number, number][] = [
    ["rate", "Скорость", 0.5, 2, 0.05],
    ["pitch", "Питч", -12, 12, 1],
    ["reverb", "Реверберация", 0, 1, 0.01],
    ["room", "Размер комнаты", 0.1, 5, 0.1],
    ["spatial", "Скорость 8D", 0, 1, 0.01],
    ["bass", "Усиление баса", 0, 12, 0.5],
  ];
  return (
    <section className="sound-effects">
      <h3>{tr("Эффекты")}</h3>
      <div className="preset-buttons">
        {Object.entries(effectPresets).map(([name, value]) => (
          <button className="chip" key={name} onClick={() => change(value)}>
            {tr(name)}
          </button>
        ))}
      </div>
      <div className="sound-sliders">
        {sliders.map(([key, label, min, max, step]) => (
          <label key={key}>
            {tr(label)}
            <output>
              {Number(s[key]).toFixed(key === "rate" ? 2 : 1)}
              {key === "rate" ? "×" : key === "pitch" ? " st" : ""}
            </output>
            <input
              aria-label={tr(label)}
              type="range"
              min={min}
              max={max}
              step={step}
              value={s[key]}
              onChange={(e) => change({ [key]: Number(e.target.value) })}
            />
          </label>
        ))}
      </div>
      <label>
        {tr("Преамп")} <output>{s.preamp} dB</output>
        <input
          aria-label={tr("Преамп")}
          type="range"
          min={-24}
          max={12}
          step={0.5}
          value={s.preamp}
          onChange={(e) => change({ preamp: Number(e.target.value) })}
        />
      </label>
      <label>
        <input
          type="checkbox"
          checked={s.autoPreamp}
          onChange={(e) => change({ autoPreamp: e.target.checked })}
        />
        {tr("Автоматический запас громкости")}
      </label>
      <div className="button-row">
        <button
          className="secondary-button"
          disabled={!currentTrack()}
          onClick={() =>
            task(async () => {
              const t = currentTrack();
              if (!t) return;
              await saveTrack(t);
              const effects = Object.fromEntries(
                sliders.map(([k]) => [k, s[k]]),
              ) as unknown as EffectSettings;
              await db.tracks.update(t.id, { effects, updatedAt: Date.now() });
              usePlayer.getState().set({ trackEffects: effects });
              await applyEqualizer();
              notify(tr("Эффекты сохранены для трека"));
            })
          }
        >
          {tr("Запомнить для этого трека")}
        </button>
        <button
          className="text-button"
          disabled={!currentTrack()}
          onClick={() =>
            task(async () => {
              const t = currentTrack();
              if (t)
                await db.tracks.update(t.id, {
                  effects: undefined,
                  updatedAt: Date.now(),
                });
              usePlayer.getState().set({ trackEffects: null });
              await applyEqualizer();
              notify(tr("Привязка эффектов удалена"));
            })
          }
        >
          {tr("Убрать привязку")}
        </button>
      </div>
      <details>
        <summary>Equalizer APO / GraphicEQ</summary>
        <label className="field">
          GraphicEQ
          <textarea
            value={apo}
            onChange={(e) => setApo(e.target.value)}
            maxLength={20000}
            placeholder={exportGraphicEQ(s.eq)}
          />
        </label>
        <div className="button-row">
          <button
            className="secondary-button"
            onClick={() =>
              task(async () =>
                change({ eq: parseGraphicEQ(apo), eqEnabled: true }),
              )
            }
          >
            {tr("Импортировать")}
          </button>
          <button
            className="secondary-button"
            onClick={() => setApo(exportGraphicEQ(s.eq))}
          >
            {tr("Экспортировать")}
          </button>
        </div>
      </details>
    </section>
  );
}
