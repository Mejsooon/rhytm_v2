import { useEffect } from "react";
import { AppState } from "react-native";

import { useLatest } from "./use-latest";

export function useOnLeave(action: () => void) {
  const latest = useLatest(action);
  useEffect(() => {
    const app = AppState.addEventListener("change", (state) => state === "background" && latest()());
    return () => app.remove();
  }, [latest]);
}
