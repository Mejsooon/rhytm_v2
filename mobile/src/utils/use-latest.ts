import { useCallback, useEffect, useRef } from "react";

// For what happens after a wait: a late answer must not close a form opened since
export function useLatest<Value>(value: Value) {
  const latest = useRef(value);
  useEffect(() => {
    latest.current = value;
  }, [value]);
  return useCallback(() => latest.current, []);
}
