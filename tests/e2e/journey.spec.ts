import { expect, test } from "@playwright/test";

test("journey follows native scroll both ways, plays a cover and honours motion settings", async ({
  page,
  isMobile,
}) => {
  await page.route("https://api.github.com/**", (r) =>
    r.fulfill({ json: { assets: [] } }),
  );
  // The cover scene and native controls must still work without a GPU.
  await page.addInitScript(() => {
    const get = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (
      type: string,
      ...args: unknown[]
    ) {
      if (type === "webgl2") return null;
      return Reflect.apply(get, this, [type, ...args]);
    } as typeof get;
  });
  await page.goto("/site/");
  const stage = page.locator(".viewfinder");
  const travel = (p: number) =>
    stage.evaluate((node, v) => {
      scrollTo({
        top:
          (document.querySelector<HTMLElement>("#wave")!.offsetTop -
            node.clientHeight) *
          v,
        behavior: "instant",
      });
    }, p);
  await expect(page.locator(".poster")).toBeVisible();
  await travel(0.35);
  await expect(page.locator(".poster")).toBeHidden();
  const cover = page.locator(".sleeves button").nth(1);
  await expect(cover).toBeInViewport();
  await expect(page.locator(".skip")).toHaveCSS("opacity", "1");
  // The cover hovers, so sample its live hit area instead of waiting for it to stop moving.
  const target = await cover.evaluate((el) => {
    const r = el.getBoundingClientRect();
    return {
      x: (Math.max(0, r.left) + Math.min(innerWidth, r.right)) / 2,
      y: (r.top + r.bottom) / 2,
    };
  });
  if (isMobile) await page.touchscreen.tap(target.x, target.y);
  else await page.mouse.click(target.x, target.y);
  await expect(cover).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator(".now h3")).toHaveText("Прибой");
  await travel(0.995);
  await expect(page.locator(".journey-caption")).not.toHaveAttribute(
    "inert",
    "",
  );
  await travel(0);
  await expect(page.locator(".headline")).toHaveCSS("opacity", "1");
  await expect(page.locator(".demo-deck")).toContainText("Прибой");
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect(page.locator(".vista")).toBeHidden();
  await expect(stage).toHaveCSS("position", "relative");
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await expect(stage).toHaveCSS("position", "sticky");
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(page.viewportSize()!.width);
});

test("karaoke seeks by word, freezes, and follows the active line after manual browsing", async ({
  page,
}) => {
  await page.route("https://api.github.com/**", (r) =>
    r.fulfill({ json: { assets: [] } }),
  );
  await page.goto("/site/#lyrics");
  const play = page.locator(".sing-play");
  await play.click();
  await expect(play).toHaveAttribute("aria-label", "Пауза");
  const position = page.locator(".sing-info input");
  await position.fill("17.5");
  const current = page.locator(".sing-row[aria-current=true]");
  await expect(current).toContainText("Нам бы за ними");
  await expect(current.locator(".sing-ink").first()).toHaveCSS(
    "--played",
    "115.00%",
  );
  await play.click();
  await expect(play).toHaveAttribute("aria-label", "Слушать с текстом");
  const styles = () =>
    current
      .locator(".sing-ink")
      .evaluateAll((nodes) => nodes.map((n) => n.getAttribute("style")));
  await position.fill("17.50");
  const still = await styles();
  await page.waitForTimeout(300);
  expect(await styles()).toEqual(still);
  await page.getByRole("button", { name: "сорваться", exact: true }).click();
  await expect
    .poll(async () => Number(await position.inputValue()))
    .toBeGreaterThan(20);
  await page.getByRole("link", { name: "Открыть в браузере" }).click();
  await expect(
    page.getByRole("heading", { name: "Главная", exact: true }),
  ).toBeVisible();
  await page.evaluate(() => window.dispatchEvent(new Event("pole:lyrics")));
  await expect(page.locator(".modal .sing-view")).toBeVisible();
  if ((await play.getAttribute("aria-label")) === "Пауза") await play.click();
  await position.fill("17.50");
  await expect(current).toContainText("Нам бы за ними");
  await page.locator(".sing-list").dispatchEvent("wheel", { deltaY: 170 });
  await expect(page.locator(".sing-view")).toHaveClass(/browsing/);
  await page.getByRole("button", { name: "К текущей строке" }).click();
  await expect(page.locator(".sing-view")).not.toHaveClass(/browsing/);
  await page.getByLabel("Текст позже").click();
  await expect(page.locator(".sing-offset output")).toHaveText("0.25 s");
  await page.getByRole("button", { name: "Следующая строка" }).click();
  await expect(current).toContainText("Выше качается свет");
  await expect
    .poll(async () => Number(await position.inputValue()))
    .toBeGreaterThan(21.9);
  await page.getByRole("checkbox", { name: "По словам" }).uncheck();
  await expect(current.locator(".sing-ink")).toHaveCount(0);
});
test("the landing menu returns keyboard focus and closes on an outside tap", async ({
  page,
  isMobile,
}) => {
  test.skip(!isMobile);
  await page.route("https://api.github.com/**", (r) =>
    r.fulfill({ json: { assets: [] } }),
  );
  await page.goto("/site/");
  const opener = page.getByRole("button", { name: "Открыть меню" });
  await opener.tap();
  await expect(
    page.getByRole("link", { name: "Записи", exact: true }),
  ).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(opener).toBeFocused();
  await opener.tap();
  await page.locator(".headline h1").tap();
  await expect(page.locator("#site-nav")).toBeHidden();
});

test("slow command and app requests give feedback until playback and the app are ready", async ({
  page,
}) => {
  await page.route("https://api.github.com/**", (r) =>
    r.fulfill({ json: { assets: [] } }),
  );
  await page.goto("/site/");
  let releaseAudio!: () => void;
  const delayedTrack = new Promise<void>((resolve) => {
    releaseAudio = resolve;
  });
  await page.route("**/take-3.mp3*", async (r) => {
    await delayedTrack;
    await r.continue();
  });
  await page.getByLabel("Команда для демо").fill("Включи Клевер");
  await page.getByRole("button", { name: "Выполнить команду" }).click();
  try {
    await expect(page.getByRole("status")).toHaveText("Выполняю команду…");
  } finally {
    releaseAudio();
  }
  await expect(page.getByRole("status")).toHaveText("Клевер");
  let releaseApp!: () => void;
  const delayedApp = new Promise<void>((resolve) => {
    releaseApp = resolve;
  });
  await page.route("**/src/mount.tsx*", async (r) => {
    await delayedApp;
    await r.continue();
  });
  await page.getByRole("link", { name: "Открыть в браузере" }).click();
  try {
    await expect(page.getByRole("status")).toHaveText("Открываем плеер…");
  } finally {
    releaseApp();
  }
  await expect(
    page.getByRole("heading", { name: "Главная", exact: true }),
  ).toBeVisible();
  await expect(page.getByText("Открываем плеер…")).toHaveCount(0);
});
