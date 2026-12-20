import { test, expect } from "@playwright/test";
import { readFile } from "node:fs/promises";

test.beforeEach(async ({ page }) => {
  await page.route("https://api.github.com/**", (r) =>
    r.fulfill({ json: { assets: [] } }),
  );
});

test("the field folds into the shelf in both directions", async ({ page }) => {
  await page.goto("/site/");
  const wave = page.locator("#wave");
  const to = (fraction: number) =>
    wave.evaluate((el, f) => {
      const end = scrollY + el.getBoundingClientRect().top;
      const viewport =
        document.querySelector<HTMLElement>(".viewfinder")!.clientHeight;
      scrollTo({ top: end - (1 - f) * viewport, behavior: "instant" });
    }, fraction);
  const frame = page.locator(".vista");
  await to(0.33);
  await expect(page.locator(".viewfinder")).toHaveAttribute("data-folding", "");
  await expect(frame).not.toHaveCSS("clip-path", "none");
  await to(0.83);
  await expect(frame).toHaveCSS("opacity", "0");
  const cover = page.locator(".albums button").first();
  const rect = await cover.boundingBox();
  expect(rect).toBeTruthy();
  await to(1);
  await expect(page.locator(".viewfinder")).toHaveAttribute("data-ended", "");
  const end = await cover.boundingBox();
  expect(Math.abs(rect!.y - end!.y)).toBeLessThan(2);
  await page.getByLabel("Поиск демо по настроению").fill("Клевер");
  await expect(page.locator(".albums button")).toHaveCount(1);
  await to(0.44);
  await expect(frame).toHaveCSS("opacity", "1");
  await to(0);
  await expect(frame).toHaveCSS("clip-path", "none");
  await expect(page.locator(".journey-caption a")).toHaveCSS(
    "transform",
    "none",
  );
});

test("player themes preserve paused time, scrubbing and volume", async ({
  page,
}) => {
  await page.goto("/site/#features");
  const player = page.locator(".preview");
  await player.locator(".round-play").click();
  await expect(player.locator(".round-play")).toHaveAttribute(
    "aria-label",
    "Пауза",
  );
  await player.locator(".round-play").click();
  const range = player.getByRole("slider");
  await range.fill("13.5");
  await range.press("ArrowRight");
  await expect(range).toHaveValue("13.55");
  for (const name of ["Бумага", "Лес", "Розовый сад", "Полночь", "Графит"]) {
    const theme = page
      .locator(".swatches")
      .getByRole("button", { name, exact: true });
    await theme.click();
    await expect(theme).toHaveAttribute("aria-pressed", "true");
    await expect(page.locator(".theme-name")).toHaveText(name);
    await expect(range).toHaveValue("13.55");
  }
  const volume = page.getByLabel("Громкость", { exact: true });
  const before = await volume.inputValue();
  await player.getByRole("button", { name: "Выключить звук демо" }).click();
  await expect(volume).toHaveValue("0");
  await player.getByRole("button", { name: "Включить звук демо" }).click();
  await expect(volume).toHaveValue(before);
  await player.getByRole("link", { name: "К тексту трека" }).click();
  await expect(page.locator(".sing-info input")).toHaveValue("13.55");
  await expect(page.locator(".sing-play")).toBeInViewport();
});

test("local screen bends on scroll, reduces motion, and imports a dropped recording", async ({
  page,
}) => {
  await page.goto("/site/#local");
  const reel = page.locator(".reel");
  const region = page.locator("#local");
  await expect(reel).toBeInViewport();
  const to = (relative: number) =>
    region.evaluate(
      (el, v) =>
        scrollTo({
          top: el.getBoundingClientRect().top + scrollY + v * innerHeight,
          behavior: "instant",
        }),
      relative,
    );
  await to(0);
  const phase = () =>
    reel.evaluate((el) => Number(el.style.getPropertyValue("--flow")));
  await expect.poll(phase).toBeGreaterThan(0.45);
  await expect.poll(phase).toBeLessThan(0.53);
  await expect(reel.locator(".reel-light")).not.toHaveCSS("clip-path", "none");
  await to(0.78);
  await expect.poll(phase).toBe(1);
  await expect(reel.locator(".pick-label")).toHaveCSS("opacity", "1");
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect(reel).toHaveCSS("position", "relative");
  await expect(reel.locator("canvas")).toBeHidden();
  await reel.scrollIntoViewIfNeeded();
  const chooser = page.waitForEvent("filechooser");
  await reel.getByRole("button", { name: "Выбрать файлы" }).click();
  expect((await chooser).isMultiple()).toBeTruthy();
  const dataTransfer = await page.evaluateHandle(
    (base64) => {
      const dt = new DataTransfer();
      const file = new File(
        [Uint8Array.from(atob(base64), (s) => s.charCodeAt(0))],
        "Field.wav",
        { type: "audio/wav" },
      );
      dt.items.add(file);
      return dt;
    },
    (await readFile("tests/fixtures/Field.wav")).toString("base64"),
  );
  await reel.dispatchEvent("dragover", { dataTransfer });
  await expect(reel).toHaveAttribute("data-drag", "true");
  await reel.dispatchEvent("drop", { dataTransfer });
  await expect(page.locator(".player-bar .now-playing")).toContainText("Field");
  await expect(page.locator(".player-bar .play-button")).toHaveAttribute(
    "aria-label",
    "Пауза",
  );
});
