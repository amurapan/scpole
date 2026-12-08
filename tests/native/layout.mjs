// UI audit against the real Android WebView, system bars and Back button.
// Run on a disposable emulator after tests/native/android.mjs has imported audio.
import { chromium, expect } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";
const serial = process.env.ANDROID_SERIAL;
if (!serial) throw Error("Set ANDROID_SERIAL to a disposable test emulator");
const adb = (...args) =>
  execFileSync("adb", ["-s", serial, ...args], { encoding: "utf8" }).trim();
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const original = Object.fromEntries(
  ["font_scale", "accelerometer_rotation", "user_rotation"].map((key) => [
    key,
    adb("shell", "settings", "get", "system", key),
  ]),
);
const originalIme = adb(
  "shell",
  "settings",
  "get",
  "secure",
  "show_ime_with_hard_keyboard",
);
const dir = ".tools/native-layout-1.6.1";
await mkdir(dir, { recursive: true });
let browser, port;
try {
  adb("shell", "input", "keyevent", "KEYCODE_WAKEUP");
  adb("shell", "wm", "dismiss-keyguard");
  adb("shell", "am", "force-stop", "app.pole.music");
  adb("shell", "am", "start", "-W", "-n", "app.pole.music/.MainActivity");
  await delay(1500);
  const pid = adb("shell", "pidof", "app.pole.music");
  port = adb(
    "forward",
    "tcp:0",
    `localabstract:webview_devtools_remote_${pid}`,
  );
  browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`, {
    noDefaults: true,
  });
  const page = browser.contexts()[0].pages()[0];
  page.setDefaultTimeout(30000);
  await expect(page.locator(".mobile-nav")).toBeVisible();
  const shot = async (name) => {
    await delay(350);
    await writeFile(
      `${dir}/${name}.png`,
      execFileSync("adb", ["-s", serial, "exec-out", "screencap", "-p"]),
    );
    if (
      await page.evaluate(
        () => document.documentElement.scrollWidth > innerWidth + 1,
      )
    )
      throw Error("Horizontal overflow: " + name);
  };
  const back = () => adb("shell", "input", "keyevent", "KEYCODE_BACK");
  await page
    .locator(".topbar-actions")
    .getByRole("button", { name: "Настройки", exact: true })
    .click();
  await page
    .getByRole("tab", { name: "Оформление и язык", exact: true })
    .click();
  await page.getByLabel("Тёмная тема").click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await page
    .locator(".mobile-nav")
    .getByRole("button", { name: "Моя музыка", exact: true })
    .click();
  await expect(page.locator(".track-row").first()).toBeVisible();
  await page
    .getByRole("button", { name: "Воспроизвести Alpha", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: "Пауза", exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Пауза", exact: true }).click();
  await shot("library-dark");
  if (
    (await page
      .locator(".library-filters")
      .evaluate(
        (el) => getComputedStyle(el, "::-webkit-scrollbar").display,
      )) !== "none"
  )
    throw Error("Horizontal scrollbar visible in WebView");
  await page.locator(".library-more summary").click();
  back();
  await expect(page.locator(".library-more")).not.toHaveAttribute("open");
  await page
    .getByRole("button", { name: "Развернуть плеер", exact: true })
    .click();
  await expect(page.locator(".expanded-player")).toBeVisible();
  await page
    .locator(".expanded-player")
    .getByRole("button", { name: "Ещё", exact: true })
    .click();
  await expect(page.locator(".modal")).toBeVisible();
  back();
  await expect(page.locator(".modal")).toHaveCount(0);
  await expect(page.locator(".expanded-player")).toBeVisible();
  back();
  await expect(page.locator(".expanded-player")).toHaveCount(0);
  console.log(
    "PASS: Android Back closes library menu, nested dialog and player in order",
  );
  await page
    .locator(".topbar-actions")
    .getByRole("button", { name: "Настройки", exact: true })
    .click();
  await page
    .getByRole("tab", { name: "Оформление и язык", exact: true })
    .click();
  await page.getByLabel("Светлая тема").click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  await shot("settings-light");
  back();
  await expect(page.locator(".settings-nav")).toBeVisible();
  await page.getByRole("tab", { name: "Устройства", exact: true }).click();
  await page.locator(".handoff-card input[type=file]").scrollIntoViewIfNeeded();
  await shot("devices-light");
  back();
  await expect(page.locator(".settings-nav")).toBeVisible();
  console.log("PASS: light theme, settings subpage Back and device form width");
  await page
    .locator(".mobile-nav")
    .getByRole("button", { name: "Поиск", exact: true })
    .click();
  const fullHeight = await page.evaluate(() => innerHeight);
  adb("shell", "settings", "put", "secure", "show_ime_with_hard_keyboard", "1");
  await page.getByLabel("Поиск музыки").click();
  await page.getByLabel("Поиск музыки").fill("Harvey");
  await expect
    .poll(() => page.evaluate(() => innerHeight))
    .toBeLessThan(fullHeight - 100);
  const keyboardHeight = await page.evaluate(() => innerHeight);
  await shot("search-keyboard");
  back();
  // Some Android images reveal a navigation bar after dismissing the first
  // keyboard. Verify the IME and recovered space instead of assuming identical
  // system-bar visibility before and after input.
  await expect
    .poll(() =>
      /mInputShown=false/.test(adb("shell", "dumpsys", "input_method")),
    )
    .toBe(true);
  await expect
    .poll(() => page.evaluate(() => innerHeight))
    .toBeGreaterThan(keyboardHeight + 100);
  await expect(
    page.getByRole("heading", { name: "Поиск", exact: true }),
  ).toBeVisible();
  await expect(page.getByLabel("Поиск музыки")).toHaveValue("Harvey");
  await page
    .locator(".mobile-nav")
    .getByRole("button", { name: "Моя музыка", exact: true })
    .click();
  adb("shell", "settings", "put", "system", "accelerometer_rotation", "0");
  adb("shell", "settings", "put", "system", "user_rotation", "1");
  await expect
    .poll(() => page.evaluate(() => innerWidth > innerHeight), {
      timeout: 20000,
    })
    .toBe(true);
  await page
    .getByRole("button", { name: "Развернуть плеер", exact: true })
    .click();
  await delay(300);
  await shot("player-landscape");
  const play = await page
    .locator(".expanded-player .play-button")
    .boundingBox();
  const height = await page.evaluate(() => innerHeight);
  if (play.y + play.height > height)
    throw Error("Landscape play button is clipped");
  await page
    .getByRole("button", { name: "Открыть очередь", exact: true })
    .click();
  await shot("queue-landscape");
  const queue = await page.locator(".queue-tracks").boundingBox();
  if (queue.height < 72)
    throw Error(
      "Landscape queue has no room for a track: " +
        JSON.stringify({
          queue,
          viewport: await page.evaluate(() => ({
            width: innerWidth,
            height: innerHeight,
          })),
        }),
    );
  back();
  await expect(page.locator(".queue-panel")).toHaveCount(0);
  console.log("PASS: rotated Android player and queue remain usable");
} finally {
  try {
    if (originalIme === "null")
      adb(
        "shell",
        "settings",
        "delete",
        "secure",
        "show_ime_with_hard_keyboard",
      );
    else
      adb(
        "shell",
        "settings",
        "put",
        "secure",
        "show_ime_with_hard_keyboard",
        originalIme,
      );
  } catch {}
  for (const [key, value] of Object.entries(original)) {
    try {
      if (value === "null") adb("shell", "settings", "delete", "system", key);
      else adb("shell", "settings", "put", "system", key, value);
    } catch {}
  }
  await browser?.close();
  if (port) {
    try {
      adb("forward", "--remove", "tcp:" + port);
    } catch {}
  }
}
