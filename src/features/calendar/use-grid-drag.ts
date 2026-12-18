"use client";

// The minutes are computed in drag.ts. During a gesture the original block stays in the tree (the pointer capture
// survives a column change), and a separate preview is drawn under the pointer.
import {
  useEffect,
  useRef,
  useState,
  type PointerEvent,
  type RefObject,
} from "react";

import type { IsoDate } from "@/components/controls/calendar-math";
import {
  dragResult,
  STEP,
  type DragKind,
  type DragPoint,
  type DragResult,
} from "./drag";
import type { Occurrence } from "./occurrences";

// A shorter move is a plain click, not a drag
const DRAG_THRESHOLD_PX = 4;

// Everything with a key, start and duration can be dragged: a block and a trip plan point
type Draggable = Pick<Occurrence, "key" | "startMin" | "durationMin">;

export type DragPreview = DragResult & { kind: DragKind; key: string | null };

export function useGridDrag<T extends Draggable>({
  scroller,
  hourHeight,
  onRange,
  onBlock,
}: {
  // The scrolled container of the grid: releasing outside its rectangle cancels the gesture
  scroller: RefObject<HTMLElement | null>;
  hourHeight: number;
  onRange?: (range: DragResult) => void;
  onBlock?: (item: T, result: DragResult) => void;
}) {
  const [preview, setPreview] = useState<DragPreview | null>(null);
  // The latest callbacks (window listeners live longer than one render)
  const callbacks = useRef({ onRange, onBlock });
  useEffect(() => {
    callbacks.current = { onRange, onBlock };
  });
  // After a real drag the browser still sends a click; this flag suppresses it
  const didMove = useRef(false);
  const cleanup = useRef<(() => void) | null>(null);
  useEffect(() => () => cleanup.current?.(), []);

  // For onClickCapture of a column: swallows the click right after a drag
  function suppressClick(e: React.MouseEvent) {
    if (!didMove.current) return;
    didMove.current = false;
    e.preventDefault();
    e.stopPropagation();
  }

  function startDrag(
    e: PointerEvent<HTMLElement>,
    kind: DragKind,
    target: { occurrence?: T } = {},
  ) {
    // Only the main button; a second gesture during the first one is ignored. Touch keeps scrolling the grid; dragging
    // is for a mouse and a pen.
    if (e.pointerType === "touch") return;
    if (e.button !== 0 || cleanup.current) return;
    const panel = scroller.current;
    if (!panel) return;
    const element = e.currentTarget;
    const { occurrence } = target;
    const original = occurrence && {
      startMin: occurrence.startMin,
      durationMin: occurrence.durationMin,
    };

    const pointAt = (x: number, y: number): DragPoint & { outside: boolean } => {
      const columns = [
        ...panel.querySelectorAll<HTMLElement>("[data-column]"),
      ];
      const bounds = panel.getBoundingClientRect();
      // The last column whose left edge is to the left of the pointer
      let column = columns[0];
      for (const c of columns) {
        if (x >= c.getBoundingClientRect().left) column = c;
      }
      const top = column.getBoundingClientRect().top;
      const min = Math.min(
        Math.max(((y - top) / hourHeight) * 60, 0),
        1440,
      );
      return {
        date: column.dataset.column as IsoDate,
        min,
        // Before the first column there is the hour gutter, which is outside the grid too
        outside:
          x < columns[0].getBoundingClientRect().left ||
          x < bounds.left ||
          x > bounds.right ||
          y < bounds.top ||
          y > bounds.bottom,
      };
    };

    const start = pointAt(e.clientX, e.clientY);
    const x0 = e.clientX;
    const y0 = e.clientY;
    const pointerId = e.pointerId;
    let moved = false;
    let cancelled = false;
    // Neither the block nor the empty place under it gets the event (for example creating under a block)
    e.stopPropagation();
    element.setPointerCapture?.(pointerId);

    const finish = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onCancel);
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("blur", onCancel);
      try {
        element.releasePointerCapture?.(pointerId);
      } catch {
        // The capture may have gone together with the element
      }
      cleanup.current = null;
      setPreview(null);
      // The click after a gesture comes at once; if it does not, the flag must not stay forever
      if (moved) setTimeout(() => (didMove.current = false), 0);
    };

    function onMove(ev: globalThis.PointerEvent) {
      if (cancelled) return;
      // The button was released outside the window (a lost pointerup): end the gesture without saving
      if (ev.buttons === 0) {
        onCancel();
        return;
      }
      if (!moved) {
        if (Math.hypot(ev.clientX - x0, ev.clientY - y0) < DRAG_THRESHOLD_PX) return;
        moved = true;
        didMove.current = true;
      }
      const result = dragResult(
        kind,
        start,
        pointAt(ev.clientX, ev.clientY),
        original,
      );
      setPreview(result && { ...result, kind, key: occurrence?.key ?? null });
    }

    function onUp(ev: globalThis.PointerEvent) {
      const current = pointAt(ev.clientX, ev.clientY);
      let result =
        moved && !cancelled && !current.outside
          ? dragResult(kind, start, current, original)
          : null;
      // A move without a day change and below a full vertical step does not change the block (old starts off the grid
      // stay)
      if (
        kind !== "create" &&
        current.date === start.date &&
        Math.round((current.min - start.min) / STEP) === 0
      ) {
        result = null;
      }
      finish();
      if (!result) return;
      if (kind === "create") callbacks.current.onRange?.(result);
      else if (occurrence) callbacks.current.onBlock?.(occurrence, result);
    }

    function onCancel() {
      cancelled = true;
      finish();
    }

    function onKeyDown(ev: KeyboardEvent) {
      if (ev.key !== "Escape") return;
      // The preview disappears at once, and the listeners stay until the button is released (to suppress the click)
      cancelled = true;
      setPreview(null);
    }

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onCancel);
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("blur", onCancel);
    cleanup.current = finish;
  }

  return { preview, startDrag, suppressClick };
}
