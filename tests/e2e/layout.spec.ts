import { test, expect, type Page } from "@playwright/test";
import { navigate } from "./navigation";

async function populate(page: Page) {
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: "Главная", exact: true }),
  ).toBeVisible();
  await page.evaluate(async () => {
    // @ts-expect-error Vite integration import.
    const { db } = await import("/src/core/db.ts");
    // @ts-expect-error Vite integration import.
    const { usePlayer } = await import("/src/core/player.ts");
    const tracks = Array.from({ length: 31 }, (_, i) => ({
      id: `local_${i.toString(16).padStart(64, "0")}`,
      source: "local",
      title: `Track ${i}`,
      artist: "A very long artist name",
      album: "Album",
      genre: "Indie",
      duration: 180,
      liked: i < 5,
      addedAt: i + 1,
      updatedAt: i + 1,
      deleted: false,
    }));
    await db.tracks.bulkPut(tracks);
    usePlayer
      .getState()
      .set({ queue: tracks, index: 0, duration: 180, position: 10 });
  });
}
async function settings(page: Page) {
  await page
    .locator(".topbar-actions,.sidebar-bottom")
    .getByRole("button", { name: "Настройки", exact: true })
    .filter({ visible: true })
    .click();
}
async function back(page: Page) {
  return page.evaluate(async () => {
    // @ts-expect-error Same dispatcher used by the Android Back listener.
    const { handleBack } = await import("/src/core/back-navigation.ts");
    return handleBack();
  });
}

test("safe areas, library controls and fixed player fit narrow and intermediate widths", async ({
  page,
}, info) => {
  await populate(page);
  const mobile = info.project.name === "mobile";
  for (const width of mobile ? [360, 412, 730] : [1024, 1440]) {
    await page.setViewportSize({ width, height: 850 });
    await page.evaluate(() => {
      // Exercise the edge-to-edge path even in desktop Chromium, including a cutout.
      document.documentElement.style.setProperty(
        "--safe-area-inset-top",
        "32px",
      );
      document.documentElement.style.setProperty(
        "--safe-area-inset-bottom",
        "24px",
      );
      document.documentElement.style.setProperty(
        "--safe-area-inset-left",
        "8px",
      );
      document.documentElement.style.setProperty(
        "--safe-area-inset-right",
        "8px",
      );
    });
    await navigate(page, "Моя музыка");
    await page.evaluate(() => scrollTo(0, 0));
    const search = await page.locator(".global-search").boundingBox();
    expect(search!.y).toBeGreaterThanOrEqual(32);
    await settings(page); // Includes the former 701–760 px navigation gap.
    await expect(page.locator(".settings-nav")).toBeVisible();
    await navigate(page, "Моя музыка");
    const menu = page.locator(".library-more");
    await menu.locator("summary").click();
    await expect(menu).toHaveAttribute("open", "");
    await page.locator(".library-heading h1").click();
    await expect(menu).not.toHaveAttribute("open");
    if (mobile) {
      expect(
        await page
          .locator(".library-filters")
          .evaluate(
            (el) => getComputedStyle(el, "::-webkit-scrollbar").display,
          ),
      ).toBe("none");
      const tabs = await page
        .locator(".library-toolbar .tabs button")
        .evaluateAll((nodes) =>
          nodes.map((el) => ({
            width: el.clientWidth,
            content: el.scrollWidth,
          })),
        );
      expect(tabs.every((t) => t.content <= t.width + 1)).toBe(true);
      const next = await page
        .locator(".player-bar")
        .getByRole("button", { name: "Следующий трек", exact: true })
        .boundingBox();
      const play = await page.locator(".player-bar .play-button").boundingBox();
      expect(next!.x).toBeGreaterThanOrEqual(play!.x + play!.width);
      const nav = await page.locator(".mobile-nav button").last().boundingBox();
      expect(nav!.y + nav!.height).toBeLessThanOrEqual(850 - 24);
    }
    await page.evaluate(() =>
      scrollTo(0, document.documentElement.scrollHeight),
    );
    const last = await page.locator(".track-row").last().boundingBox();
    const player = await page.locator(".player-bar").boundingBox();
    expect(last!.y + last!.height).toBeLessThanOrEqual(player!.y);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth - innerWidth,
      ),
    ).toBeLessThanOrEqual(1);
  }
});

