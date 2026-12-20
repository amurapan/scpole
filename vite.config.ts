import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
export default defineConfig({
  plugins: [react()],
  optimizeDeps: { entries: ["index.html"] },
  base: "./",
  server: {
    port: 5198,
    strictPort: true,
    fs: {
      deny: [
        ".env",
        ".env.*",
        "*.{crt,pem}",
        "**/.git/**",
        "**/.signing/**",
        "**/.tools/**",
        "**/.data/**",
      ],
    },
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
  build: {
    chunkSizeWarningLimit: 700,
    rollupOptions: { input: { app: "index.html", site: "site/index.html" } },
  },
});
