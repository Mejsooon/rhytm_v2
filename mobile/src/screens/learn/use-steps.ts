import { useEffect, useRef, useState } from "react";
import { AppState } from "react-native";

const DELAY_MS = 600;

// A number set with "less" and "more": on the screen at once, saved a moment after the last tap
export function useSteps(saved: number | undefined, save: (value: number) => Promise<unknown>) {
  const [next, setNext] = useState<number | null>(null);
  const waiting = useRef<{ timer: ReturnType<typeof setTimeout>; send: () => void } | null>(null);
  const flush = () => {
    const now = waiting.current;
    if (!now) return;
    waiting.current = null;
    clearTimeout(now.timer);
    now.send();
  };
  // Leaving the module or the app must not lose a change
  useEffect(() => {
    const app = AppState.addEventListener("change", (state) => state !== "active" && flush());
    return () => {
      app.remove();
      flush();
    };
  }, []);
  const change = (value: number) => {
    if (waiting.current) clearTimeout(waiting.current.timer);
    setNext(value);
    waiting.current = { timer: setTimeout(flush, DELAY_MS), send: () => void save(value).finally(() => setNext((now) => (now === value ? null : now))) };
  };
  return { value: next ?? saved, change };
}
