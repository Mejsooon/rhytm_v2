import { useEffect, useSyncExternalStore } from "react";

// How many of something are on the screen now, for what has to know from far away
function counter() {
  let mounted = 0;
  const listeners = new Set<() => void>();
  const count = (change: 1 | -1) => {
    mounted += change;
    listeners.forEach((listener) => listener());
  };
  const howMany = () => mounted;
  const isAny = () => mounted > 0;
  const subscribe = (listener: () => void) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
  };
  const useCounted = (isMounted: boolean) =>
    useEffect(() => {
      if (!isMounted) return;
      count(1);
      return () => count(-1);
    }, [isMounted]);
  const useAny = () => useSyncExternalStore(subscribe, isAny, () => false);
  return { howMany, isAny, useCounted, useAny };
}

// iOS shows only one sheet at a time, so one that opens by itself has to wait
export const { howMany: openSheets, isAny: isAnySheet, useCounted: useCountedSheet, useAny: useAnySheet } = counter();
// ...and opens no other window until it has gone. `left`: how many may stay, such as the assistant, which counts as one.
export function afterSheets(go: () => void, left = 0) {
  if (openSheets() > left) setTimeout(() => afterSheets(go, left), 50);
  else go();
}
// A bar of its own at the bottom of a screen, in place of the tabs
export const { useCounted: useBottomBar, useAny: useAnyBottomBar } = counter();