test("settings and dialogs stay inside safe areas and Back dismisses the top surface", async ({
  page,
}, info) => {
  if (info.project.name === "mobile")
    await page.setViewportSize({ width: 360, height: 740 });
  await populate(page);
  await page.evaluate(() => {
    document.documentElement.style.setProperty("--safe-area-inset-top", "32px");
    document.documentElement.style.setProperty(
      "--safe-area-inset-bottom",
      "24px",
    );
  });
  await settings(page);
  await page.getByRole("tab", { name: "Устройства", exact: true }).click();
  await expect(page.locator(".settings-page h1")).toHaveText("Устройства");
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth - innerWidth,
    ),
  ).toBeLessThanOrEqual(1);
  await page.locator(".handoff-card input[type=file]").scrollIntoViewIfNeeded();
  const file = await page
    .locator(".handoff-card input[type=file]")
    .boundingBox();
  expect(file!.x + file!.width).toBeLessThanOrEqual(
    page.viewportSize()!.width - 16,
  );
  expect(await back(page)).toBe(true);
  await expect(page.locator(".settings-nav")).toBeVisible();
  await page.getByRole("tab", { name: "Звук", exact: true }).click();
  const slider = page.locator(".eq-content > label > input[type=range]");
  const toggle = await page.getByLabel("Включить эквалайзер").boundingBox();
  expect(toggle!.width).toBeGreaterThan(toggle!.height * 1.5);
  expect(
    await slider.evaluate((el) => getComputedStyle(el).backgroundSize),
  ).toBe("100% 4px");
  await page
    .getByRole("button", { name: "Развернуть плеер", exact: true })
    .click();
  const player = page.locator(".expanded-player");
  await expect(player).toBeVisible();
  await player.getByRole("button", { name: "Ещё", exact: true }).click();
  await expect(page.locator(".modal")).toBeVisible();
  const modal = await page.locator(".modal").boundingBox();
  expect(modal!.y).toBeGreaterThanOrEqual(32);
  expect(modal!.y + modal!.height).toBeLessThanOrEqual(
    page.viewportSize()!.height - 24,
  );
  expect(await back(page)).toBe(true);
  await expect(page.locator(".modal")).toHaveCount(0);
  await expect(player).toBeVisible();
  expect(await back(page)).toBe(true);
  await expect(player).toHaveCount(0);
  await expect(page.locator(".settings-page h1")).toHaveText("Звук");
  expect(await back(page)).toBe(true);
  await expect(page.locator(".settings-nav")).toBeVisible();
});

test("library tabs fit longer translations and search sources remain reachable", async ({
  page,
}, info) => {
  await populate(page);
  if (info.project.name === "mobile")
    await page.setViewportSize({ width: 320, height: 740 });
  for (const code of ["de", "fr", "ar", "ru"]) {
    await page.evaluate(async (language) => {
      // @ts-expect-error Vite integration import.
      const { useSettings } = await import("/src/core/settings.ts");
      // @ts-expect-error Use the same language loader as LanguageSelect.
      const { setLanguage } = await import("/src/core/i18n.ts");
      await setLanguage(language);
      useSettings.getState().set({ language });
    }, code);
    await expect(page.locator("html")).toHaveAttribute("lang", code);
    // Navigation labels are translated, but the destination order is stable.
    await page
      .locator(".main-nav,.mobile-nav")
      .filter({ visible: true })
      .getByRole("button")
      .nth(2)
      .click();
    const tabs = await page
      .locator(".library-toolbar .tabs button")
      .evaluateAll((nodes) =>
        nodes.map((el) => ({
          width: el.clientWidth,
          content: el.scrollWidth,
        })),
      );
    expect(
      tabs.every((t) => t.content <= t.width + 1),
      code,
    ).toBe(true);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth - innerWidth,
      ),
      code,
    ).toBeLessThanOrEqual(1);
  }
  await navigate(page, "Поиск");
  const source = page
    .locator(".search-controls")
    .getByRole("button", { name: "SoundCloud", exact: true });
  await expect(source).toBeInViewport();
  await source.click();
  await expect(source).toHaveClass("active");
});

test("landscape player controls and the queue remain visible above system navigation", async ({
  page,
}, info) => {
  test.skip(info.project.name !== "mobile", "Phone landscape layout");
  await page.setViewportSize({ width: 740, height: 360 });
  await populate(page);
  await page.evaluate(() => {
    document.documentElement.style.setProperty("--safe-area-inset-top", "28px");
    document.documentElement.style.setProperty(
      "--safe-area-inset-bottom",
      "24px",
    );
  });
  await page
    .getByRole("button", { name: "Развернуть плеер", exact: true })
    .click();
  const player = page.locator(".expanded-player");
  await expect(player).toBeVisible();
  await player.evaluate((el) =>
    Promise.all(el.getAnimations().map((a) => a.finished)),
  );
  const play = await player.locator(".play-button").boundingBox();
  expect(play!.y + play!.height).toBeLessThanOrEqual(360 - 24);
  await player
    .getByRole("button", { name: "Открыть очередь", exact: true })
    .click();
  await expect(player).toHaveCount(0);
  const queue = page.locator(".queue-tracks");
  const box = await queue.boundingBox();
  expect(box!.height).toBeGreaterThan(72);
  await queue.evaluate((el) => {
    el.scrollTop = el.scrollHeight;
  });
  const last = await page.locator(".queue-track").last().boundingBox();
  expect(last!.y + last!.height).toBeLessThanOrEqual(360 - 24);
  expect(await back(page)).toBe(true);
  await expect(queue).toHaveCount(0);
});
