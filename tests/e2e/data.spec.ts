import { navigate, libraryAction, openDiscover, like } from "./navigation";
import { test, expect, type Page } from "@playwright/test";
import path from "node:path";
async function settings(page: Page) {
  await page
    .locator(".topbar-actions,.sidebar-bottom")
    .getByRole("button", { name: "Настройки", exact: true })
    .filter({ visible: true })
    .click();
}
async function connect(page: Page) {
  await settings(page);
  await page.getByRole("tab", { name: "Устройства", exact: true }).click();
  await page
    .getByText("Настроить синхронизацию библиотеки", { exact: true })
    .click();
  await page
    .getByLabel("Адрес сервера", { exact: true })
    .fill("http://127.0.0.1:47839");
  await page
    .getByLabel("Ключ доступа", { exact: true })
    .fill("pole-test-key-with-at-least-24-characters");
  await page.getByRole("button", { name: "Сохранить и проверить" }).click();
  await expect(
    page.getByRole("status").filter({ hasText: "Сервер подключён" }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Синхронизировать", exact: true })
    .click();
  await expect(
    page.getByRole("status").filter({ hasText: "Библиотека синхронизирована" }),
  ).toBeVisible();
}
test("a second device receives library and plays synchronized audio", async ({
  page,
  browser,
}) => {
  await page.goto("/");
  await page
    .getByLabel("Импорт аудиофайлов")
    .setInputFiles(path.resolve("tests/fixtures/Field.wav"));
  await expect(
    page.getByRole("button", { name: "Воспроизвести Field", exact: true }),
  ).toBeVisible();
  await like(page, "Field");
  await connect(page);
  const other = await browser.newContext({ locale: "ru-RU" });
  const second = await other.newPage();
  await second.goto("http://127.0.0.1:5198");
  await connect(second);
  await second
    .getByRole("button", { name: /^(Медиатека|Моя музыка)$/ })
    .filter({ visible: true })
    .click();
  await second
    .getByRole("button", { name: "Действия: Field", exact: true })
    .click();
  await expect(
    second
      .getByRole("dialog")
      .getByRole("button", { name: "Убрать из любимых", exact: true }),
  ).toBeVisible();
  await second.keyboard.press("Escape");
  await second
    .getByRole("button", { name: "Воспроизвести Field", exact: true })
    .click();
  await expect(
    second.getByRole("button", { name: "Пауза", exact: true }),
  ).toBeVisible();
  await other.close();
});
test("backup transfers playlists and audio into an empty device", async ({
  page,
  browser,
}, info) => {
  await page.goto("/");
  await page
    .getByLabel("Импорт аудиофайлов")
    .setInputFiles(path.resolve("tests/fixtures/Field.wav"));
  await expect(
    page.getByRole("button", { name: "Воспроизвести Field", exact: true }),
  ).toBeVisible();
  await settings(page);
  await page.getByRole("tab", { name: "Загрузки", exact: true }).click();
  await page.getByLabel("Включить аудиофайлы в резервную копию").check();
  const downloading = page.waitForEvent("download");
  await page.getByRole("button", { name: "Экспорт ZIP" }).click();
  const download = await downloading;
  const backup = info.outputPath("backup.zip");
  await download.saveAs(backup);
  const other = await browser.newContext({ locale: "ru-RU" });
  const second = await other.newPage();
  await second.goto("http://127.0.0.1:5198");
  await settings(second);
  await second.getByRole("tab", { name: "Загрузки", exact: true }).click();
  await second
    .locator('input[type=file][accept=".zip,application/zip"]')
    .setInputFiles(backup);
  await expect(second.getByRole("status")).toContainText(
    "Восстановлено треков: 1",
  );
  await second
    .getByRole("button", { name: /^(Медиатека|Моя музыка)$/ })
    .filter({ visible: true })
    .click();
  await second
    .getByRole("button", { name: "Воспроизвести Field", exact: true })
    .click();
  await expect(
    second.getByRole("button", { name: "Пауза", exact: true }),
  ).toBeVisible();
  await other.close();
});
test("mobile library exposes playlists and deleting a queued track keeps the player consistent", async ({
  page,
}) => {
  await page.goto("/");
  await page
    .getByLabel("Импорт аудиофайлов")
    .setInputFiles(path.resolve("tests/fixtures/Field.wav"));
  await expect(
    page.getByRole("button", { name: "Воспроизвести Field", exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Плейлисты", exact: true }).click();
  await page
    .getByRole("button", { name: "Создать плейлист", exact: true })
    .filter({ visible: true })
    .last()
    .click();
  await page.getByLabel("Название", { exact: true }).fill("Вечер");
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Создать плейлист", exact: true })
    .click();
  await expect(page.getByRole("heading", { name: "Вечер" })).toBeVisible();
  await page.getByRole("button", { name: "Открыть медиатеку" }).click();
  await page.getByRole("button", { name: "Треки", exact: true }).click();
  await page
    .getByRole("button", { name: "Воспроизвести Field", exact: true })
    .click();
  await page.getByRole("button", { name: "Действия: Field" }).click();
  await page.getByRole("button", { name: "Удалить из библиотеки" }).click();
  await page.getByRole("button", { name: "Удалить", exact: true }).click();
  await expect(page.locator(".player-bar")).toBeHidden();
  await expect(
    page.getByRole("button", { name: "Воспроизвести Field", exact: true }),
  ).toHaveCount(0);
});
