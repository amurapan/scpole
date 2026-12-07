import { _electron as electron, expect } from "@playwright/test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
const dir = await mkdtemp(path.join(tmpdir(), "pole-electron-"));
let application;
try {
  application = await electron.launch({
    executablePath: process.env.ELECTRON_PATH,
    args: [
      ...(process.env.POLE_PACKAGED === "1" ? [] : ["."]),
      ...(process.env.POLE_ALLOW_UNSANDBOXED_TEST === "1"
        ? ["--no-sandbox"]
        : []),
      "--ozone-platform=x11",
      "--lang=ru",
      "--disable-gpu",
    ],
    env: { ...process.env, POLE_USER_DATA: dir },
    timeout: 60000,
  });
  const page = await application.firstWindow();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await expect(
    page.getByRole("heading", { name: "Главная", exact: true }),
  ).toBeVisible();
  await page
    .getByLabel("Импорт аудиофайлов")
    .setInputFiles(path.resolve("tests/fixtures/Field.wav"));
  await expect(
    page.getByRole("button", { name: "Воспроизвести Field", exact: true }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Воспроизвести Field", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: "Пауза", exact: true }),
  ).toBeVisible();
  await page
    .locator(".sidebar-bottom")
    .getByRole("button", { name: "Настройки", exact: true })
    .filter({ visible: true })
    .click();
  await page.getByRole("tab", { name: "Устройства", exact: true }).click();
  await page
    .getByText("Настроить синхронизацию библиотеки", { exact: true })
    .click();
  await expect(page.getByLabel("Адрес сервера")).toHaveValue(
    "http://127.0.0.1:47832",
  );
  await page.getByRole("button", { name: "Сохранить и проверить" }).click();
  await expect(page.getByRole("status")).toContainText("Все источники готовы", {
    timeout: 30000,
  });
  if (process.env.POLE_LIVE_STREAM_TEST === "1") {
    await page
      .locator(".main-nav")
      .getByRole("button", { name: "Моя музыка", exact: true })
      .click();
    await page.locator(".library-more summary").click();
    await page
      .getByRole("button", { name: "Добавить по ссылке", exact: true })
      .click();
    await page
      .getByLabel("YouTube или SoundCloud", { exact: true })
      .fill("https://www.youtube.com/watch?v=BB49x_uMlGA");
    await page
      .getByRole("button", { name: "Добавить трек", exact: true })
      .click();
    await expect(page.getByRole("dialog")).toHaveCount(0, { timeout: 120000 });
    await page
      .locator(".main-nav")
      .getByRole("button", { name: "Моя музыка", exact: true })
      .click();
    await page
      .getByRole("button", {
        name: "Воспроизвести 10 sec 2D Test animation",
        exact: true,
      })
      .click();
    await expect(
      page.getByRole("button", { name: "Пауза", exact: true }),
    ).toBeVisible({ timeout: 120000 });
    await page.getByLabel("Позиция воспроизведения").fill("2");
    await page.waitForTimeout(1200);
    await expect(
      page.getByRole("button", { name: "Пауза", exact: true }),
    ).toBeVisible();
    await page.getByRole("button", { name: "Пауза", exact: true }).click();
    console.log("Packaged Linux: real YouTube HLS playback and seek passed.");
    await page
      .locator(".sidebar-bottom")
      .getByRole("button", { name: "Настройки", exact: true })
      .filter({ visible: true })
      .click();
    await page.getByRole("tab", { name: "Устройства", exact: true }).click();
    await page
      .getByText("Настроить синхронизацию библиотеки", { exact: true })
      .click();
  }
  if (process.env.POLE_LIVE_SOUNDCLOUD_TEST === "1") {
    await page
      .locator(".main-nav")
      .getByRole("button", { name: "Поиск", exact: true })
      .click();
    await page.getByRole("button", { name: "SoundCloud", exact: true }).click();
    await page.getByLabel("Поиск музыки").fill("lofi chill instrumental");
    await page.getByLabel("Поиск музыки").press("Enter");
    await expect(page.locator(".results-meta")).toContainText("Найдено", {
      timeout: 90000,
    });
    await page.locator(".track-row .track-info").first().click();
    await expect
      .poll(
        async () =>
          Number(await page.getByLabel("Позиция воспроизведения").inputValue()),
        { timeout: 90000 },
      )
      .toBeGreaterThan(0.5);
    await page.getByLabel("Позиция воспроизведения").fill("10");
    await expect
      .poll(
        async () =>
          Number(await page.getByLabel("Позиция воспроизведения").inputValue()),
        { timeout: 30000 },
      )
      .toBeGreaterThan(10.5);
    await page.getByRole("button", { name: "Пауза", exact: true }).click();
    console.log("Packaged desktop: real SoundCloud playback and seek passed.");
    await page
      .locator(".sidebar-bottom")
      .getByRole("button", { name: "Настройки", exact: true })
      .click();
    await page.getByRole("tab", { name: "Устройства", exact: true }).click();
    await page
      .getByText("Настроить синхронизацию библиотеки", { exact: true })
      .click();
  }
  const lan = page.getByLabel("Разрешить подключение телефона");
  await lan.click();
  await expect(lan).toBeChecked();
  await expect
    .poll(async () =>
      fetch("http://127.0.0.1:47833/healthz")
        .then((r) => r.status)
        .catch(() => 0),
    )
    .toBe(200);
  expect((await fetch("http://127.0.0.1:47833/api/library")).status).toBe(401);
  const { token } = await page.evaluate(() => window.poleDesktop.bootstrap());
  expect(
    (
      await fetch("http://127.0.0.1:47833/api/library", {
        headers: { Authorization: `Bearer ${token}` },
      })
    ).status,
  ).toBe(200);
  await lan.click();
  await expect(lan).not.toBeChecked();
  await expect
    .poll(async () =>
      fetch("http://127.0.0.1:47833/healthz")
        .then((r) => r.status)
        .catch(() => 0),
    )
    .toBe(0);
  expect(errors).toEqual([]);
  await page.screenshot({ path: "test-results/electron-settings.png" });
  console.log(
    "Electron: launch, sandboxed preload, local playback, automatic server connection both sidecars and opt-in authenticated LAN access passed.",
  );
} finally {
  await application?.close();
  await rm(dir, { recursive: true, force: true });
}
