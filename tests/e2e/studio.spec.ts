import { test, expect } from "@playwright/test";
import path from "node:path";
const fixture = path.resolve("tests/fixtures/Field.wav");
test("site navigation, interactive demos and responsive layout", async ({
  page,
}, info) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.route("https://api.github.com/**", (r) =>
    r.fulfill({ json: { tag_name: "v-test", assets: [] } }),
  );
  await page.goto("/site/");
  await expect(
    page.getByRole("heading", { name: "Музыка на воле." }),
  ).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.getByRole("button", { name: "Энергично", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Выше пульс" })).toBeVisible();
  await expect
    .poll(() =>
      page.evaluate(async () => {
        const { audio } = await import("/src/core/player.ts" as string);
        return audio.currentTime;
      }),
    )
    .toBeGreaterThan(0);
  await page.getByRole("button", { name: "проводам", exact: true }).click();
  await page.getByRole("button", { name: "Больше баса", exact: true }).click();
  await expect(page.getByLabel("Демо эквалайзера 32 Гц")).toHaveValue("6");
  await page.getByRole("button", { name: "Ровно", exact: true }).click();
  await expect(page.getByLabel("Демо эквалайзера 32 Гц")).toHaveValue("0");
  await page.getByLabel("Бумага", { exact: true }).click();
  await expect(page.locator(".site-theme-demo")).toHaveClass(/theme-paper/);
  await page.screenshot({
    path: `test-results/site-${info.project.name}.png`,
    fullPage: true,
  });
  await page.evaluate(async () => {
    const { audio } = await import("/src/core/player.ts" as string);
    Object.assign(window, { beforePlayer: audio });
  });
  await page.getByRole("link", { name: "Открыть в браузере" }).click();
  await expect(
    page.getByRole("heading", { name: "Главная", exact: true }),
  ).toBeVisible();
  await expect(page.locator(".player-bar .now-playing")).toContainText(
    "Выше пульс",
  );
  expect(
    await page.evaluate(async () => {
      const { audio } = await import("/src/core/player.ts" as string);
      return (
        audio ===
          (window as unknown as { beforePlayer: HTMLAudioElement })
            .beforePlayer &&
        !audio.paused &&
        audio.currentTime > 3
      );
    }),
  ).toBe(true);
  expect(errors).toEqual([]);
});
test("lyrics persist through reload, sound effects change actual playback and pitch loads", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/");
  await page.getByLabel("Импорт аудиофайлов").setInputFiles(fixture);
  await page
    .getByRole("button", { name: "Воспроизвести Field", exact: true })
    .click();
  await page.evaluate(async () => {
    const { usePlayer } = await import("/src/core/player.ts" as string);
    usePlayer.getState().set({ expanded: false });
  });
  await page.goto("/?view=studio");
  await page
    .getByRole("button", { name: "Текст песни", exact: true })
    .first()
    .click();
  await page.getByRole("button", { name: "Вставить свой текст" }).click();
  await page
    .getByLabel("Текст или LRC")
    .fill("[00:00.00]First line\n[00:01.00]<00:01.00>Second <00:01.50>line");
  await page.getByRole("button", { name: "Сохранить", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "First line", exact: true }),
  ).toBeVisible();
  await page.getByLabel("Текст позже").click();
  await expect(page.getByRole("dialog").locator("output")).toContainText(
    "0.25",
  );
  await page.keyboard.press("Escape");
  await page.getByRole("tab", { name: "Звук", exact: true }).click();
  await page.getByLabel("Скорость", { exact: true }).fill("1.25");
  await page.getByLabel("Питч", { exact: true }).fill("2");
  await expect
    .poll(() =>
      page.evaluate(async () => {
        const p = await import("/src/core/player.ts" as string);
        return p.audio.playbackRate;
      }),
    )
    .toBe(1.25);
  await page.reload();
  await page
    .getByRole("button", { name: "Текст песни", exact: true })
    .first()
    .click();
  await expect(
    page.getByRole("button", { name: "First line", exact: true }),
  ).toBeVisible();
  expect(errors).toEqual([]);
});
test("theme rollback, voice command and public entry points work", async ({
  page,
}, info) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/?view=studio");
  await expect(
    page.getByRole("heading", { name: "Твоё пространство" }),
  ).toBeVisible();
  await page.getByRole("tab", { name: "Темы", exact: true }).click();
  await page.getByRole("button", { name: "Лес", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Оставить", exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Вернуть", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Поле", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "Полночь", exact: true }).click();
  await page.getByRole("button", { name: "Оставить", exact: true }).click();
  await page.reload();
  await page.getByRole("tab", { name: "Темы", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Полночь", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("tab", { name: "Голос", exact: true }).click();
  await page.getByLabel("Команда", { exact: true }).fill("Громкость 50");
  await page.getByRole("button", { name: "Выполнить" }).click();
  await expect(
    page.getByRole("status").filter({ hasText: "Громкость 50%" }),
  ).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.screenshot({
    path: `test-results/studio-voice-${info.project.name}.png`,
    fullPage: true,
  });
  expect(errors).toEqual([]);
});
test("room encryption keeps direct messages private and detects tampering", async ({
  page,
}) => {
  await page.goto("/");
  const result = await page.evaluate(async () => {
    const c = await import("/src/core/room-crypto.ts" as string);
    const a = await c.chatIdentity();
    sessionStorage.removeItem("pole-chat-identity");
    const b = await c.chatIdentity();
    sessionStorage.removeItem("pole-chat-identity");
    const outsider = await c.chatIdentity();
    const encrypted = await c.encryptMessage(
      "Private message",
      "room-secret",
      a,
      b.publicKey,
    );
    const plain = await c.decryptMessage(
      encrypted,
      "room-secret",
      b,
      a.publicKey,
    );
    let blocked = false;
    try {
      await c.decryptMessage(encrypted, "room-secret", outsider, a.publicKey);
    } catch {
      blocked = true;
    }
    return { plain, blocked, ciphertext: encrypted.ciphertext };
  });
  expect(result.plain).toBe("Private message");
  expect(result.blocked).toBe(true);
  expect(result.ciphertext).not.toContain("Private");
});
test("room chat delivers encrypted messages between two actual clients", async ({
  page,
  browser,
}) => {
  const url = "http://127.0.0.1:47839",
    token = "pole-test-key-with-at-least-24-characters";
  await page.addInitScript(
    ({ url, token }) => {
      localStorage.setItem(
        "pole-settings",
        JSON.stringify({
          version: 1,
          state: { serverUrl: url, token, language: "ru", autoSync: false },
        }),
      );
      Object.defineProperty(window, "poleDesktop", {
        value: {
          bootstrap: async () => ({ serverUrl: url, token }),
          network: async () => ({ urls: [url] }),
        },
      });
    },
    { url, token },
  );
  await page.goto("/?view=room");
  const response = page.waitForResponse(
    (r) => r.url().endsWith("/api/rooms") && r.request().method() === "POST",
  );
  await page
    .getByRole("button", { name: "Создать комнату на компьютере", exact: true })
    .click();
  const room = await (await response).json();
  await page.getByLabel("Имя в комнате").fill("Ведущий");
  const context = await browser.newContext({ locale: "ru-RU" }),
    guest = await context.newPage();
  try {
    await guest.goto("http://127.0.0.1:5198/?view=room");
    await guest
      .getByLabel("Приглашение", { exact: true })
      .fill(JSON.stringify({ url, room: room.id, secret: room.secret }));
    await guest
      .getByRole("button", { name: "Присоединиться", exact: true })
      .click();
    await guest.getByLabel("Имя в комнате").fill("Гость");
    await expect(page.locator(".room-members")).toContainText("Гость");
    await page
      .getByLabel("Сообщение", { exact: true })
      .fill("Новая музыка для вечера");
    await page.getByRole("button", { name: "Отправить", exact: true }).click();
    await expect(guest.locator(".room-messages")).toContainText(
      "Новая музыка для вечера",
    );
    await guest
      .getByRole("combobox", { name: "Кому", exact: true })
      .selectOption({ label: "Ведущий" });
    await guest
      .getByLabel("Сообщение", { exact: true })
      .fill("Личное сообщение");
    await guest.getByRole("button", { name: "Отправить", exact: true }).click();
    await expect(page.locator(".room-messages")).toContainText(
      "Личное сообщение",
    );
    const raw = await page.request.post(
      `${url}/api/rooms/${room.id}/guest/read`,
      { data: { secret: room.secret, guest: "test-reader" } },
    );
    expect(await raw.text()).not.toContain("Новая музыка для вечера");
  } finally {
    await context.close();
  }
});

test("player order persists, moments stop with repeat enabled, and artwork downloads", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByLabel("Импорт аудиофайлов").setInputFiles(fixture);
  await expect(
    page.getByRole("button", { name: "Воспроизвести Field", exact: true }),
  ).toBeVisible();
  await page.evaluate(async () => {
    const { useSettings } = await import("/src/core/settings.ts" as string);
    const { useTaste } = await import("/src/core/radio.ts" as string);
    useSettings.getState().set({ repeat: "one" });
    useTaste.getState().set({ autoplay: true });
    const { db } = await import("/src/core/db.ts" as string);
    const track = await db.tracks.toCollection().first();
    await db.tracks.update(track.id, {
      artwork:
        "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aVMwAAAAASUVORK5CYII=",
    });
  });
  await page.goto("/?view=studio");
  await page.getByRole("tab", { name: "Темы", exact: true }).click();
  await page.locator(".player-layout summary").click();
  await page
    .getByRole("button", { name: "Выше: Воспроизвести / пауза", exact: true })
    .click();
  await page.reload();
  expect(
    await page
      .locator(".player-bar .transport > button")
      .nth(1)
      .getAttribute("class"),
  ).toBe("play-button");
  await page.getByRole("button", { name: /^Моменты/ }).click();
  await expect(
    page.getByRole("button", { name: "Начать заново", exact: true }),
  ).toBeVisible();
  await expect
    .poll(
      () =>
        page.evaluate(async () => {
          const { usePlayer } = await import("/src/core/player.ts" as string);
          return usePlayer.getState().playing;
        }),
      { timeout: 5000 },
    )
    .toBe(true);
  await expect(
    page.getByRole("button", { name: "Послушать момент", exact: true }),
  ).toBeVisible({ timeout: 20000 });
  await page.waitForTimeout(1200);
  expect(
    await page.evaluate(async () => {
      const { usePlayer } = await import("/src/core/player.ts" as string);
      return usePlayer.getState().playing;
    }),
  ).toBe(false);
  await page.keyboard.press("Escape");
  await page.goto("/?view=library");
  await page
    .getByRole("button", { name: "Действия: Field", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Трек и открытия", exact: true })
    .click();
  const download = page.waitForEvent("download");
  await page
    .getByRole("button", { name: "Сохранить обложку", exact: true })
    .click();
  expect((await download).suggestedFilename()).toContain("Field.png");
});
