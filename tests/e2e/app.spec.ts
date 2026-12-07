import { navigate, libraryAction, openDiscover, like } from "./navigation";
import { test, expect } from "@playwright/test";
import path from "node:path";
const audio = path.resolve("tests/fixtures/Field.wav");
test("local music: import, deduplicate, play, seek, like, playlist and reload", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: "Главная", exact: true }),
  ).toBeVisible();
  await page.getByLabel("Импорт аудиофайлов").setInputFiles(audio);
  await expect(
    page.getByRole("heading", { name: "Моя музыка", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Воспроизвести Field", exact: true }),
  ).toBeVisible();
  await page.getByLabel("Импорт аудиофайлов").setInputFiles(audio);
  await expect(
    page.getByRole("status").filter({ hasText: "Уже в библиотеке: 1" }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Воспроизвести Field", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: "Пауза", exact: true }),
  ).toBeVisible();
  await page.waitForTimeout(1200);
  await expect(page.getByLabel("Позиция воспроизведения")).not.toHaveValue("0");
  await page.getByLabel("Позиция воспроизведения").fill("0.2");
  await expect
    .poll(async () =>
      Number(await page.getByLabel("Позиция воспроизведения").inputValue()),
    )
    .toBeGreaterThan(0.5);
  await page.getByRole("button", { name: "Пауза", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Воспроизвести", exact: true }),
  ).toBeVisible();
  await like(page, "Field");
  await page.getByRole("button", { name: "Действия: Field" }).click();
  await expect(
    page
      .getByRole("dialog")
      .getByRole("button", { name: "Убрать из любимых", exact: true }),
  ).toBeVisible();
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Действия: Field" }).click();
  await page
    .getByRole("button", { name: "Добавить в плейлист", exact: true })
    .click();
  await page.getByRole("button", { name: "Создать новый плейлист" }).click();
  await page.getByLabel("Название", { exact: true }).fill("Дорога домой");
  await page
    .getByRole("button", { name: "Создать плейлист", exact: true })
    .last()
    .click();
  await expect(
    page.getByRole("heading", { name: "Дорога домой" }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Воспроизвести Field", exact: true }),
  ).toBeVisible();
  await page.reload();
  await expect(
    page.getByRole("button", { name: "Развернуть плеер" }),
  ).toContainText("Field");
  await page
    .getByRole("button", { name: "Воспроизвести", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: "Пауза", exact: true }),
  ).toBeVisible();
  expect(errors).toEqual([]);
});
test("responsive layout, dialog keyboard and theme", async ({ page }, info) => {
  await page.goto("/");
  await page.screenshot({
    path: `test-results/home-${info.project.name}.png`,
    fullPage: true,
  });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
  await libraryAction(page, "Добавить по ссылке");
  await expect(
    page.getByRole("dialog", { name: "Добавить музыку" }),
  ).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page
    .locator(".topbar-actions,.sidebar-bottom")
    .getByRole("button", { name: "Настройки", exact: true })
    .filter({ visible: true })
    .click();
  await page
    .getByRole("tab", { name: "Оформление и язык", exact: true })
    .click();
  await page.getByLabel("Светлая тема").click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
});
test("invalid source link gives useful error without adding a track", async ({
  page,
}) => {
  await page.goto("/");
  await libraryAction(page, "Добавить по ссылке");
  await page
    .getByLabel("YouTube или SoundCloud", { exact: true })
    .fill("https://example.com/music");
  await page
    .getByRole("button", { name: "Добавить трек", exact: true })
    .click();
  await expect(page.getByRole("alert")).toContainText("отдельный трек");
  await expect(page.getByRole("dialog")).toBeVisible();
});
