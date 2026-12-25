import { useCallback, useRef } from "react";

// Until the new copy comes, a form would open with the old values and write them back
export function useSettle() {
  const settling = useRef<Promise<unknown> | null>(null);
  const settle = useCallback(<Result,>(change: Promise<Result>) => {
    settling.current = change;
    return change.finally(() => {
      if (settling.current === change) settling.current = null;
    });
  }, []);
  const whenFresh = useCallback((open: () => void) => void (settling.current ? settling.current.finally(open) : open()), []);
  return { settle, whenFresh };
}
