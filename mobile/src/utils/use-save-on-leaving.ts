import { useEffect, useRef } from "react";

// A tap on a round button or the back gesture closes a screen without taking the focus from its field
export function useSaveOnLeaving(save: () => void) {
  const latest = useRef(save);
  useEffect(() => {
    latest.current = save;
  });
  useEffect(() => () => latest.current(), []);
}
