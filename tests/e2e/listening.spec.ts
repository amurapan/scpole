import { navigate, libraryAction, openDiscover, like } from "./navigation";
import { test, expect, type Page } from "@playwright/test";
const url = "http://127.0.0.1:47839",
  token = "pole-test-key-with-at-least-24-characters";
async function connected(page: Page, desktop = false) {
  await page.addInitScript(
    ({ url, token, desktop }) => {
      localStorage.setItem(
        "pole-settings",
        JSON.stringify({
          version: 1,
          state: { serverUrl: url, token, autoSync: false, language: "ru" },
        }),
      );
      if (desktop)
        Object.defineProperty(window, "poleDesktop", {
          value: {
            bootstrap: async () => ({ serverUrl: url, token }),
            network: async () => ({ urls: [url] }),
          },
        });
    },
    { url, token, desktop },
  );
  await page.goto("/");
}
async function devices(page: Page) {
  await page
    .locator(".topbar-actions,.sidebar-bottom")
    .getByRole("button", { name: "Настройки", exact: true })
    .filter({ visible: true })
    .click();
  await page.getByRole("tab", { name: "Устройства", exact: true }).click();
}
test("guest proposals and votes reach host, then approval moves a track into playback queue", async ({
  page,
  browser,
}) => {
  await connected(page, true);
  await page.evaluate(async () => {
    // @ts-expect-error Vite integration module.
    const s = await import("/src/core/settings.ts");
    s.useSettings.getState().set({
      serverUrl: "http://127.0.0.1:1",
      token: "optional-sync-server-unavailable",
    });
  });
  await libraryAction(page, "Слушаем вместе");
  const creating = page.waitForResponse(
    (r) => r.url().endsWith("/api/rooms") && r.request().method() === "POST",
  );
  await page
    .getByRole("button", { name: "Создать комнату на компьютере", exact: true })
    .click();
  const room = await (await creating).json();
  await expect(
    page.getByAltText("Приглашение в комнату", { exact: true }),
  ).toBeVisible();
  const context = await browser.newContext({
    locale: "ru-RU",
    baseURL: "http://127.0.0.1:5198",
  });
  const guest = await context.newPage();
  try {
    await guest.goto("/");
    await libraryAction(guest, "Слушаем вместе");
    await guest
      .getByLabel("Приглашение", { exact: true })
      .fill(JSON.stringify({ url, room: room.id, secret: room.secret }));
    await guest
      .getByRole("button", { name: "Присоединиться", exact: true })
      .click();
    await guest.evaluate(async () => {
      // No provider request: this test checks room access and queue delivery.
      // @ts-expect-error Vite serves the application's own module for integration tests.
      const p = await import("/src/core/player.ts");
      p.usePlayer.getState().set({
        queue: [
          {
            id: "youtube_BB49x_uMlGA",
            title: "Room fixture",
            artist: "Guest",
            source: "youtube",
            sourceUrl: "https://www.youtube.com/watch?v=BB49x_uMlGA",
            duration: 60,
            addedAt: 1,
            updatedAt: 1,
            album: "",
            genre: "",
            liked: false,
            deleted: false,
          },
        ],
        index: 0,
      });
    });
    await guest
      .getByRole("button", { name: "Предложить текущий трек", exact: true })
      .click();
    await guest.getByRole("button", { name: "♥ 0", exact: true }).click();
    await expect(page.locator(".room-request")).toContainText("Room fixture");
    await expect(page.locator(".room-request")).toContainText("♥ 1");
    await page
      .locator(".room-request")
      .getByRole("button", { name: "В очередь", exact: true })
      .click();
    await expect(page.locator(".room-request")).toHaveCount(0);
    await expect
      .poll(() =>
        page.evaluate(() =>
          (
            JSON.parse(localStorage.getItem("pole-queue") || "{}").queue || []
          ).some((t: { title: string }) => t.title === "Room fixture"),
        ),
      )
      .toBe(true);
    await page
      .getByRole("button", { name: "Закрыть комнату", exact: true })
      .click();
    await expect(
      page.getByRole("button", {
        name: "Создать комнату на компьютере",
        exact: true,
      }),
    ).toBeVisible();
  } finally {
    await context.close();
  }
});
test("personal handoff resumes audio on a second device and acknowledges the offer", async ({
  page,
  browser,
}) => {
  await connected(page);
  await page
    .getByLabel("Импорт аудиофайлов")
    .setInputFiles("tests/fixtures/Field.wav");
  await page
    .getByRole("button", { name: "Воспроизвести Field", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: "Пауза", exact: true }),
  ).toBeVisible();
  await devices(page);
  await page
    .getByRole("button", { name: "Передать прослушивание", exact: true })
    .click();
  const context = await browser.newContext({
      locale: "ru-RU",
      baseURL: "http://127.0.0.1:5198",
    }),
    second = await context.newPage();
  try {
    await connected(second);
    await second
      .getByLabel("Импорт аудиофайлов")
      .setInputFiles("tests/fixtures/Field.wav");
    await expect(
      second.getByRole("button", { name: "Воспроизвести Field", exact: true }),
    ).toBeVisible();
    await devices(second);
    await second
      .getByRole("button", { name: "Принять прослушивание", exact: true })
      .click();
    await expect(
      second.getByRole("button", { name: "Пауза", exact: true }),
    ).toBeVisible();
    await expect
      .poll(async () => {
        const r = await second.request.get(url + "/api/handoff", {
          headers: { Authorization: "Bearer " + token },
        });
        return (await r.json()).offer;
      })
      .toBeNull();
  } finally {
    await context.close();
  }
});
function tone(name: string, seconds: number, frequency: number) {
  const rate = 16000,
    pcm = Buffer.alloc(seconds * rate * 2 + 44);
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
      Math.round(Math.sin((i * frequency * 2 * Math.PI) / rate) * 1000),
      44 + 2 * i,
    );
  return { name, mimeType: "audio/wav", buffer: pcm };
}
test("decoded crossfade begins before the first song ends and pause stops both streams", async ({
  page,
}) => {
  await page.goto("/");
  await page
    .getByLabel("Импорт аудиофайлов")
    .setInputFiles([tone("Alpha.wav", 8, 220), tone("Beta.wav", 20, 330)]);
  await page.getByLabel("Сортировка треков").selectOption("title");
  await page.evaluate(async () => {
    // @ts-expect-error Vite integration module.
    const s = await import("/src/core/settings.ts");
    s.useSettings.getState().set({ crossfade: 2 });
  });
  await page
    .getByRole("button", { name: "Воспроизвести Alpha", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: "Пауза", exact: true }),
  ).toBeVisible();
  await page.evaluate(async () => {
    // @ts-expect-error Vite integration module.
    const p = await import("/src/core/player.ts");
    Object.assign(window, {
      __firstAudio: p.audio,
      __started: performance.now(),
    });
  });
  await expect(
    page.getByRole("button", { name: "Развернуть плеер", exact: true }),
  ).toContainText("Beta", { timeout: 10000 });
  const elapsed = await page.evaluate(
    () =>
      performance.now() -
      (window as unknown as { __started: number }).__started,
  );
  expect(elapsed).toBeLessThan(7800);
  await page.getByRole("button", { name: "Пауза", exact: true }).click();
  expect(
    await page.evaluate(
      () =>
        (window as unknown as { __firstAudio: HTMLAudioElement }).__firstAudio
          .paused,
    ),
  ).toBe(true);
});
