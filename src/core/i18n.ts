import { useSyncExternalStore } from "react";
export const languages = [
  { code: "ru", name: "Русский" },
  { code: "en", name: "English" },
  { code: "es", name: "Español" },
  { code: "fr", name: "Français" },
  { code: "ja", name: "日本語" },
  { code: "zh", name: "简体中文" },
  { code: "pt", name: "Português" },
  { code: "de", name: "Deutsch" },
  { code: "it", name: "Italiano" },
  { code: "ko", name: "한국어" },
  { code: "ar", name: "العربية" },
  { code: "hi", name: "हिन्दी" },
  { code: "tr", name: "Türkçe" },
  { code: "id", name: "Bahasa Indonesia" },
  { code: "uk", name: "Українська" },
] as const;
export type Language = (typeof languages)[number]["code"];
export type LanguagePreference = Language | "system";
const supported = new Set<string>(languages.map((l) => l.code));
export function detectLanguage(candidates: readonly string[]): Language {
  for (const candidate of candidates) {
    const code = candidate.toLowerCase().split(/[-_]/)[0];
    if (supported.has(code)) return code as Language;
  }
  return "en";
}
let locale: Language = "ru";
let messages: Record<string, string> = {};
let request = 0;
const listeners = new Set<() => void>();
const catalogs = import.meta.glob<{ default: Record<string, string> }>(
  "../locales/*.json",
);
export const getLocale = () => locale;
export const useLocale = () =>
  useSyncExternalStore(
    (fn) => {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    getLocale,
    getLocale,
  );
export async function setLanguage(preference: LanguagePreference) {
  const id = ++request;
  const next =
    preference === "system"
      ? detectLanguage(
          typeof navigator === "undefined" ? ["ru"] : navigator.languages,
        )
      : preference;
  const loaded =
    next === "ru" ? {} : (await catalogs[`../locales/${next}.json`]()).default;
  if (id !== request) return;
  locale = next;
  messages = loaded;
  if (typeof document !== "undefined") {
    document.documentElement.lang = locale;
    document.documentElement.dir = locale === "ar" ? "rtl" : "ltr";
    document.title = locale === "ru" ? "Поле — музыка рядом" : "Pole — Music";
  }
  for (const fn of listeners) fn();
}
export function tr(
  message: string,
  values: Record<string, unknown> = {},
): string {
  const text = messages[message] || message;
  return text.replace(/\{(\d+)\}/g, (placeholder, key) =>
    Object.hasOwn(values, key) ? String(values[key] ?? "") : placeholder,
  );
}
export function localizeError(message: string) {
  if (message.includes("ERROR_CODE_IO_BAD_HTTP_STATUS"))
    return tr(
      "Источник отклонил аудиопоток. Попробуй ещё раз или выбери другую запись этого трека.",
    );
  if (/ERROR_CODE_IO_NETWORK|Failed to fetch|NetworkError/.test(message))
    return tr(
      "Нет соединения с источником. Проверь интернет и попробуй ещё раз.",
    );
  if (/ERROR_CODE_/.test(message))
    return tr(
      "Не удалось воспроизвести эту запись. Попробуй другой трек или источник.",
    );
  return tr(message);
}
