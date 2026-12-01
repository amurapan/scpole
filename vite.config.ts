import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
export default defineConfig({
  plugins: [react()],
  optimizeDeps: { entries: ["index.html"] },
  base: "./",
  server: {
    port: 5198,
    strictPort: true,
    watch: {
      followSymlinks: false,
      ignored: [
        "**/.tools/**",
        "**/.signing/**",
        "**/vendor/**",
        "**/release/**",
        "**/android/**",
        "**/ios/**",
      ],
    },
  },
  build: { chunkSizeWarningLimit: 700 },
});
