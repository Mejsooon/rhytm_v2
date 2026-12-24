import { useEffect, useSyncExternalStore } from "react";

let mountedSheets = 0;
const listeners = new Set<() => void>();

function count(change: 1 | -1) {
  mountedSheets += change;
  listeners.forEach((listener) => listener());
}

export function useCountedSheet(isMounted: boolean) {
  useEffect(() => {
    if (!isMounted) return;
    count(1);
    return () => count(-1);
  }, [isMounted]);
}

export const isAnySheet = () => mountedSheets > 0;

// iOS shows only one sheet at a time, so one that opens by itself has to wait
export const useAnySheet = () =>
  useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    isAnySheet,
    () => false,
  );
