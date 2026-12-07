import { navigate, libraryAction, openDiscover, like } from "./navigation";
import { test, expect } from "@playwright/test";
import path from "node:path";
test.use({ baseURL: "http://127.0.0.1:5200" });
test("production app opens and imports audio without a network", async ({
  page,
  context,
}) => {
  await page.goto("/");
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
    if (!navigator.serviceWorker.controller)
      await new Promise<void>((resolve) =>
        navigator.serviceWorker.addEventListener(
          "controllerchange",
          () => resolve(),
          { once: true },
        ),
      );
  });
  await context.setOffline(true);
  await page.reload();
  await expect(
    page.getByRole("heading", { name: "Главная", exact: true }),
  ).toBeVisible();
  await page
    .getByLabel("Импорт аудиофайлов")
    .setInputFiles(path.resolve("tests/fixtures/Field.wav"));
  await expect(
    page.getByRole("button", { name: "Воспроизвести Field", exact: true }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Воспроизвести Field", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: "Пауза", exact: true }),
  ).toBeVisible();
});
