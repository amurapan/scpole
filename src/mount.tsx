import { tr } from "./core/i18n";
import { setLanguage } from "./core/i18n";
import { useSettings } from "./core/settings";
import { Component, type ErrorInfo, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import "@fontsource-variable/manrope";
import "./styles.css";
import "./material.css";
import "./refinement.css";
import "./flow.css";
import "./studio.css";
import "@fontsource/pt-serif/400-italic.css";
import "./field.css";
import "./redesign.css";
import { Capacitor } from "@capacitor/core";
class ErrorBoundary extends Component<
  {
    children: ReactNode;
  },
  {
    error: boolean;
  }
> {
  state = { error: false };
  static getDerivedStateFromError() {
    return { error: true };
  }
  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("Pole UI error", error, info.componentStack);
  }
  render() {
    return this.state.error ? (
      <div className="fatal-error">
        <h1>{tr("Не удалось открыть Поле")}</h1>
        <p>
          {tr(
            "Перезапусти приложение. Твоя библиотека остаётся на устройстве.",
          )}
        </p>
        <button onClick={() => location.reload()}>
          {tr("Попробовать снова")}
        </button>
      </div>
    ) : (
      this.props.children
    );
  }
}
void setLanguage(useSettings.getState().language)
  .catch(() => setLanguage("ru"))
  .then(() =>
    createRoot(document.getElementById("root")!).render(
      <ErrorBoundary>
        <App />
      </ErrorBoundary>,
    ),
  );
if (
  "serviceWorker" in navigator &&
  import.meta.env.PROD &&
  !("poleDesktop" in window) &&
  !Capacitor.isNativePlatform()
) {
  const register = () =>
    navigator.serviceWorker.register("./sw.js").catch(() => {});
  if (document.readyState === "complete") void register();
  else window.addEventListener("load", register, { once: true });
}
