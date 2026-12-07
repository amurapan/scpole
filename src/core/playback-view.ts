import { useShallow } from "zustand/react/shallow";
import { usePlayer } from "./player";

// The clock has its own subscriber. Controls, queues and screens stay still.
export function usePlaybackView() {
  return usePlayer(
    useShallow(({ position: _position, ...controls }) => controls),
  );
}
