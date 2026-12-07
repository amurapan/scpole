// Bounded preview playback continues to enforce its limit with the screen off.
// Requires an explicitly selected disposable Android emulator and a debug APK.
import { _android, expect } from "@playwright/test";
import { execFileSync } from "node:child_process";
const serial = process.env.ANDROID_SERIAL;
if (!serial) throw Error("Set ANDROID_SERIAL to a disposable emulator");
const adb = (...args) =>
  execFileSync("adb", ["-s", serial, ...args], { encoding: "utf8" }).trim();
const rate = 16000,
  seconds = 15,
  pcm = Buffer.alloc(44 + rate * seconds * 2);
pcm.write("RIFF");
pcm.writeUInt32LE(pcm.length - 8, 4);
pcm.write("WAVEfmt ", 8);
pcm.writeUInt32LE(16, 16);
pcm.writeUInt16LE(1, 20);
pcm.writeUInt16LE(1, 22);
pcm.writeUInt32LE(rate, 24);
pcm.writeUInt32LE(rate * 2, 28);
pcm.writeUInt16LE(2, 32);
pcm.writeUInt16LE(16, 34);
pcm.write("data", 36);
pcm.writeUInt32LE(pcm.length - 44, 40);
for (let i = 0; i < seconds * rate; i++)
  pcm.writeInt16LE(
    Math.round(Math.sin((i * 440 * Math.PI * 2) / rate) * 2000),
    44 + i * 2,
  );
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
    "cat > files/preview-test.wav",
  ],
  { input: pcm },
);
const device = (await _android.devices()).find((d) => d.serial() === serial);
let page;
try {
  adb("shell", "input", "keyevent", "KEYCODE_WAKEUP");
  adb("shell", "wm", "dismiss-keyguard");
  adb("shell", "am", "start", "-W", "-n", "app.pole.music/.MainActivity");
  await new Promise((r) => setTimeout(r, 2000));
  await device.webView({ pkg: "app.pole.music" });
  page = await device
    .webViews()
    .filter((v) => v.pkg() === "app.pole.music")
    .at(-1)
    .page();
  await page.evaluate(async () => {
    await window.Capacitor.Plugins.PoleAudio.setQueue({
      tracks: [
        {
          id: "local_preview_test",
          title: "Bounded preview",
          artist: "Test",
          url: "file:///data/user/0/app.pole.music/files/preview-test.wav",
        },
      ],
      index: 0,
      repeat: "off",
      previewSeconds: 4,
    });
  });
  await expect
    .poll(
      () => page.evaluate(() => window.Capacitor.Plugins.PoleAudio.getState()),
      { timeout: 15000 },
    )
    .toMatchObject({ playing: true });
  adb("shell", "input", "keyevent", "KEYCODE_HOME");
  adb("shell", "input", "keyevent", "KEYCODE_SLEEP");
  await new Promise((r) => setTimeout(r, 6500));
  expect(adb("shell", "dumpsys", "media_session")).toMatch(
    /state=(?:PAUSED\(2\)|2)/,
  );
  adb("shell", "input", "keyevent", "KEYCODE_WAKEUP");
  adb("shell", "wm", "dismiss-keyguard");
  adb("shell", "am", "start", "-n", "app.pole.music/.MainActivity");
  const state = await page.evaluate(() =>
    window.Capacitor.Plugins.PoleAudio.getState(),
  );
  expect(state.playing).toBe(false);
  expect(state.position).toBeGreaterThanOrEqual(3.9);
  expect(state.position).toBeLessThan(6);
  expect(state.duration).toBeGreaterThan(10);
  console.log(
    "PASS: native preview stops while backgrounded at",
    state.position.toFixed(2),
    "seconds, full track is",
    state.duration,
    "seconds",
  );
  await page.evaluate(() => window.Capacitor.Plugins.PoleAudio.stop());
} finally {
  adb("shell", "input", "keyevent", "KEYCODE_WAKEUP");
  adb("shell", "wm", "dismiss-keyguard");
  await device.close();
  adb("shell", "run-as", "app.pole.music", "rm", "files/preview-test.wav");
}
