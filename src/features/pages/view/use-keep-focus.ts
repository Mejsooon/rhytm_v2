"use client";

// Focus does not get lost in a database. When the focused element disappears, focus moves to what stands in its place:
// the next neighbor, or the previous one. Inside the neighbor a control with [data-focus] comes first. A popover has no
// neighbors, so the element it was opened from counts, and the row panel ([data-panel]) stands for its row
// ([data-row]). When nothing is left, the database itself takes focus. Every database on screen watches only its own
// focus.
import { useEffect, type RefObject } from "react";

type Place = { parent: Node; before: Node | null };
const CONTROL = "a[href], button:not(:disabled), input:not(:disabled), textarea:not(:disabled), [tabindex='0']";
// An area that takes focus itself: the table panel, a popover
const FOCUS_AREA = "[tabindex='-1']:not(a, button, input, textarea, [aria-hidden=true])";

const preferred = (e: Element) => (e.matches(FOCUS_AREA) ? e : e.querySelector("[data-focus]"));
const controls = (e: Element) => [...(e.matches(CONTROL) ? [e] : []), ...e.querySelectorAll(CONTROL)];
const firstMatch = (elements: Element[], f: (e: Element) => Element | null | undefined) => {
  for (const e of elements) {
    const found = f(e);
    if (found) return found as HTMLElement;
  }
  return null;
};

export function useKeepFocus(root: RefObject<HTMLElement | null>) {
  useEffect(() => {
    // The last focused elements, the newest at the end
    let history: HTMLElement[] = [];
    // Where the things that disappeared stood
    const places = new WeakMap<Node, Place>();
    let removed: Node[] = [];
    let pressing = false;
    let timer: ReturnType<typeof setTimeout> | undefined;

    // A menu opened with the mouse takes focus before its button gets it, so this remembers what was pressed in the
    // database
    let pressed: HTMLElement | null = null;
    const inPopover = (el: Element) => el.closest("[role=dialog], [role=alertdialog], [role=menu], [role=listbox]") !== null;

    const onFocusIn = (e: FocusEvent) => {
      const el = e.target as HTMLElement;
      // A popover belongs to the database it was opened from
      if (!history.length && pressed && inPopover(el)) history = [pressed];
      const isOurs = root.current?.contains(el) || (history.length > 0 && inPopover(el));
      history = isOurs ? [...history.filter((x) => x !== el).slice(-9), el] : [];
    };
    // A click on an empty place takes focus away on purpose
    const onFocusOut = (e: FocusEvent) => {
      if (pressing && !e.relatedTarget) history = [];
    };
    const onPointerDown = (e: PointerEvent) => {
      const el = e.target as Element;
      if (root.current?.contains(el)) pressed = el.closest<HTMLElement>(CONTROL);
      else if (!inPopover(el)) pressed = null;
      pressing = true;
      setTimeout(onPointerUp);
    };
    const onPointerUp = () => {
      pressing = false;
    };

    function neighbor(el: Node): HTMLElement | null {
      let place = places.get(el.getRootNode());
      while (place) {
        const { parent } = place;
        if (!parent.isConnected) {
          place = places.get(parent.getRootNode());
          continue;
        }
        if (parent === root.current || parent === document.body) return null;
        let { before } = place;
        while (before && before.parentNode !== parent) before = places.get(before)?.before ?? null;
        const nodes = [...parent.childNodes];
        const index = before ? nodes.indexOf(before as ChildNode) + 1 : 0;
        const elements = (nodeList: Node[]) => nodeList.filter((x) => x instanceof Element);
        const followingSiblings = elements(nodes.slice(index));
        const precedingSiblings = elements(nodes.slice(0, index)).reverse();
        const target = firstMatch(followingSiblings, preferred) ?? firstMatch(precedingSiblings, preferred) ?? firstMatch(followingSiblings, (e) => controls(e)[0]) ?? firstMatch(precedingSiblings, (e) => controls(e).at(-1));
        if (target) return target;
        if ((parent as Element).matches(FOCUS_AREA)) return parent as HTMLElement;
        place = parent.parentNode ? { parent: parent.parentNode, before: parent.previousSibling } : undefined;
      }
      return null;
    }

    function restoreFocus() {
      for (const el of [...history].reverse()) {
        if (document.activeElement !== document.body) return;
        const id = el.closest<HTMLElement>("[data-panel]")?.dataset.panel;
        const row = id && (root.current?.querySelector(`[data-row="${id}"]`) ?? removed.find((x) => x instanceof HTMLElement && x.dataset.row === id));
        const target = el.isConnected ? el : !row ? neighbor(el) : row.isConnected ? (preferred(row as Element) as HTMLElement | null) : neighbor(row);
        target?.focus({ preventScroll: true });
      }
      if (document.activeElement === document.body) root.current?.focus({ preventScroll: true });
    }

    const observer = new MutationObserver((changes) => {
      const gone: Node[] = [];
      for (const change of changes) {
        for (const n of change.removedNodes) {
          places.set(n, { parent: change.target, before: change.previousSibling });
          gone.push(n);
        }
      }
      const last = history.at(-1);
      // A moved element loses focus too, although it is still on screen
      if (!last || document.activeElement !== document.body || !gone.some((n) => n.contains(last))) return;
      if (pressing) {
        history = [];
        return;
      }
      removed = gone;
      // After Radix, which returns focus to the button itself when a popover closes
      clearTimeout(timer);
      timer = setTimeout(restoreFocus);
    });

    observer.observe(document.body, { childList: true, subtree: true });
    document.addEventListener("focusin", onFocusIn);
    document.addEventListener("focusout", onFocusOut);
    document.addEventListener("pointerdown", onPointerDown, true);
    document.addEventListener("pointerup", onPointerUp, true);
    return () => {
      observer.disconnect();
      clearTimeout(timer);
      document.removeEventListener("focusin", onFocusIn);
      document.removeEventListener("focusout", onFocusOut);
      document.removeEventListener("pointerdown", onPointerDown, true);
      document.removeEventListener("pointerup", onPointerUp, true);
    };
  }, [root]);
}
