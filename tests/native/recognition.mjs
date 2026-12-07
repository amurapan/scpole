// Disposable emulator only. Known fixture stays local, outside the repository.
import { _android, expect } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import { fingerprint } from "../../src/core/recognition/fingerprint.ts";
const serial = process.env.ANDROID_SERIAL;
if (!serial) throw Error("Select a disposable emulator");
const adb = (...a) =>
  execFileSync("adb", ["-s", serial, ...a], { encoding: "utf8" }).trim();
const device = (await _android.devices()).find((d) => d.serial() === serial);
if (!device) throw Error("Emulator unavailable");
async function tapAndroid(attribute, value) {
  for (let i = 0; i < 10; i++) {
    adb("shell", "uiautomator", "dump", "/sdcard/pole-recognition-test.xml");
    const xml = adb("shell", "cat", "/sdcard/pole-recognition-test.xml");
    const node = (xml.match(/<node\b[^>]*>/g) || []).find((n) =>
      n.includes(attribute + '="' + value + '"'),
    );
    if (node) {
      const box = node.match(/bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/);
      adb(
        "shell",
        "input",
        "tap",
        String((+box[1] + +box[3]) / 2),
        String((+box[2] + +box[4]) / 2),
      );
      return;
    }
    await new Promise((r) => setTimeout(r, 300));
  }
  throw Error("Missing Android consent control: " + value);
}
async function clickTile() {
  adb("shell", "cmd", "statusbar", "expand-settings");
  await expect
    .poll(
      () => adb("shell", "dumpsys", "activity", "services", "app.pole.music"),
      { timeout: 10000 },
    )
    .toContain("app.pole.music/.RecognitionTile");
  adb(
    "shell",
    "cmd",
    "statusbar",
    "click-tile",
    "app.pole.music/.RecognitionTile",
  );
}
let page;
try {
  adb("shell", "input", "keyevent", "KEYCODE_WAKEUP");
  adb("shell", "wm", "dismiss-keyguard");
  adb("shell", "am", "start", "-n", "app.pole.music/.MainActivity");
  await device.webView({ pkg: "app.pole.music" });
  page = await device
    .webViews()
    .filter((v) => v.pkg() === "app.pole.music")
    .at(-1)
    .page();
  await page.evaluate(() => {
    const settings = JSON.parse(localStorage.getItem("pole-settings") || "{}");
    settings.state = { ...settings.state, language: "ru" };
    settings.version = 1;
    localStorage.setItem("pole-settings", JSON.stringify(settings));
    localStorage.setItem("pole-recognition-device", "false");
  });
  await page.reload();
  await page.evaluate(() => window.Capacitor.Plugins.PoleRecognition.cancel());
  adb(
    "shell",
    "pm",
    "grant",
    "app.pole.music",
    "android.permission.RECORD_AUDIO",
  );
  const pcm = await readFile(".tools/recognition-known.pcm");
  const signature = fingerprint(
    new Int16Array(pcm.buffer, pcm.byteOffset, pcm.byteLength / 2),
  );
  let result = await page.evaluate(
    (s) => window.Capacitor.Plugins.PoleRecognition.match(s),
    signature,
  );
  if (!result.track) {
    console.log(
      "First recognition response",
      JSON.stringify(result).slice(0, 800),
    );
    result = await page.evaluate(
      (s) => window.Capacitor.Plugins.PoleRecognition.match(s),
      signature,
    );
  }
  expect(result.track?.title).toMatch(/Get Lucky/i);
  console.log(
    "PASS: real native recognition network match",
    result.track.title,
  );
  const recorded = await page.evaluate(async () => {
    const r = await window.Capacitor.Plugins.PoleRecognition.capture({
      device: false,
    });
    return atob(r.pcm).length;
  });
  expect(recorded).toBeGreaterThan(32000);
  expect(recorded).toBeLessThanOrEqual(16000 * 2 * 12);
  console.log("PASS: native microphone records bounded PCM", recorded);
  await page.evaluate(() => {
    window.__recognitionCancelled = "pending";
    window.Capacitor.Plugins.PoleRecognition.capture({ device: false })
      .then(() => (window.__recognitionCancelled = "unexpected success"))
      .catch((e) => (window.__recognitionCancelled = e.message));
  });
  await new Promise((r) => setTimeout(r, 400));
  await page.evaluate(() => window.Capacitor.Plugins.PoleRecognition.cancel());
  await expect
    .poll(() => page.evaluate(() => window.__recognitionCancelled))
    .toContain("отменено");
  console.log("PASS: cancellation completes and releases recorder");
  adb(
    "shell",
    "cmd",
    "statusbar",
    "add-tile",
    "app.pole.music/.RecognitionTile",
  );
  await clickTile();
  await expect(
    page.getByRole("dialog", { name: "Узнать музыку", exact: true }),
  ).toBeVisible({ timeout: 20000 });
  await expect(page.getByRole("status")).toContainText("Слушаем", {
    timeout: 10000,
  });
  await page.getByRole("button", { name: "Отмена", exact: true }).click();
  console.log("PASS: quick-settings tile opens and starts recognition");
  await expect(
    page
      .getByRole("dialog")
      .getByRole("button", { name: "Узнать музыку", exact: true }),
  ).toBeEnabled();
  await clickTile();
  await expect(page.getByRole("status")).toContainText("Слушаем", {
    timeout: 10000,
  });
  await page.getByRole("button", { name: "Отмена", exact: true }).click();
  console.log(
    "PASS: repeated tile tap starts a new recording while the dialog is already open",
  );

  const source = await readFile(".tools/recognition-known.m4a");
  execFileSync(
    "adb",
    [
      "-s",
      serial,
      "exec-in",
      "run-as",
      "app.pole.music",
      "sh",
      "-c",
      "cat > files/recognition-test.m4a",
    ],
    { input: source },
  );
  await page.evaluate(async () => {
    await window.Capacitor.Plugins.PoleAudio.setQueue({
      tracks: [
        {
          id: "local_capture",
          title: "Recognition test",
          artist: "Fixture",
          url: "file:///data/user/0/app.pole.music/files/recognition-test.m4a",
        },
      ],
      index: 0,
      repeat: "one",
    });
  });
  await expect
    .poll(
      () => page.evaluate(() => window.Capacitor.Plugins.PoleAudio.getState()),
      { timeout: 15000 },
    )
    .toMatchObject({ playing: true });
  await page.evaluate(() => {
    window.__deviceCapture = { status: "pending" };
    window.Capacitor.Plugins.PoleRecognition.capture({ device: true })
      .then((r) => {
        const raw = Uint8Array.from(atob(r.pcm), (c) => c.charCodeAt(0)),
          pcm = new Int16Array(raw.buffer);
        let power = 0;
        for (const v of pcm) power += v * v;
        window.__deviceCapture = {
          status: "done",
          bytes: raw.length,
          rms: Math.sqrt(power / pcm.length),
        };
      })
      .catch(
        (e) => (window.__deviceCapture = { status: "error", error: e.message }),
      );
  });
  await tapAndroid(
    "resource-id",
    "com.android.systemui:id/screen_share_mode_spinner",
  );
  await tapAndroid("text", "Entire screen");
  await tapAndroid("resource-id", "android:id/button1");
  await expect
    .poll(() => page.evaluate(() => window.__deviceCapture.status), {
      timeout: 25000,
    })
    .toBe("done");
  const captured = await page.evaluate(() => window.__deviceCapture);
  expect(captured.rms).toBeGreaterThan(100);
  expect(captured.bytes).toBe(384000);
  console.log(
    "PASS: Android MediaProjection captures audible PCM",
    captured.rms,
  );
  await page.evaluate(() => window.Capacitor.Plugins.PoleAudio.stop());
  adb("shell", "run-as", "app.pole.music", "rm", "files/recognition-test.m4a");
  await page.screenshot({ path: ".tools/android-recognition.png" });
} finally {
  await page
    ?.evaluate(() => window.Capacitor.Plugins.PoleRecognition.cancel())
    .catch(() => {});
  await device.close();
}
