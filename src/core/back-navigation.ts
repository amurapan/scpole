import { useEffect, useRef } from "react";

// Overlays register after their parent screen. Android Back dismisses the top
// surface first, including a dialog opened from the full-screen player.
const handlers: Array<() => void> = [];
export function handleBack(): boolean {
  const handler = handlers.at(-1);
  if (!handler) return false;
  handler();
  return true;
}
export function useBackHandler(handler: () => void, enabled = true) {
  const latest = useRef(handler);
  latest.current = handler;
  useEffect(() => {
    if (!enabled) return;
    const callback = () => latest.current();
    handlers.push(callback);
    return () => {
      const index = handlers.indexOf(callback);
      if (index >= 0) handlers.splice(index, 1);
    };
  }, [enabled]);
}
