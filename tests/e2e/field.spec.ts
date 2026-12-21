import { test, expect } from "@playwright/test";
test.beforeEach(async ({ page }) => {
  await page.route("https://api.github.com/**", (r) =>
    r.fulfill({ json: { assets: [] } }),
  );
});
test("the landing accepts a file, a demo never replaces the saved queue or history", async ({
  page,
}) => {
  await page.goto("/site/");
  await page.locator("#local input").setInputFiles("tests/fixtures/Field.wav");
  await expect(page.locator(".player-bar .now-playing")).toContainText("Field");
  await expect(page.locator(".player-bar .play-button")).toHaveAttribute(
    "aria-label",
    "Пауза",
  );
  await page.goto("/site/");
  await page.getByLabel("Команда для демо").fill("Включи Клевер и замедли");
  await page.getByRole("button", { name: "Выполнить команду" }).click();
  await expect(page.locator(".command-demo [role=status]")).toContainText(
    "Клевер",
  );
  await expect
    .poll(() =>
      page.evaluate(async () => {
        const { audio } = await import("/src/core/player.ts" as string);
        return audio.playbackRate;
      }),
    )
    .toBe(0.8);
  await page.getByRole("link", { name: "Открыть плеер", exact: true }).click();
  await expect(page.locator(".player-bar .now-playing")).toContainText(
    "Клевер",
  );
  await page.reload();
  await expect(page.locator(".player-bar .now-playing")).toContainText("Field");
  expect(
    await page.evaluate(async () => {
      const { db } = await import("/src/core/db.ts" as string);
      const rows = [
        ...(await db.history.toArray()),
        ...(await db.listening.toArray()),
      ];
      return rows.some((row) => row.trackId.startsWith("pole_take_"));
    }),
  ).toBe(false);
});
test("expanded waveform repeats a selected section until released", async ({
  page,
}) => {
  await page.goto("/");
  await page.locator(".field-feature .listen").click();
  await expect(page.locator(".player-bar .play-button")).toHaveAttribute(
    "aria-label",
    "Пауза",
  );
  await page.locator(".player-bar .now-playing").click();
  await expect(page.locator(".segment-bars i")).toHaveCount(112);
  await page.getByLabel("Ещё").click();
  await page.getByRole("button", { name: "Повтор фрагмента", exact: true }).click();
  await page.getByLabel("Начало фрагмента").click();
  await page.waitForTimeout(1100);
  await page.getByLabel("Конец фрагмента").click();
  const button = page.getByLabel("Повтор фрагмента");
  await expect(button).toHaveAttribute("aria-pressed", "true");
  const result = await page.evaluate(async () => {
    const { audio } = await import("/src/core/player.ts" as string);
    const start = audio.currentTime;
    await new Promise((resolve) => setTimeout(resolve, 3200));
    return audio.currentTime - start;
  });
  expect(result).toBeLessThan(2.5);
  await button.click();
  await expect(button).toHaveAttribute("aria-pressed", "false");
});
