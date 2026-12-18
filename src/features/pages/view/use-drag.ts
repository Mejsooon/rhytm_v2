// Pointer dragging in a database: column order and width, board cards. The browser `drag` events are out, because the
// database stands in an editor that uses them to drag whole blocks.
import { useLayoutEffect, useRef, type PointerEvent as ReactPointerEvent } from "react";

type Drag = {
  cursor: string;
  // A shorter move is a plain click
  threshold: number;
  // Near the edge this element keeps scrolling, also when the mouse stands still
  scroll?: HTMLElement | null;
  onMove: (x: number, y: number) => void;
  // Only after a move longer than the threshold; cancelled: Esc or leaving the screen
  onEnd: (cancelled: boolean) => void;
};

export function useDrag() {
  const cancelDrag = useRef<(() => void) | null>(null);
  const droppedAt = useRef(0);
  useLayoutEffect(() => () => cancelDrag.current?.(), []);

  // A click right after dropping ends the move instead of choosing
  const justDropped = () => Date.now() - droppedAt.current < 250;

  function start(e: ReactPointerEvent, { cursor, threshold, scroll, onMove, onEnd }: Drag) {
    if (e.button !== 0) return;
    const { clientX: x0, clientY: y0 } = e;
    let x = x0;
    let y = y0;
    let moved = false;
    let frameId = 0;
    const controller = new AbortController();
    const { signal } = controller;
    const finish = (cancelled: boolean) => {
      controller.abort();
      cancelAnimationFrame(frameId);
      cancelDrag.current = null;
      if (!moved) return;
      document.body.style.cursor = "";
      droppedAt.current = Date.now();
      onEnd(cancelled);
    };
    const autoScroll = () => {
      if (!scroll) return;
      const rect = scroll.getBoundingClientRect();
      const previousLeft = scroll.scrollLeft;
      if (x > rect.right - 40) scroll.scrollLeft += 12;
      if (x < rect.left + 40) scroll.scrollLeft -= 12;
      if (scroll.scrollLeft !== previousLeft) onMove(x, y);
      frameId = requestAnimationFrame(autoScroll);
    };
    window.addEventListener(
      "pointermove",
      (m) => {
        x = m.clientX;
        y = m.clientY;
        if (!moved) {
          if (Math.hypot(x - x0, y - y0) < threshold) return;
          moved = true;
          document.body.style.cursor = cursor;
          autoScroll();
        }
        onMove(x, y);
      },
      { signal },
    );
    window.addEventListener("pointerup", () => finish(false), { signal });
    window.addEventListener("pointercancel", () => finish(true), { signal });
    // Esc stops only the move: it neither closes the panel nor clears the selection
    window.addEventListener(
      "keydown",
      (k) => {
        if (k.key !== "Escape") return;
        k.preventDefault();
        k.stopPropagation();
        finish(true);
        // Releasing the mouse button will still give a click
        droppedAt.current = Infinity;
        window.addEventListener("pointerup", () => (droppedAt.current = Date.now()), { once: true });
      },
      { signal, capture: true },
    );
    cancelDrag.current = () => finish(true);
  }
  return { start, justDropped };
}
