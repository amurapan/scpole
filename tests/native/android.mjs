// Run only on an explicitly selected disposable Android test device.
// ANDROID_SERIAL=emulator-5572 node tests/native/android.mjs
import { _android, expect } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { mkdir } from "node:fs/promises";
const serial = process.env.ANDROID_SERIAL;
if (!serial) throw Error("Set ANDROID_SERIAL to a disposable test emulator");
const adb = (...args) =>
  execFileSync("adb", ["-s", serial, ...args], { encoding: "utf8" }).trim();
const devices = await _android.devices();
let device = devices.find((d) => d.serial() === serial);
if (!device) throw Error("Selected test device is unavailable");
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
function wav(seconds, frequency) {
  const rate = 16000,
    n = seconds * rate,
    buffer = Buffer.alloc(44 + n * 2);
  buffer.write("RIFF");
  buffer.writeUInt32LE(36 + n * 2, 4);
  buffer.write("WAVEfmt ", 8);
  buffer.writeUInt32LE(16, 16);
  buffer.writeUInt16LE(1, 20);
  buffer.writeUInt16LE(1, 22);
  buffer.writeUInt32LE(rate, 24);
  buffer.writeUInt32LE(rate * 2, 28);
  buffer.writeUInt16LE(2, 32);
  buffer.writeUInt16LE(16, 34);
  buffer.write("data", 36);
  buffer.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++)
    buffer.writeInt16LE(
      Math.round(Math.sin((i / rate) * Math.PI * 2 * frequency) * 1000),
      44 + i * 2,
    );
  return buffer.toString("base64");
}
let page;
const activity = "app.pole.music/.MainActivity";
const connect = async () => {
  await device.webView({ pkg: "app.pole.music" });
  const views = device.webViews().filter((v) => v.pkg() === "app.pole.music");
  return views.at(-1).page();
};
const nativeState = () =>
  page.evaluate(() => window.Capacitor.Plugins.PoleAudio.getState());
