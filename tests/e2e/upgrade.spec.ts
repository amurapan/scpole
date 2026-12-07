import { test, expect } from "@playwright/test";
const connection = {
  serverUrl: "http://127.0.0.1:47839",
  token: "pole-test-key-with-at-least-24-characters",
  autoSync: false,
};
const track = {
  id: "youtube_BB49x_uMlGA",
  title: "YouTube result",
  artist: "Artist",
  album: "",
  genre: "",
  duration: 60,
  source: "youtube",
  sourceUrl: "https://www.youtube.com/watch?v=BB49x_uMlGA",
  liked: false,
  addedAt: 1,
  updatedAt: 1,
  deleted: false,
};
test("switching source repeats the current query without pressing Find", async ({
  page,
}) => {
  await page.addInitScript(
    (c) =>
      localStorage.setItem(
        "pole-settings",
        JSON.stringify({ state: c, version: 1 }),
      ),
    connection,
  );
  const calls: string[] = [];
  await page.route("**/api/search?*", async (route) => {
    const u = new URL(route.request().url());
    calls.push(u.search);
    const source = u.searchParams.get("source");
    await route.fulfill({
      json: {
        tracks: [
          {
            ...track,
            title:
              source === "soundcloud" ? "SoundCloud result" : "YouTube result",
            source: source || "youtube",
          },
        ],
      },
    });
  });
  await page.goto("/");
  await page.getByRole("button", { name: "Найти музыку", exact: true }).click();
  await page.getByLabel("Поиск музыки").fill("ambient");
  await page.getByLabel("Поиск музыки").press("Enter");
  await expect(
    page.getByRole("button", {
      name: "Воспроизвести YouTube result",
      exact: true,
    }),
  ).toBeVisible();
  await page.getByRole("button", { name: "SoundCloud", exact: true }).click();
  await expect(
    page.getByRole("button", {
      name: "Воспроизвести SoundCloud result",
      exact: true,
    }),
  ).toBeVisible();
  await page
    .locator(".main-nav,.mobile-nav")
    .getByRole("button", { name: "Моя музыка", exact: true })
    .filter({ visible: true })
    .first()
    .click();
  await page
    .locator(".main-nav,.mobile-nav")
    .getByRole("button", { name: /^(Поиск|Открывать)$/ })
    .filter({ visible: true })
    .first()
    .click();
  await expect(page.getByLabel("Поиск музыки")).toHaveValue("ambient");
  expect(
    calls.some((x) => x.includes("soundcloud") && x.includes("ambient")),
  ).toBe(true);
  await page.getByRole("button", { name: "YouTube", exact: true }).click();
  await expect(
    page.getByRole("button", {
      name: "Воспроизвести YouTube result",
      exact: true,
    }),
  ).toBeVisible();
  expect(calls).toHaveLength(2);
});
test("imports a playlist, retains Spotify placeholders and opens recap", async ({
  page,
}) => {
  await page.addInitScript(
    (c) =>
      localStorage.setItem(
        "pole-settings",
        JSON.stringify({ state: c, version: 1 }),
      ),
    connection,
  );
  await page.route("**/api/playlist", (r) =>
    r.fulfill({
      json: {
        source: "youtube",
        title: "Test playlist",
        entries: [{ id: "BB49x_uMlGA", title: "Imported song", duration: 60 }],
      },
    }),
  );
  await page.goto("/");
  await page.getByRole("button", { name: /Вся коллекция рядом/ }).click();
  await page
    .getByLabel("Ссылка на плейлист", { exact: true })
    .fill("https://youtube.com/playlist?list=PLabcdefghijk");
  await page.getByRole("button", { name: "Показать треки" }).click();
  await expect(page.getByText("Imported song", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Импортировать 1 треков" }).click();
  await expect(
    page.getByRole("button", { name: "Воспроизвести Imported song" }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: /^(Главная|Слушать)$/ })
    .filter({ visible: true })
    .click();
  await page.getByRole("button", { name: /Вся коллекция рядом/ }).click();
  await page
    .locator('input[type="file"][accept="application/json,.json"]')
    .setInputFiles({
      name: "playlists.json",
      mimeType: "application/json",
      buffer: Buffer.from(
        JSON.stringify({
          playlists: [
            {
              name: "Spotify collection",
              items: [
                {
                  track: {
                    trackName: "Exclusive",
                    artistName: "Artist",
                    trackUri: "spotify:track:4rzfv0JLZfVhOhbSQ8o5jZ",
                  },
                },
              ],
            },
          ],
        }),
      ),
    });
  await expect(
    page.getByText("Нет найденной записи", { exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Импортировать 1 треков" }).click();
  await expect(
    page.getByRole("button", { name: "Воспроизвести Exclusive" }),
  ).toBeDisabled();
  await page
    .getByRole("button", { name: /^(Медиатека|Моя музыка)$/ })
    .filter({ visible: true })
    .click();
  await page.getByRole("button", { name: /^Моё Поле/i }).click();
  await expect(
    page.getByText("Твоя история начинается со звука"),
  ).toBeVisible();
  await page.screenshot({
    path: `.tools/recap-${test.info().project.name}.png`,
    fullPage: true,
  });
});

test("recap counts actual playback and exports a shareable PNG", async ({
  page,
}) => {
  await page.goto("/");
  await page
    .getByLabel("Импорт аудиофайлов")
    .setInputFiles("tests/fixtures/Field.wav");
  await page
    .getByRole("button", { name: "Воспроизвести Field", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: "Пауза", exact: true }),
  ).toBeVisible();
  await page.waitForTimeout(3500);
  await page
    .getByRole("button", { name: "Моя музыка", exact: true })
    .filter({ visible: true })
    .click();
  await page.getByRole("button", { name: /^Моё Поле/i }).click();
  await expect(
    page.getByRole("heading", { name: "Твои треки", exact: true }),
  ).toBeVisible();
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Карточка PNG", exact: true }).click();
  expect((await download).suggestedFilename()).toMatch(/^Pole-\d{4}\.png$/);
  await page.screenshot({
    path: `.tools/recap-data-${test.info().project.name}.png`,
    fullPage: true,
  });
  const nav = page.locator(".mobile-nav");
  if (await nav.isVisible()) {
    const n = await nav.boundingBox(),
      p = await page.locator(".player-bar").boundingBox();
    expect(p!.y + p!.height).toBeLessThanOrEqual(n!.y);
  }
});
