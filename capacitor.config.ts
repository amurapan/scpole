import type { CapacitorConfig } from "@capacitor/cli";
const config: CapacitorConfig = {
  appId: "app.pole.music",
  appName: "Поле",
  webDir: "dist",
  android: { backgroundColor: "#101210" },
  ios: { backgroundColor: "#101210", contentInset: "never" },
  server: { androidScheme: "https" },
  plugins: {
    CapacitorHttp: { enabled: true },
    SystemBars: { insetsHandling: "css", initialViewportFitValueHint: "cover" },
  },
};
export default config;
