import { useState } from "react";
import {
  languages,
  setLanguage,
  tr,
  useLocale,
  type LanguagePreference,
} from "../core/i18n";
import { useSettings } from "../core/settings";
import { report, useUI } from "../core/ui";
export function LanguageSelect() {
  useLocale();
  const prefs = useSettings();
  const [busy, setBusy] = useState(false);
  return (
    <select
      dir="auto"
      aria-label={tr("Язык приложения")}
      disabled={busy}
      value={prefs.language}
      onChange={async (e) => {
        const language = e.target.value as LanguagePreference;
        setBusy(true);
        try {
          await setLanguage(language);
          prefs.set({ language });
          useUI.setState({ message: null });
        } catch (error) {
          report(error);
        } finally {
          setBusy(false);
        }
      }}
    >
      <option value="system">{tr("Язык устройства")}</option>
      {languages.map((l) => (
        <option key={l.code} value={l.code} lang={l.code}>
          {l.name}
        </option>
      ))}
    </select>
  );
}
