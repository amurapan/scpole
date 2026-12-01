import { useEffect } from "react";
import { useSettings } from "./settings";
import { syncLibrary } from "./api";
export function useAutoSync() {
  const { autoSync, serverUrl, token } = useSettings();
  useEffect(() => {
    if (!autoSync || !serverUrl || !token) return;
    const run = () => {
      if (navigator.onLine && document.visibilityState === "visible")
        void syncLibrary().catch(() => {});
    };
    const initial = setTimeout(run, 10000);
    const interval = setInterval(run, 120000);
    document.addEventListener("visibilitychange", run);
    window.addEventListener("online", run);
    return () => {
      clearTimeout(initial);
      clearInterval(interval);
      document.removeEventListener("visibilitychange", run);
      window.removeEventListener("online", run);
    };
  }, [autoSync, serverUrl, token]);
}