const originalScale = adb("shell", "settings", "get", "system", "font_scale");
try {
  adb("shell", "input", "keyevent", "KEYCODE_WAKEUP");
  adb("shell", "wm", "dismiss-keyguard");
  adb("shell", "am", "force-stop", "app.pole.music");
  adb("shell", "am", "start", "-n", activity);
  await pause(2000);
  page = await connect();
  // A WebView can exist before React, the native bridge and Dexie are ready.
  // Wait for an actual screen before resetting a fresh emulator's library.
  await expect(
    page.locator(".main-nav,.mobile-nav").filter({ visible: true }).first(),
  ).toBeVisible({ timeout: 60000 });
  if (process.env.POLE_RESET_TEST_LIBRARY === "1") {
    await page.evaluate(async () => {
      await window.Capacitor.Plugins.PoleAudio.stop();
      await new Promise((resolve, reject) => {
        const request = indexedDB.open("pole-music");
        request.onsuccess = () => {
          const database = request.result,
            names = [...database.objectStoreNames];
          if (!names.length) {
            database.close();
            resolve();
            return;
          }
          try {
            const transaction = database.transaction(names, "readwrite");
            for (const name of names) transaction.objectStore(name).clear();
            transaction.oncomplete = () => {
              database.close();
              resolve();
            };
            transaction.onerror = () => {
              database.close();
              reject(transaction.error);
            };
            transaction.onabort = () => {
              database.close();
              reject(transaction.error);
            };
          } catch (error) {
            database.close();
            reject(error);
          }
        };
        request.onerror = reject;
      });
      localStorage.clear();
      localStorage.setItem(
        "pole-settings",
        JSON.stringify({
          version: 1,
          state: { language: "ru", autoSync: false },
        }),
      );
    });
    await page.reload();
  }

  await expect(
    page.getByRole("heading", { name: "Главная", exact: true }),
  ).toBeVisible({ timeout: 30000 });
  await page.evaluate(
    ({ a, b }) => {
      const transfer = new DataTransfer();
      for (const [name, base64] of [
        ["Alpha.wav", a],
        ["Beta.wav", b],
      ]) {
        const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
        transfer.items.add(new File([bytes], name, { type: "audio/wav" }));
      }
      const input = document.querySelector(
        'input[aria-label="Импорт аудиофайлов"]',
      );
      input.files = transfer.files;
      input.dispatchEvent(new Event("change", { bubbles: true }));
    },
    { a: wav(9, 220), b: wav(40, 330) },
  );
  await page.getByRole("button", { name: "Моя музыка", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Воспроизвести Alpha", exact: true }),
  ).toBeVisible({ timeout: 30000 });
  await expect(
    page.getByRole("button", { name: "Воспроизвести Beta", exact: true }),
  ).toBeVisible({ timeout: 30000 });
  await page.getByLabel("Сортировка треков").selectOption("title");
  await page
    .getByRole("button", { name: "Воспроизвести Alpha", exact: true })
    .click();
  await expect
    .poll(async () => (await nativeState()).playing, { timeout: 15000 })
    .toBe(true);
  await expect
    .poll(async () => (await nativeState()).position)
    .toBeGreaterThan(0.5);
  await expect.poll(async () => (await nativeState()).trackIds.length).toBe(2);
  console.log("PASS: native import and ExoPlayer playback");
  adb("shell", "input", "keyevent", "KEYCODE_HOME");
  adb("shell", "input", "keyevent", "KEYCODE_SLEEP");
  await pause(11500);
  const session = adb("shell", "dumpsys", "media_session");
  if (!session.includes("Beta") || !/state=(?:PLAYING\(3\)|3)/.test(session))
    throw Error("Background transition did not play Beta");
  console.log(
    "PASS: background playback and automatic next track with screen off",
  );
  adb("shell", "input", "keyevent", "KEYCODE_WAKEUP");
  adb("shell", "wm", "dismiss-keyguard");
  adb("shell", "am", "start", "-n", activity);
  await expect
    .poll(async () => (await nativeState()).index, { timeout: 15000 })
    .toBe(1);
  await expect(
    page.getByRole("button", { name: "Развернуть плеер" }),
  ).toContainText("Beta");
  await page.evaluate(() =>
    window.Capacitor.Plugins.PoleAudio.setSleep({ seconds: 4 }),
  );
  adb("shell", "input", "keyevent", "KEYCODE_HOME");
  await pause(5500);
  if (!/state=(?:PAUSED\(2\)|2)/.test(adb("shell", "dumpsys", "media_session")))
    throw Error("Native sleep timer failed");
  console.log("PASS: native sleep timer while backgrounded");
  adb("shell", "am", "start", "-n", activity);
  await page.evaluate(() => window.Capacitor.Plugins.PoleAudio.play());
  await expect.poll(async () => (await nativeState()).playing).toBe(true);
  const before = await page.evaluate(() => performance.timeOrigin);
  adb(
    "shell",
    "settings",
    "put",
    "system",
    "font_scale",
    originalScale === "1.15" ? "1.1" : "1.15",
  );
  await pause(2500);
  await device.close();
  device = (await _android.devices()).find((d) => d.serial() === serial);
  page = await connect();
  await expect
    .poll(() => page.evaluate(() => performance.timeOrigin), { timeout: 20000 })
    .not.toBe(before);
  await expect(
    page.getByRole("button", { name: "Развернуть плеер" }),
  ).toContainText("Beta", { timeout: 20000 });
  await expect(
    page.getByRole("button", { name: "Пауза", exact: true }),
  ).toBeVisible();
  console.log("PASS: activity recreation reconnects to native queue");
  adb("shell", "input", "keyevent", "KEYCODE_MEDIA_PAUSE");
  await expect.poll(async () => (await nativeState()).playing).toBe(false);
  adb("shell", "input", "keyevent", "KEYCODE_MEDIA_PLAY");
  await expect.poll(async () => (await nativeState()).playing).toBe(true);
  console.log("PASS: Android media buttons");
  await mkdir("test-results", { recursive: true });
  await page.screenshot({ path: "test-results/android-native.png" });
  await page.evaluate(() => window.Capacitor.Plugins.PoleAudio.stop());
  console.log("Android native smoke passed");
} finally {
  adb(
    "shell",
    "settings",
    "put",
    "system",
    "font_scale",
    originalScale === "null" ? "1.0" : originalScale,
  );
  await device.close();
}
