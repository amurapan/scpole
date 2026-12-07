import { navigate, libraryAction, openDiscover, like } from "./navigation";
import { test, expect } from "@playwright/test";
import { readFile } from "node:fs/promises";
test("saving an online search result makes it playable in the offline library", async ({
  page,
}) => {
  const audio = await readFile("tests/fixtures/Field.wav");
  await page.addInitScript(() =>
    localStorage.setItem(
      "pole-settings",
      JSON.stringify({
        state: {
          serverUrl: "http://127.0.0.1:47839",
          token: "pole-test-key-with-at-least-24-characters",
          autoSync: false,
        },
        version: 1,
      }),
    ),
  );
  const track = {
    id: "youtube_BB49x_uMlGA",
    title: "Новый трек",
    artist: "Тест источника",
    album: "",
    genre: "ambient",
    duration: 5,
    source: "youtube",
    sourceUrl: "https://www.youtube.com/watch?v=BB49x_uMlGA",
    liked: false,
    addedAt: 1,
    updatedAt: 1,
    deleted: false,
  };
  await page.route("**/api/search?*", (route) =>
    route.fulfill({ json: { tracks: [track] } }),
  );
  await page.route(/\/api\/(prepare|stream)$/, (route) =>
    route.fulfill({ json: { path: "/media/fixture" } }),
  );
  await page.route("**/media/fixture", (route) =>
    route.fulfill({ body: audio, contentType: "audio/wav" }),
  );
  await page.goto("/");
  await page
    .getByRole("button", { name: /^(Открывать|Поиск)$/ })
    .filter({ visible: true })
    .click();
  await page.getByRole("button", { name: "YouTube", exact: true }).click();
  await page.getByLabel("Поиск музыки").fill("ambient");
  await page.getByLabel("Поиск музыки").press("Enter");
  await page.getByRole("button", { name: "Действия: Новый трек" }).click();
  await page
    .getByRole("button", { name: "Сохранить офлайн", exact: true })
    .click();
  await expect(page.locator(".toast")).toContainText("Доступно без интернета");
  await page
    .getByRole("navigation")
    .getByRole("button", { name: /^(Медиатека|Моя музыка)$/ })
    .filter({ visible: true })
    .click();
  await page
    .getByRole("button", { name: "Воспроизвести Новый трек", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: "Пауза", exact: true }),
  ).toBeVisible();
});
test("personal daily mix plays and can be saved as an ordinary playlist", async ({
  page,
}) => {
  const original = await readFile("tests/fixtures/Field.wav");
  const files = ["One", "Two", "Three"].map((name, index) => {
    const buffer = Buffer.from(original);
    buffer[buffer.length - 1] = index + 1;
    return { name: `${name}.wav`, mimeType: "audio/wav", buffer };
  });
  await page.goto("/");
  await page.getByLabel("Импорт аудиофайлов").setInputFiles(files);
  await expect(
    page.getByRole("button", { name: "Воспроизвести Three", exact: true }),
  ).toBeVisible();
  await libraryAction(page, "Моя коллекция");
  await page.getByText("Персональные подборки", { exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Твоя частота" }),
  ).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth - innerWidth,
    ),
  ).toBeLessThanOrEqual(1);
  await page
    .getByRole("button", { name: "Слушать мой микс", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: "Пауза", exact: true }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Сохранить подборку «Мой микс»", exact: true })
    .click();
  await expect(page.locator(".toast")).toContainText("Подборка сохранена");
  await page
    .getByRole("navigation")
    .getByRole("button", { name: /^(Медиатека|Моя музыка)$/ })
    .filter({ visible: true })
    .click();
  await page.getByRole("button", { name: "Плейлисты", exact: true }).click();
  await expect(
    page.locator(".main-content").getByText(/^Мой микс ·/),
  ).toBeVisible();
});

test("first desktop launch searches YouTube and plays without opening connection settings", async ({
  page,
}) => {
  const audio = await readFile("tests/fixtures/Field.wav");
  await page.addInitScript(() => {
    Object.defineProperty(window, "poleDesktop", {
      value: {
        bootstrap: async () => ({
          serverUrl: "http://127.0.0.1:47839",
          token: "pole-test-key-with-at-least-24-characters",
        }),
      },
    });
  });
  await page.route("**/api/search?*", async (route) => {
    const query = new URL(route.request().url()).searchParams;
    if (query.get("q") !== "indie alternative music")
      expect(query.get("source")).toBe("youtube");
    await route.fulfill({
      json: {
        tracks: [
          {
            id: "youtube_BaW_jenozKc",
            title: "Музыка сразу",
            artist: "Test",
            album: "",
            genre: "",
            duration: 6,
            source: "youtube",
            sourceUrl: "https://www.youtube.com/watch?v=BaW_jenozKc",
            liked: false,
            addedAt: 1,
            updatedAt: 1,
            deleted: false,
          },
        ],
      },
    });
  });
  await page.route(/\/api\/(prepare|stream)$/, (route) =>
    route.fulfill({ json: { path: "/media/fixture" } }),
  );
  await page.route("**/media/fixture", (route) =>
    route.fulfill({ body: audio, contentType: "audio/wav" }),
  );
  await page.goto("/");
  await navigate(page, "Поиск");
  await expect(
    page.getByRole("button", { name: "Подключить сервер" }),
  ).toHaveCount(0);
  await page.getByLabel("Поиск музыки").fill("Музыка сразу");
  await page.getByLabel("Поиск музыки").press("Enter");
  await page
    .getByRole("button", { name: "Воспроизвести Музыка сразу", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: "Пауза", exact: true }),
  ).toBeVisible();
});
