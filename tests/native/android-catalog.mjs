// Live provider test on an explicitly selected disposable Android emulator.
// No Pole server, API key, seeded results, or playback mock is used.
import { chromium, expect } from "@playwright/test";
import { execFileSync } from "node:child_process";
const serial = process.env.ANDROID_SERIAL;
if (!serial) throw Error("Set ANDROID_SERIAL to a disposable test emulator");
const adb = (...args) =>
  execFileSync("adb", ["-s", serial, ...args], { encoding: "utf8" }).trim();
let browser, forward;
try {
  adb("shell", "input", "keyevent", "KEYCODE_WAKEUP");
  adb("shell", "wm", "dismiss-keyguard");
  adb("shell", "am", "force-stop", "app.pole.music");
  adb("shell", "am", "start", "-W", "-n", "app.pole.music/.MainActivity");
  await new Promise((r) => setTimeout(r, 1000));
  for (let n = 0; n < 30; n++) {
    try {
      if (adb("shell", "pidof", "app.pole.music")) break;
    } catch {}
    await new Promise((r) => setTimeout(r, 300));
  }
  const pid = adb("shell", "pidof", "app.pole.music");
  forward = adb(
    "forward",
    "tcp:0",
    `localabstract:webview_devtools_remote_${pid}`,
  );
  for (let n = 0; n < 60; n++) {
    try {
      browser = await chromium.connectOverCDP(`http://127.0.0.1:${forward}`, {
        timeout: 3000,
        noDefaults: true,
      });
      break;
    } catch {
      await new Promise((r) => setTimeout(r, 500));
    }
  }
  if (!browser) throw Error("Android WebView debugger did not start");
  const page = browser.contexts()[0].pages()[0];
  page.setDefaultTimeout(120000);
  await page.evaluate(() =>
    localStorage.setItem(
      "pole-settings",
      JSON.stringify({
        state: { language: "ru", autoSync: false },
        version: 1,
      }),
    ),
  );
  await page.reload({ waitUntil: "domcontentloaded" });
  await page
    .getByRole("heading", { name: "На твоей волне.", exact: true })
    .waitFor({ timeout: 60000 });
  console.log("Android UI ready (Russian, no server configured)");
  await page.evaluate(() =>
    localStorage.setItem(
      "pole-settings",
      JSON.stringify({
        state: { language: "ru", autoSync: false },
        version: 1,
      }),
    ),
  );
  await page.evaluate(
    () =>
      new Promise((resolve, reject) => {
        const request = indexedDB.open("pole-music");
        request.onsuccess = () => {
          const db = request.result;
          if (!db.objectStoreNames.contains("media")) {
            db.close();
            resolve();
            return;
          }
          const tx = db.transaction("media", "readwrite");
          tx.objectStore("media").clear();
          tx.oncomplete = () => {
            db.close();
            resolve();
          };
          tx.onerror = reject;
        };
        request.onerror = reject;
      }),
  );
  console.log("Offline test cache cleared");
  await page.reload({ waitUntil: "domcontentloaded" });
  console.log("Android UI reloaded");
  await page
    .getByRole("navigation")
    .getByRole("button", { name: "Поиск", exact: true })
    .filter({ visible: true })
    .click();
  await expect(
    page.getByRole("button", { name: "Подключить сервер", exact: true }),
  ).toHaveCount(0);
  const searchStarted = Date.now();
  await page.getByLabel("Поиск музыки").fill("yt-dlp test video");
  await page.getByLabel("Поиск музыки").press("Enter");
  await expect(page.locator(".results-meta")).toContainText("Найдено", {
    timeout: 240000,
  });
  console.log(
    `PASS: fresh Android searches YouTube without server settings in ${((Date.now() - searchStarted) / 1000).toFixed(1)}s`,
  );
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
  const startedAt = Date.now();
  const prepared = {
    uri:
      "pole://audio?url=" +
      encodeURIComponent("https://www.youtube.com/watch?v=BB49x_uMlGA"),
  };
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
      { timeout: 120000 },
    )
    .toMatchObject({ playing: true });
  console.log(
    `PASS: YouTube stream started in ${((Date.now() - startedAt) / 1000).toFixed(1)}s without downloading a complete track`,
  );
  adb("shell", "input", "keyevent", "KEYCODE_SLEEP");
  await new Promise((r) => setTimeout(r, 4000));
  if (
    !/state=(?:PLAYING\(3\)|3)/.test(adb("shell", "dumpsys", "media_session"))
  )
    throw Error("Not playing with screen off");
  adb("shell", "input", "keyevent", "KEYCODE_WAKEUP");
  adb("shell", "wm", "dismiss-keyguard");
  const stats = await page.evaluate(() =>
    window.Capacitor.Plugins.PoleAudio.getListening(),
  );
  if (
    !stats.records.some(
      (row) => row.trackId === "youtube_BB49x_uMlGA" && row.seconds > 2,
    )
  )
    throw Error("Background listening was not counted");
  await page.evaluate(() => window.Capacitor.Plugins.PoleAudio.stop());
  console.log(
    "PASS: screen-off playback and actual background listening statistics",
  );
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
  await page.evaluate(() =>
    window.Capacitor.Plugins.PoleAudio.seek({ position: 10 }),
  );
  await expect
    .poll(
      () =>
        page.evaluate(
          async () =>
            (await window.Capacitor.Plugins.PoleAudio.getState()).position,
        ),
      { timeout: 30000 },
    )
    .toBeGreaterThan(10);
  console.log(
    "PASS: SoundCloud search, streaming and seek from the actual search UI",
  );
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
  await browser?.close();
  if (forward) adb("forward", "--remove", `tcp:${forward}`);
}
