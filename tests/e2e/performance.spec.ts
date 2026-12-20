import { test, expect } from "@playwright/test";
import { navigate } from "./navigation";

test("large library windows rows and restores scroll without clock-driven screen renders", async ({
  page,
}) => {
  await page.goto("/");
  await page.evaluate(async () => {
    // @ts-expect-error Vite integration import.
    const { db } = await import("/src/core/db.ts");
    await db.tracks.bulkPut(
      Array.from({ length: 2000 }, (_, i) => ({
        id: `local_${i.toString(16).padStart(64, "0")}`,
        source: "local",
        title: `Track ${i}`,
        artist: `Artist ${i}`,
        album: "Test",
        genre: "",
        duration: 180,
        liked: false,
        addedAt: i + 1,
        updatedAt: i + 1,
        deleted: false,
      })),
    );
  });
  await navigate(page, "Моя музыка");
  await expect(
    page.getByRole("button", { name: "Воспроизвести Track 1999", exact: true }),
  ).toBeVisible();
  expect(await page.locator(".track-row").count()).toBeLessThan(45);
  await page.evaluate(() => window.scrollTo(0, 30000));
  await page.waitForTimeout(150);
  const before = await page.evaluate(() => scrollY);
  expect(before).toBeGreaterThan(29000);
  expect(await page.locator(".track-row").count()).toBeLessThan(45);
  await navigate(page, "Поиск");
  await navigate(page, "Моя музыка");
  await expect.poll(() => page.evaluate(() => scrollY)).toBeCloseTo(before, -1);
  const renders = await page.evaluate(async () => {
    // @ts-expect-error Integration imports use the same React singleton as the app.
    const React = (await import("/node_modules/.vite/deps/react.js")).default;
    // @ts-expect-error Vite integration import.
    const { createRoot } = (
      await import("/node_modules/.vite/deps/react-dom_client.js")
    ).default;
    // @ts-expect-error Vite integration import.
    const { usePlaybackView } = await import("/src/core/playback-view.ts");
    // @ts-expect-error Vite integration import.
    const { usePlayer } = await import("/src/core/player.ts");
    let count = 0;
    function Probe() {
      usePlaybackView();
      count++;
      return null;
    }
    const node = document.createElement("div");
    document.body.append(node);
    const root = createRoot(node);
    root.render(React.createElement(Probe));
    // Concurrent React can commit after the first animation frame.
    for (let i = 0; count === 0 && i < 60; i++)
      await new Promise((r) => requestAnimationFrame(r));
    const initial = count;
    for (let i = 0; i < 30; i++) {
      usePlayer.getState().set({ position: i });
      await new Promise((r) => requestAnimationFrame(r));
    }
    root.unmount();
    node.remove();
    return { initial, final: count };
  });
  expect(renders.initial).toBe(1);
  expect(renders.final).toBe(1);
});

test("prepared result plays from its existing audio buffer and the main destinations stay accessible", async ({
  page,
}) => {
  const { readFile } = await import("node:fs/promises");
  const wav = await readFile("tests/fixtures/Field.wav");
  await page.addInitScript(() =>
    localStorage.setItem(
      "pole-settings",
      JSON.stringify({
        version: 1,
        state: {
          language: "ru",
          serverUrl: "http://127.0.0.1:47839",
          token: "pole-test-key-with-at-least-24-characters",
          autoSync: false,
        },
      }),
    ),
  );
  let streamRequests = 0,
    audioRequests = 0;
  await page.route("**/api/search?*", (r) =>
    r.fulfill({ json: { tracks: [] } }),
  );
  await page.route("**/api/stream", (r) => {
    streamRequests++;
    return r.fulfill({ json: { path: "/media/prebuffer-test" } });
  });
  await page.route("**/media/prebuffer-test", (r) => {
    audioRequests++;
    return r.fulfill({ body: wav, contentType: "audio/wav" });
  });
  await page.goto("/");
  await page.evaluate(async () => {
    // @ts-expect-error Vite integration import.
    const { warmTrack } = await import("/src/core/api.ts");
    const track = {
      id: "youtube_BB49x_uMlGA",
      title: "Prepared",
      artist: "Test",
      source: "youtube",
      sourceUrl: "https://www.youtube.com/watch?v=BB49x_uMlGA",
      duration: 12,
      addedAt: 1,
      updatedAt: 1,
    };
    (window as any).testTrack = track;
    await warmTrack(track);
  });
  await expect.poll(() => audioRequests).toBe(1);
  await page.waitForTimeout(400);
  await page.evaluate(async () => {
    // @ts-expect-error Vite integration import.
    const { playQueue } = await import("/src/core/player.ts");
    await playQueue([(window as any).testTrack]);
  });
  await expect(
    page.getByRole("button", { name: "Пауза", exact: true }),
  ).toBeVisible();
  expect(streamRequests).toBe(1);
  expect(audioRequests).toBe(1);
  const sample = await page.evaluate(async () => {
    // @ts-expect-error Vite integration import.
    return (await import("/src/core/playback-metrics.ts"))
      .playbackMetrics()
      .at(-1);
  });
  expect(sample.prepared).toBe(true);
  expect(sample.audible).toBeLessThan(1000);
  await expect(
    page.locator(".main-nav:visible button,.mobile-nav:visible button"),
  ).toHaveText(
    page.viewportSize()!.width <= 760
      ? ["Главная", "Поиск", "Моя музыка", "Студия"]
      : [
          "Главная",
          "Поиск",
          "Моя музыка",
          "Избранное",
          "Студия",
          "Слушаем вместе",
        ],
  );
  await expect(page.locator(".hero,.quick-grid,.feature-grid")).toHaveCount(0);
});
