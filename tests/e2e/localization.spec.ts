import { navigate, libraryAction, openDiscover, like } from "./navigation";
import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";
const codes = "ru en es fr ja zh pt de it ko ar hi tr id uk".split(" ");
const dictionary = (code: string) =>
  JSON.parse(readFileSync(`src/locales/${code}.json`, "utf8")) as Record<
    string,
    string
  >;
test("all 15 languages switch without reload, persist, and fit mobile/desktop", async ({
  page,
}, info) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/");
  await page
    .getByLabel("Импорт аудиофайлов")
    .setInputFiles("tests/fixtures/Field.wav");
  await page
    .getByRole("button", { name: "Воспроизвести Field", exact: true })
    .click();
  await page
    .locator(".topbar-actions,.sidebar-bottom")
    .getByRole("button", { name: "Настройки", exact: true })
    .filter({ visible: true })
    .click();
  await page
    .getByRole("tab", { name: "Оформление и язык", exact: true })
    .click();
  for (const code of codes) {
    await page.locator(".language-card select").selectOption(code);
    await expect(page.locator("html")).toHaveAttribute("lang", code);
    await expect(page.locator("html")).toHaveAttribute(
      "dir",
      code === "ar" ? "rtl" : "ltr",
    );
    const d = dictionary(code);
    await expect(page.locator(".settings-page h1")).toHaveText(
      d["Оформление и язык"],
    );
    await expect(page.locator(".now-playing strong")).toHaveText("Field");
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      code,
    ).toBe(true);
    if (["ru", "en", "ar", "ja"].includes(code))
      await page.screenshot({
        path: `.tools/settings-${code}-${info.project.name}-1.4.png`,
        fullPage: true,
      });
  }
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("lang", "uk");
  expect(errors).toEqual([]);
});
test("discovery, library recap placement, focus styling and expanded player", async ({
  page,
}, info) => {
  await page.goto("/");
  await expect(page.getByRole("button", { name: /Моё Поле/ })).toHaveCount(0);
  await navigate(page, "Поиск");
  await expect(page.locator(".genre-grid button")).toHaveCount(8);
  await page.getByLabel("Поиск музыки").focus();
  expect(
    await page
      .getByLabel("Поиск музыки")
      .evaluate((el) => getComputedStyle(el).outlineStyle),
  ).toBe("none");
  await page.screenshot({
    path: `.tools/discovery-${info.project.name}-1.4.png`,
    fullPage: true,
  });
  await page
    .getByLabel("Импорт аудиофайлов")
    .setInputFiles("tests/fixtures/Field.wav");
  await page.locator(".library-more summary").click();
  await expect(page.locator(".library-more")).toContainText("Моё Поле");
  await page.locator(".library-more summary").click();
  await page.screenshot({
    path: `.tools/library-${info.project.name}-1.4.png`,
    fullPage: true,
  });
  await page
    .getByRole("button", { name: "Воспроизвести Field", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Развернуть плеер", exact: true })
    .click();
  const dialog = page.getByRole("dialog", { name: "Плеер", exact: true });
  await expect(dialog).toBeVisible();
  await expect(
    dialog.getByRole("heading", { name: "Field", exact: true }),
  ).toBeVisible();
  expect(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(
    true,
  );
  await page.screenshot({ path: `.tools/player-${info.project.name}-1.4.png` });
  await page.keyboard.press("Shift+Tab");
  expect(
    await dialog.evaluate((el) => el.contains(document.activeElement)),
  ).toBe(true);
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
});
