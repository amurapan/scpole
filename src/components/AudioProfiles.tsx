import { useEffect, useState } from "react";
import { Capacitor } from "@capacitor/core";
import { useSettings } from "../core/settings";
import { applyEqualizer, NativeAudio } from "../core/player";
import { task, notify } from "../core/ui";
import { tr } from "../core/i18n";
const native = NativeAudio;
export function AudioProfiles() {
  const s = useSettings();
  const [route, setRoute] = useState(""),
    [name, setName] = useState("");
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    let alive = true;
    const read = () =>
      native
        .getAudioRoute()
        .then((r) => {
          if (alive) setRoute(r.name);
        })
        .catch(() => {});
    void read();
    const timer = setInterval(() => void read(), 3000);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, []);
  useEffect(() => {
    if (!route) return;
    const profile = useSettings.getState().eqProfiles[route];
    if (profile) {
      useSettings.getState().set(profile);
      task(applyEqualizer);
    }
  }, [route]);
  useEffect(() => {
    if (Capacitor.isNativePlatform())
      void native.setAudioProfiles({ profiles: s.eqProfiles }).catch(() => {});
  }, [s.eqProfiles]);
  return (
    <div className="audio-profiles">
      <h3>{tr("Профили звука")}</h3>
      {route && (
        <p>
          {tr("Подключённое устройство")}: {route}
        </p>
      )}
      <label>
        {tr("Название профиля")}
        <input
          value={name}
          maxLength={100}
          onChange={(e) => setName(e.target.value)}
        />
      </label>
      <button
        disabled={!name.trim() && !route}
        onClick={() => {
          const key = name.trim() || route;
          s.set({
            eqProfiles: {
              ...s.eqProfiles,
              [key]: {
                eq: s.eq,
                eqEnabled: s.eqEnabled,
                normalize: s.normalize,
              },
            },
          });
          notify(tr("Профиль сохранён"));
        }}
      >
        {tr("Сохранить текущий звук")}
      </button>
      {route && (
        <button
          onClick={() =>
            s.set({
              eqProfiles: {
                ...s.eqProfiles,
                [route]: {
                  eq: s.eq,
                  eqEnabled: s.eqEnabled,
                  normalize: s.normalize,
                },
              },
            })
          }
        >
          {tr("Привязать к подключённым наушникам")}
        </button>
      )}
      {Object.entries(s.eqProfiles).map(([key, p]) => (
        <div className="button-row" key={key}>
          <button
            onClick={() => {
              s.set(p);
              task(applyEqualizer);
            }}
          >
            {key}
          </button>
          <button
            aria-label={tr("Удалить профиль")}
            onClick={() => {
              const profiles = { ...s.eqProfiles };
              delete profiles[key];
              s.set({ eqProfiles: profiles });
            }}
          >
            ×
          </button>
        </div>
      ))}
    </div>
  );
}
