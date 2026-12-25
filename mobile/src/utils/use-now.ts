import { useEffect, useState } from "react";
import { AppState } from "react-native";

// Exact to the minute, also right after coming back to the app
export function useNow(): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const wait = () => {
      clearTimeout(timer);
      setNow(new Date());
      timer = setTimeout(wait, 60_000 - (Date.now() % 60_000) + 50);
    };
    timer = setTimeout(wait, 60_000 - (Date.now() % 60_000) + 50);
    const app = AppState.addEventListener("change", (state) => state === "active" && wait());
    return () => {
      clearTimeout(timer);
      app.remove();
    };
  }, []);
  return now;
}
