// Pointer dragging in a database: rows, column order and width, board cards, the selection rectangle. The browser `drag` events are out, because the
// database stands in an editor that uses them to drag whole blocks.
import { useLayoutEffect, useRef } from "react";

type Drag = {
  cursor: string;
  // A shorter move is a plain click
  threshold: number;
  // Near the edge this element keeps scrolling, also when the mouse stands still
  scroll?: HTMLElement | null;
  // The same up and down: `area` scrolls when the mouse is closer than `edge` px to its top or bottom
  vertical?: { area: Element; edge: number };
  onMove: (x: number, y: number) => void;
  // Only after a move longer than the threshold; cancelled: Esc or leaving the screen
  onEnd: (cancelled: boolean) => void;
};

// What scrolls the element up and down: the row panel or the whole window
export function scrollArea(el: Element): Element {
  for (let p = el.parentElement; p; p = p.parentElement) if (p !== document.body && /auto|scroll/.test(getComputedStyle(p).overflowY)) return p;
  return document.documentElement;
}
export function visibleArea(area: Element): { top: number; bottom: number; left: number; right: number } {
  const { top, left } = area === document.documentElement ? { top: 0, left: 0 } : area.getBoundingClientRect();
  return { top, left, bottom: top + area.clientHeight, right: left + area.clientWidth };
}

export function useDrag() {
  const cancelDrag = useRef<(() => void) | null>(null);
  const droppedAt = useRef(0);
  useLayoutEffect(() => () => cancelDrag.current?.(), []);

  // A click right after dropping ends the move instead of choosing
  const justDropped = () => Date.now() - droppedAt.current < 250;

  function start(e: Pick<PointerEvent, "button" | "clientX" | "clientY">, { cursor, threshold, scroll, vertical, onMove, onEnd }: Drag) {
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
      if (!scroll && !vertical) return;
      let scrolled = false;
      if (scroll) {
        const rect = scroll.getBoundingClientRect();
        const previousLeft = scroll.scrollLeft;
        if (x > rect.right - 40) scroll.scrollLeft += 12;
        if (x < rect.left + 40) scroll.scrollLeft -= 12;
        scrolled = scroll.scrollLeft !== previousLeft;
      }
      if (vertical) {
        const { area, edge } = vertical;
        const { top, bottom } = visibleArea(area);
        const previousTop = area.scrollTop;
        if (y > bottom - edge) area.scrollTop += 12;
        if (y < top + edge) area.scrollTop -= 12;
        scrolled ||= area.scrollTop !== previousTop;
      }
      if (scrolled) onMove(x, y);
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
