"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { usePathname } from "next/navigation";

import { AskLayer } from "./ask-layer";

type AskContextValue = { on: boolean; toggle: () => void; register: () => () => void };

const AskContext = createContext<AskContextValue | null>(null);

// null = the account has no assistant
export const useAsk = (): AskContextValue | null => useContext(AskContext);

// The "Zapytaj" mode of the screens whose header has its switch. Only for accounts with the assistant.
export function AskProvider({ children }: { children: ReactNode }) {
  const [on, setOn] = useState(false);
  // Switches on the screen: Ctrl J works only where the header has one, and the mode ends where none is left
  const [switches, setSwitches] = useState(0);
  const path = usePathname();
  const [seenPath, setSeenPath] = useState(path);
  if (seenPath !== path) {
    setSeenPath(path);
    setOn(false);
  }
  if (on && switches === 0) setOn(false);

  const toggle = useCallback(() => setOn((value) => !value), []);
  const register = useCallback(() => {
    setSwitches((count) => count + 1);
    return () => setSwitches((count) => count - 1);
  }, []);

  useEffect(() => {
    if (switches === 0) return;
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey || e.key.toLowerCase() !== "j") return;
      e.preventDefault();
      toggle();
    };
    document.addEventListener("keydown", onKey, true);
    return () => document.removeEventListener("keydown", onKey, true);
  }, [switches, toggle]);

  const end = useCallback(() => setOn(false), []);
  const value = useMemo(() => ({ on, toggle, register }), [on, toggle, register]);
  return (
    <AskContext value={value}>
      {children}
      {on && <AskLayer onEnd={end} />}
    </AskContext>
  );
}
