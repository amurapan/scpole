import { navigate, libraryAction, openDiscover, like } from "./navigation";
import { test, expect } from "@playwright/test";
test("later list, annotations and bookmarks survive navigation and reload", async ({
  page,
}) => {
  await page.goto("/");
  await page
    .getByLabel("Импорт аудиофайлов")
    .setInputFiles("tests/fixtures/Field.wav");
  await page
    .getByRole("button", { name: "Воспроизвести Field", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Действия: Field", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Трек и открытия", exact: true })
    .click();
  const dialog = page.getByRole("dialog", { name: "Трек и открытия" });
  await dialog
    .getByRole("button", { name: "Послушать позже", exact: true })
    .click();
  await dialog.getByLabel("Теги через запятую").fill("night, test");
  await dialog.getByLabel("Моя заметка").fill("A meaningful note");
  await dialog.getByRole("button", { name: "Сохранить", exact: true }).click();
  await dialog.getByLabel("Подпись закладки").fill("Remember this");
  await dialog.getByRole("button", { name: /Запомнить этот момент/ }).click();
  await expect(
    dialog.getByRole("button", { name: /Remember this/ }),
  ).toBeVisible();
  await page.keyboard.press("Escape");
  await libraryAction(page, "Моя коллекция");
  await expect(page.locator(".collection-lab")).toContainText("Field");
  await page.reload();
  await page
    .locator(".main-nav,.mobile-nav")
    .getByRole("button", { name: "Моя музыка", exact: true })
    .filter({ visible: true })
    .first()
    .click();
  await libraryAction(page, "Моя коллекция");
  await expect(
    page.getByRole("button", { name: "#night", exact: true }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Действия: Field", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Трек и открытия", exact: true })
    .click();
  await expect(page.getByLabel("Моя заметка")).toHaveValue("A meaningful note");
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
});
test("recognition is explicit, can be cancelled, and reports microphone failure", async ({
  page,
}) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator.mediaDevices, "getUserMedia", {
      value: async () => {
        throw new DOMException("Permission denied", "NotAllowedError");
      },
    });
  });
  await page.goto("/");
  await page.getByRole("button", { name: /^Узнать музыку/ }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Узнать музыку", exact: true })
    .click();
  await expect(page.getByRole("alert")).toContainText(
    "Разреши доступ к микрофону",
  );
  await expect(
    page
      .getByRole("dialog")
      .getByRole("button", { name: "Узнать музыку", exact: true }),
  ).toBeEnabled();
});
test("device handoff is distinct from guest queue; travel mode has accessible controls", async ({
  page,
}) => {
  await page.goto("/");
  await openDiscover(page);
  await page
    .getByRole("button", { name: "Режим поездки", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: "Воспроизвести / пауза", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Доступно без интернета" }),
  ).toBeVisible();
  await page
    .locator(".topbar-actions,.sidebar-bottom")
    .getByRole("button", { name: "Настройки", exact: true })
    .filter({ visible: true })
    .click();
  await page.getByRole("tab", { name: "Устройства", exact: true }).click();
  await expect(
    page.getByRole("heading", {
      name: "Продолжить на другом устройстве",
      exact: true,
    }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Принять прослушивание", exact: true }),
  ).toBeDisabled();
});
test("a short discovery preview stops even when autoplay and repeat are enabled", async ({
  page,
}) => {
  const { readFile } = await import("node:fs/promises");
  const wav = await readFile("tests/fixtures/Field.wav");
  await page.addInitScript(() => {
    localStorage.setItem(
      "pole-settings",
      JSON.stringify({
        version: 1,
        state: {
          serverUrl: "http://127.0.0.1:47839",
          token: "pole-test-key-with-at-least-24-characters",
          autoSync: false,
          repeat: "one",
        },
      }),
    );
    localStorage.setItem(
      "pole-taste",
      JSON.stringify({ version: 0, state: { autoplay: true } }),
    );
  });
  const track = {
    id: "youtube_BB49x_uMlGA",
    title: "Short preview",
    artist: "Preview",
    duration: 12,
    source: "youtube",
    sourceUrl: "https://www.youtube.com/watch?v=BB49x_uMlGA",
    addedAt: 1,
    updatedAt: 1,
  };
  let searches = 0;
  await page.route("**/api/search?*", (route) => {
    if (
      new URL(route.request().url()).searchParams.get("q") !==
      "indie alternative music"
    )
      searches++;
    return route.fulfill({
      json: {
        tracks:
          new URL(route.request().url()).searchParams.get("source") ===
          "youtube"
            ? [track]
            : [],
      },
    });
  });
  await page.route(/\/api\/(stream|prepare)$/, (route) =>
    route.fulfill({ json: { path: "/media/preview" } }),
  );
  await page.route("**/media/preview", (route) =>
    route.fulfill({ body: wav, contentType: "audio/wav" }),
  );
  await page.goto("/");
  await openDiscover(page);
  await page.getByRole("button", { name: "Найти музыку", exact: true }).click();
  await page
    .getByRole("button", { name: "Фрагмент · 20 секунд", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: "Остановить фрагмент", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Остановить фрагмент", exact: true }),
  ).toBeHidden({ timeout: 20000 });
  expect(searches).toBe(2);
  await expect(
    page.getByRole("button", { name: "Пауза", exact: true }),
  ).toHaveCount(0);
});
