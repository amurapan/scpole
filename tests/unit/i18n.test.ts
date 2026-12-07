import { afterEach, expect, test } from "vitest";
import {
  detectLanguage,
  languages,
  setLanguage,
  tr,
  getLocale,
} from "../../src/core/i18n";
import { formatCount } from "../../src/core/model";
import ru from "../../src/locales/ru.json";
const catalogs = import.meta.glob<{ default: Record<string, string> }>(
  "../../src/locales/*.json",
);
afterEach(() => setLanguage("ru"));
test("matches device languages and falls back to English", () => {
  expect(detectLanguage(["zh-TW", "en-US"])).toBe("zh");
  expect(detectLanguage(["nl-NL", "pt-BR"])).toBe("pt");
  expect(detectLanguage(["nl-NL"])).toBe("en");
});
test("all 15 offline catalogs have complete keys and unchanged placeholders", async () => {
  expect(languages).toHaveLength(15);
  for (const { code } of languages) {
    const data = (await catalogs[`../../src/locales/${code}.json`]()).default;
    expect(Object.keys(data).sort(), code).toEqual(Object.keys(ru).sort());
    for (const [key, value] of Object.entries(data)) {
      expect(value.trim().length, `${code}: ${key}`).toBeGreaterThan(0);
      expect(value.match(/\{\d+\}/g)?.sort() || [], `${code}: ${key}`).toEqual(
        key.match(/\{\d+\}/g)?.sort() || [],
      );
    }
  }
});
test("switches existing UI strings, retains user values and formats counts", async () => {
  await setLanguage("en");
  expect(getLocale()).toBe("en");
  expect(tr("Настройки")).toBe("Settings");
  expect(tr("Добавлено: {0}{1}", { 0: 3, 1: " · $& {9} пользователь" })).toBe(
    "Added: 3 · $& {9} пользователь",
  );
  expect(formatCount(1)).toBe("1 track");
  expect(formatCount(12)).toBe("12 tracks");
  await setLanguage("ru");
  expect(formatCount(21)).toBe("21 трек");
});
