import { tr } from "./i18n";
import { create } from "zustand";
interface UI {
  message: string | null;
  kind: "info" | "error";
  notify: (message: string, kind?: "info" | "error") => void;
}
let timer: ReturnType<typeof setTimeout>;
export const useUI = create<UI>((set) => ({
  message: null,
  kind: "info",
  notify: (message, kind = "info") => {
    clearTimeout(timer);
    set({ message, kind });
    timer = setTimeout(
      () => set({ message: null }),
      kind === "error" ? 8000 : 4500,
    );
  },
}));
export function notify(message: string) {
  useUI.getState().notify(message);
}
export function report(error: unknown) {
  useUI
    .getState()
    .notify(
      error instanceof Error
        ? error.message
        : tr("Не удалось выполнить действие"),
      "error",
    );
}
export function task(fn: () => Promise<unknown>) {
  fn().catch(report);
}
