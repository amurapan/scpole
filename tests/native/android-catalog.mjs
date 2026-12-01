// Live provider test on an explicitly selected disposable Android emulator.
// No Pole server, API key, seeded results, or playback mock is used.
import { _android, expect } from "@playwright/test";
import { execFileSync } from "node:child_process";
const serial = process.env.ANDROID_SERIAL;
if (!serial) throw Error("Set ANDROID_SERIAL to a disposable test emulator");
const adb = (...args) =>
  execFileSync("adb", ["-s", serial, ...args], { encoding: "utf8" }).trim();
const device = (await _android.devices()).find((d) => d.serial() === serial);
if (!device) throw Error("Test device unavailable");
try {
  adb("shell", "input", "keyevent", "KEYCODE_WAKEUP");
  adb("shell", "wm", "dismiss-keyguard");
  adb("shell", "am", "force-stop", "app.pole.music");
  adb("shell", "am", "start", "-n", "app.pole.music/.MainActivity");
  const page = await (await device.webView({ pkg: "app.pole.music" })).page();
  page.setDefaultTimeout(120000);
  await page.evaluate(() => localStorage.removeItem("pole-settings"));
  await page.reload();
  await expect(
    page.getByRole("button", { name: "Найти музыку", exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Найти музыку", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Подключить сервер", exact: true }),
  ).toHaveCount(0);
  await page.getByLabel("Поиск музыки").fill("yt-dlp test video");
  await page.getByLabel("Поиск музыки").press("Enter");
  await expect(page.locator(".results-meta")).toContainText("Найдено", {
    timeout: 240000,
  });
  console.log("PASS: fresh Android searches YouTube without server settings");
  // Resolve a short upstream test video, then play through the real MediaSession.
  const info = await page.evaluate(async () =>
    JSON.parse(
      (
        await window.Capacitor.Plugins.PoleCatalog.resolve({
          url: "https://www.youtube.com/watch?v=BB49x_uMlGA",
          requestId: crypto.randomUUID(),
        })
      ).data,
    ),
  );
  const prepared = await page.evaluate(async () =>
    window.Capacitor.Plugins.PoleCatalog.prepare({
      url: "https://www.youtube.com/watch?v=BB49x_uMlGA",
    }),
  );
  if (!prepared.uri.startsWith("file://"))
    throw Error("Expected audio prepared on the phone");
  await page.evaluate(
    async ({ uri, title }) =>
      window.Capacitor.Plugins.PoleAudio.setQueue({
        tracks: [
          {
            id: "youtube_BB49x_uMlGA",
            title,
            artist: "Provider test",
            url: uri,
          },
        ],
        index: 0,
        position: 0,
        repeat: "one",
      }),
    { uri: prepared.uri, title: info.title },
  );
  await expect
    .poll(
      () => page.evaluate(() => window.Capacitor.Plugins.PoleAudio.getState()),
      { timeout: 30000 },
    )
    .toMatchObject({ playing: true });
  console.log(
    "PASS: YouTube audio downloaded and played locally without any Pole server",
  );
  adb("shell", "input", "keyevent", "KEYCODE_SLEEP");
  await new Promise((r) => setTimeout(r, 4000));
  if (
    !/state=(?:PLAYING\(3\)|3)/.test(adb("shell", "dumpsys", "media_session"))
  )
    throw Error("Not playing with screen off");
  adb("shell", "input", "keyevent", "KEYCODE_WAKEUP");
  adb("shell", "wm", "dismiss-keyguard");
  await page.evaluate(() => window.Capacitor.Plugins.PoleAudio.stop());
  console.log("PASS: screen-off playback");
  await page.evaluate(() =>
    window.Capacitor.Plugins.PoleAudio.setQueue({
      tracks: [
        {
          id: "youtube_BB49x_uMlGA",
          title: "Lazy queue test",
          artist: "Test",
          url:
            "pole://audio?url=" +
            encodeURIComponent("https://www.youtube.com/watch?v=BB49x_uMlGA"),
        },
      ],
      index: 0,
      repeat: "one",
    }),
  );
  await expect
    .poll(
      () => page.evaluate(() => window.Capacitor.Plugins.PoleAudio.getState()),
      { timeout: 30000 },
    )
    .toMatchObject({ playing: true });
  await page.evaluate(() => window.Capacitor.Plugins.PoleAudio.stop());
  console.log(
    "PASS: native queue resolves provider URLs inside the playback service",
  );

  await page.getByRole("button", { name: "SoundCloud", exact: true }).click();
  await page.getByLabel("Поиск музыки").fill("30 seconds ambient");
  await page.getByLabel("Поиск музыки").press("Enter");
  await expect(page.locator(".results-meta")).toContainText("Найдено", {
    timeout: 240000,
  });
  const durations = await page.locator(".track-duration").allTextContents();
  const shortest = durations
    .map((text, index) => ({
      index,
      seconds: text
        .trim()
        .split(":")
        .reduce((n, part) => n * 60 + Number(part), 0),
    }))
    .filter((item) => item.seconds > 0 && item.seconds <= 180)
    .sort((a, b) => a.seconds - b.seconds)[0];
  if (!shortest) throw Error("Live search returned no short test track");
  await page
    .locator('.track-table button[aria-label^="Воспроизвести "]')
    .nth(shortest.index)
    .click();
  await expect
    .poll(
      () => page.evaluate(() => window.Capacitor.Plugins.PoleAudio.getState()),
      { timeout: 260000 },
    )
    .toMatchObject({ playing: true });
  console.log("PASS: SoundCloud search and playback from the actual search UI");
  await page.evaluate(() => window.Capacitor.Plugins.PoleAudio.pause());
  const row = page.locator(".track-row").nth(shortest.index);
  await row.locator('button[aria-label^="Действия:"]').click();
  await page
    .getByRole("button", { name: "Сохранить офлайн", exact: true })
    .click();
  await expect(page.locator(".toast")).toContainText("Доступно без интернета", {
    timeout: 120000,
  });
  adb("shell", "svc", "wifi", "disable");
  adb("shell", "svc", "data", "disable");
  await row.locator(".track-number").click();
  await expect
    .poll(
      () => page.evaluate(() => window.Capacitor.Plugins.PoleAudio.getState()),
      { timeout: 30000 },
    )
    .toMatchObject({ playing: true });
  await expect
    .poll(
      () =>
        page.evaluate(
          async () =>
            (await window.Capacitor.Plugins.PoleAudio.getState()).position,
        ),
      { timeout: 15000 },
    )
    .toBeGreaterThan(0.5);
  console.log(
    "PASS: saved SoundCloud track plays with Wi-Fi and mobile data disabled",
  );
  await page.evaluate(() => window.Capacitor.Plugins.PoleAudio.stop());
  const settings = await page.evaluate(
    () => JSON.parse(localStorage.getItem("pole-settings") || "{}").state || {},
  );
  if (settings.serverUrl || settings.token)
    throw Error("Server settings unexpectedly required");
  console.log("PASS: no server URL or key configured throughout the test");
} finally {
  adb("shell", "svc", "wifi", "enable");
  adb("shell", "svc", "data", "enable");
  await device.close();
}
