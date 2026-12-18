"use client";

// The selection rectangle: dragging from an empty place (or from a place given by `canStart`) over the content of the
// page or the row panel.
import { useEffect, useEffectEvent, type RefObject } from "react";

import { scrollArea, useDrag, visibleArea } from "./use-drag";

export type Rect = { top: number; bottom: number; left: number; right: number };
export const overlaps = (a: Rect, b: Rect): boolean => a.top < b.bottom && a.bottom > b.top && a.left < b.right && a.right > b.left;

const OWN_DRAG = "a, input, textarea, select, label, header, [role=dialog], [role=menu], [role=listbox], [role=toolbar], [role=separator], [data-scrollbar]";

// Call when the button is released after a drag
export function swallowClick() {
  const stop = (e: MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
  };
  window.addEventListener("click", stop, { capture: true, once: true });
  setTimeout(() => window.removeEventListener("click", stop, true));
}

type Marquee = {
  // `content`: the page content or the row panel the press happened in. "empty" = an empty place, "item" = a place that
  // starts a rectangle but is also clickable, null = not for us.
  canStart: (target: Element, content: Element) => "empty" | "item" | null;
  // `rect` in the window; `add`: Shift, Ctrl or Cmd was held
  onSelect: (rect: Rect, start: { from: "empty" | "item"; add: boolean }) => void;
  onCancel: () => void;
  onEnd: () => void;
  // A press on an empty place without dragging
  onClickEmpty: () => void;
};

// `root`: the element the rectangle is measured from; it scrolls together with the content
export function useMarquee(root: RefObject<HTMLElement | null>, { canStart, onSelect, onCancel, onEnd, onClickEmpty }: Marquee) {
  const { start } = useDrag();
  // A drag outlives many renders, so it calls the current functions
  const select = useEffectEvent(onSelect);
  const cancel = useEffectEvent(onCancel);
  const end = useEffectEvent(onEnd);
  const clickEmpty = useEffectEvent(onClickEmpty);

  const press = useEffectEvent((e: PointerEvent) => {
    const el = root.current;
    const target = e.target;
    if (e.button !== 0 || !el || !(target instanceof Element)) return;
    const content = el.closest("[data-panel]") ?? el.closest("main");
    if (!content?.contains(target)) return;
    const own = target.closest(OWN_DRAG);
    const from = (own && own !== content) || (target as HTMLElement).isContentEditable ? null : canStart(target, content);
    if (!from) return;
    const area = scrollArea(el);
    const visible = visibleArea(area);
    // The scrollbar
    if (e.clientX >= visible.right) return;

    const add = e.shiftKey || e.ctrlKey || e.metaKey;
    const origin = el.getBoundingClientRect();
    const x0 = e.clientX - origin.left;
    const y0 = e.clientY - origin.top;
    let box: HTMLElement | null = null;
    start(e, {
      cursor: "default",
      threshold: 6,
      vertical: { area, edge: 32 },
      onMove(x, y) {
        if (!box) {
          box = document.createElement("div");
          box.dataset.marquee = "";
          box.className = "pointer-events-none fixed z-[48] rounded-[2px] border border-[rgba(63,115,80,.45)] bg-[rgba(63,115,80,.1)]";
          // Every database on the page follows the same drag, and one rectangle is enough
          box.hidden = document.querySelector("[data-marquee]") !== null;
          document.body.append(box);
          document.body.style.userSelect = "none";
          window.getSelection()?.removeAllRanges();
        }
        const now = el.getBoundingClientRect();
        const left = now.left + x0;
        const top = now.top + y0;
        const rect = { left: Math.min(left, x), right: Math.max(left, x), top: Math.min(top, y), bottom: Math.max(top, y) };
        const edges = visibleArea(area);
        const shown = { left: Math.max(rect.left, edges.left), right: Math.min(rect.right, edges.right), top: Math.max(rect.top, edges.top), bottom: Math.min(rect.bottom, edges.bottom) };
        Object.assign(box.style, { left: `${shown.left}px`, top: `${shown.top}px`, width: `${Math.max(0, shown.right - shown.left)}px`, height: `${Math.max(0, shown.bottom - shown.top)}px` });
        select(rect, { from, add });
      },
      onEnd(cancelled) {
        box?.remove();
        document.body.style.userSelect = "";
        if (cancelled) cancel();
        end();
        // Releasing the button gives a click, which would open a cell
        if (cancelled) window.addEventListener("pointerup", swallowClick, { once: true });
        else swallowClick();
      },
    });
    if (from === "empty" && !add) window.addEventListener("pointerup", () => !box && clickEmpty(), { once: true });
  });

  useEffect(() => {
    const onPointerDown = (e: PointerEvent) => press(e);
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, []);
}
