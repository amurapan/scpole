import { defineConfig } from "vitest/config";
export default defineConfig({
  test: {
    include: ["tests/unit/**/*.test.ts", "tests/server/**/*.test.mjs"],
    environment: "node",
    testTimeout: 15000,
  },
});
