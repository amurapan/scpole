import { defineConfig, devices } from "@playwright/test";
export default defineConfig({
  testDir: "tests/e2e",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 120000,
  expect: { timeout: 15000 },
  reporter: "list",
  use: {
    locale: "ru-RU",
    baseURL: "http://127.0.0.1:5198",
    trace: { mode: "retain-on-failure", screenshots: false, snapshots: true },
    launchOptions: {
      executablePath: process.env.CHROMIUM_PATH,
      args: [
        "--no-sandbox",
        "--disable-gpu",
        "--renderer-process-limit=2",
        "--autoplay-policy=no-user-gesture-required",
      ],
    },
  },
  webServer: [
    {
      command: "npm run dev",
      url: "http://127.0.0.1:5198",
      reuseExistingServer: false,
    },
    {
      command: "npm run preview -- --port 5200 --strictPort",
      url: "http://127.0.0.1:5200",
      reuseExistingServer: false,
    },
    {
      command: "node tests/fixtures/start-server.mjs",
      url: "http://127.0.0.1:47839/healthz",
      reuseExistingServer: false,
    },
  ],
  projects: [
    {
      name: "desktop",
      use: {
        ...devices["Desktop Chrome"],
        viewport: { width: 1440, height: 1000 },
      },
    },
    { name: "mobile", use: { ...devices["Pixel 7"] } },
  ],
});
