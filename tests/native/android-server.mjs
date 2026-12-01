// Requires the disposable emulator and local test backend on port 47833.
import { _android, expect } from "@playwright/test";
import { readFile, mkdir } from "node:fs/promises";
import { execFileSync } from "node:child_process";
const serial = process.env.ANDROID_SERIAL;
if (!serial) throw Error("Set ANDROID_SERIAL to a disposable emulator");
const token = (
  await readFile(
    process.env.POLE_TEST_TOKEN_FILE || ".tools/lan-qa/access-token",
    "utf8",
  )
).trim();
const device = (await _android.devices()).find((d) => d.serial() === serial);
const adb = (...args) =>
  execFileSync("adb", ["-s", serial, ...args], { encoding: "utf8" });
const page = await (await device.webView({ pkg: "app.pole.music" })).page();
const state = () =>
  page.evaluate(() => window.Capacitor.Plugins.PoleAudio.getState());
try {
  await page
    .getByRole("button", { name: "Настройки", exact: true })
    .filter({ visible: true })
    .click();
  await page
    .getByText("Настроить синхронизацию библиотеки", { exact: true })
    .click();
  await page
    .getByLabel("Адрес сервера", { exact: true })
    .fill("http://10.0.2.2:47833");
  await page.getByLabel("Ключ доступа", { exact: true }).fill(token);
  await page
    .getByRole("button", { name: "Сохранить и проверить", exact: true })
    .click();
  await expect(page.locator(".toast")).toContainText("Все источники готовы", {
    timeout: 45000,
  });
  console.log("PASS: Android connects to LAN backend through native HTTP");
  await page
    .getByRole("button", { name: "Синхронизировать", exact: true })
    .click();
  await expect(page.locator(".toast")).toContainText(
    "Библиотека синхронизирована",
    { timeout: 30000 },
  );
  const library = await fetch("http://127.0.0.1:47833/api/library", {
    headers: { Authorization: `Bearer ${token}` },
  }).then((r) => r.json());
  if (!library.library.tracks.some((t) => t.title === "Alpha"))
    throw Error("Android audio upload or library sync failed");
  console.log("PASS: native binary audio uploads and library synchronization");
  await page.getByRole("button", { name: "Добавить", exact: true }).click();
  await page
    .getByLabel("YouTube или SoundCloud", { exact: true })
    .fill("https://www.youtube.com/watch?v=BB49x_uMlGA");
  await page
    .getByRole("button", { name: "Добавить трек", exact: true })
    .click();
  await expect(page.locator(".toast")).toContainText("Трек добавлен", {
    timeout: 120000,
  });
  await page.getByRole("button", { name: "Моя музыка", exact: true }).click();
  const row = page.getByRole("listitem").filter({ hasText: "10 sec" }).first();
  await expect(row).toBeVisible({ timeout: 15000 });
  await row.locator(".track-number").click();
  await expect
    .poll(async () => (await state()).playing, { timeout: 180000 })
    .toBe(true);
  await expect
    .poll(async () => (await state()).position, { timeout: 15000 })
    .toBeGreaterThan(0.5);
  console.log(
    "PASS: real YouTube audio through LAN server in native ExoPlayer",
  );
  await page.evaluate(() => window.Capacitor.Plugins.PoleAudio.pause());
  await row.locator('button[aria-label^="Действия:"]').click();
  await page
    .getByRole("button", { name: "Сохранить офлайн", exact: true })
    .click();
  await expect(page.locator(".toast")).toContainText("Доступно без интернета", {
    timeout: 180000,
  });
  adb("shell", "svc", "wifi", "disable");
  adb("shell", "svc", "data", "disable");
  await row.locator(".track-number").click();
  await expect
    .poll(async () => (await state()).playing, { timeout: 15000 })
    .toBe(true);
  await expect.poll(async () => (await state()).position).toBeGreaterThan(0.5);
  console.log("PASS: downloaded source audio plays with network disabled");
  await mkdir("test-results", { recursive: true });
  await page.screenshot({ path: "test-results/android-online.png" });
  await page.evaluate(() => window.Capacitor.Plugins.PoleAudio.stop());
  console.log("Android LAN and source integration passed");
} finally {
  adb("shell", "svc", "wifi", "enable");
  adb("shell", "svc", "data", "enable");
  await device.close();
}
