"use client";

// Several selected blocks at once. A list of ids instead of a ProseMirror selection, because it can have gaps (Shift,
// Ctrl) and cover a database without entering it. While blocks are selected, focus stands on the editor container, so
// keys and the clipboard go there instead of to the text.
import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState, type ClipboardEvent, type KeyboardEvent, type RefObject } from "react";
import { toast } from "sonner";

import { eachBlock, type DocBlock } from "../doc-model";
import { overlaps, swallowClick, useMarquee } from "../view/use-marquee";
import { scrollArea, useDrag } from "../view/use-drag";
import type { Editor } from "./blocks";
import { blocksLabel } from "../blocks-label";
import { duplicate, moveBlocks, remove, rootBlocks } from "./commands";
import type { EditorHost } from "./host";
import { isTextBlock } from "./menu";

const NONE: readonly string[] = [];
type Place = { id: string; side: "before" | "after" };

export function useBlockSelection(container: RefObject<HTMLDivElement | null>, line: RefObject<HTMLDivElement | null>, editor: Editor, host: EditorHost) {
  const [selected, setSelected] = useState(NONE);
  // The selection from before the drag: Shift adds to it and Esc restores it
  const previous = useRef(NONE);
  const cutToast = useRef<string | number | undefined>(undefined);
  const { start, justDropped } = useDrag();
  useLayoutEffect(() => () => setSelected(NONE), []);

  // Visible blocks of this editor without the ones of an editor nested in a row
  const contents = () => [...(container.current?.querySelectorAll<HTMLElement>(".bn-block-content") ?? [])].filter((el) => el.closest(".dx") === container.current && el.offsetParent !== null);
  const idOf = (el: Element) => el.closest("[data-id]")!.getAttribute("data-id")!;

  function select(elements: HTMLElement[], add: boolean) {
    const ids = new Set(add ? previous.current : NONE);
    for (const el of elements) {
      const id = idOf(el);
      ids.add(id);
      // A collapsed list takes what is hidden in it
      const toggle = el.closest("[data-id]")!.querySelector(".bn-toggle-button");
      const block = toggle?.getAttribute("aria-expanded") === "false" && idOf(toggle) === id && editor.getBlock(id);
      if (block) for (const b of eachBlock(block.children as DocBlock[])) ids.add(b.id);
    }
    if (ids.size !== selected.length || selected.some((id) => !ids.has(id))) setSelected([...ids]);
    if (ids.size && document.activeElement !== container.current) container.current?.focus({ preventScroll: true });
  }
  const restore = () => setSelected(previous.current);

  // What an action takes: the selected blocks with everything nested in them
  const roots = selected.length ? rootBlocks(editor, selected) : [];
  const all = [...eachBlock(roots as DocBlock[])].map((b) => b.id);
  const includes = (id: string) => selected.length > 1 && all.includes(id);

  useMarquee(container, {
    canStart: (target) => (target.closest("button, [role=button], article, .dx-g") || (container.current?.contains(target) && target.closest("tbody td")) ? null : "empty"),
    onSelect(rect, { add }) {
      const hits = contents().filter((el) => overlaps(rect, el.getBoundingClientRect()));
      // A table alone under the rectangle selects its rows
      select(hits.length === 1 && hits[0].querySelector("[data-table]") ? [] : hits, add);
    },
    onCancel: restore,
    onEnd: () => {},
    onClickEmpty: () => {},
  });

  // Dragging from the text to another block: from there on whole blocks are selected instead of the text
  const selectFromText = useEffectEvent((from: HTMLElement, y: number, add: boolean) => {
    const first = from.getBoundingClientRect();
    const top = Math.min(first.top, y);
    const bottom = Math.max(first.bottom, y);
    window.getSelection()?.removeAllRanges();
    select(contents().filter((el) => {
      const r = el.getBoundingClientRect();
      return el === from || (r.top < bottom - 1 && r.bottom > top + 1);
    }), add);
  });
  const cancelFromText = useEffectEvent(restore);
  const press = useEffectEvent((e: PointerEvent) => {
    const target = e.target;
    if (!(target instanceof Element) || e.button !== 0 || target.closest(".dx-p")) return;
    previous.current = selected;
    const handle = target.closest<HTMLElement>(".dx-g");
    if (handle && container.current?.contains(handle) && includes(handle.dataset.block!)) return;
    const add = e.shiftKey || e.ctrlKey || e.metaKey;
    if (!add && selected.length) setSelected(NONE);

    if (!(target instanceof HTMLElement) || !target.isContentEditable || target.closest(".dx") !== container.current || !container.current) return;
    const distance = (el: HTMLElement) => {
      const r = el.getBoundingClientRect();
      return Math.max(r.top - e.clientY, e.clientY - r.bottom, 0);
    };
    const all = contents();
    if (!all.length) return;
    const from = target.closest<HTMLElement>(".bn-block-content") ?? all.reduce((best, el) => (distance(el) < distance(best) ? el : best));
    const vertical = { area: scrollArea(container.current), edge: -Infinity };
    let started = false;
    start(e, {
      cursor: "",
      threshold: 4,
      vertical,
      onMove(_, y) {
        if (!started) {
          const r = from.getBoundingClientRect();
          if (y >= r.top && y <= r.bottom) return;
          started = true;
          vertical.edge = 32;
          // ProseMirror extends the text selection with every mouse move until it sees one without a pressed button
          document.dispatchEvent(new MouseEvent("mousemove", { buttons: 0 }));
          // The editor must not keep the text selected on the way here: its toolbar would stay and the clipboard would take it
          container.current?.focus({ preventScroll: true });
          window.getSelection()?.removeAllRanges();
          editor.setTextCursorPosition(idOf(from), "start");
        }
        selectFromText(from, y, add);
      },
      onEnd(cancelled) {
        if (!started) return;
        if (cancelled) cancelFromText();
        swallowClick();
      },
    });
  });
  useEffect(() => {
    const onPointerDown = (e: PointerEvent) => press(e);
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, []);

  function write(e: ClipboardEvent): boolean {
    // The browser may send the event to the last place in the text, although focus is on the container
    if (!roots.length || document.activeElement !== e.currentTarget) return false;
    e.preventDefault();
    e.stopPropagation();
    e.clipboardData.setData("blocknote/html", editor.blocksToFullHTML(roots));
    e.clipboardData.setData("text/html", editor.blocksToHTMLLossy(roots));
    e.clipboardData.setData("text/plain", editor.blocksToMarkdownLossy(roots));
    return true;
  }
  const removeSelected = () => {
    const toastId = remove(editor, selected);
    setSelected(NONE);
    container.current?.focus({ preventScroll: true });
    return toastId;
  };
  const duplicateSelected = () => setSelected(duplicate(editor, host, selected));

  const keys = (e: KeyboardEvent) => {
    if (e.target !== e.currentTarget || e.nativeEvent.isComposing) return;
    const key = e.key.toLowerCase();
    const mod = e.ctrlKey || e.metaKey;
    const run = (action: () => void) => {
      e.preventDefault();
      e.stopPropagation();
      action();
    };
    // Focus stays here after deleting and moving
    if (mod && key === "z") return run(() => void (e.shiftKey ? editor.redo() : editor.undo()));
    if (mod && key === "y") return run(() => void editor.redo());
    if (!roots.length) return;
    if (key === "escape") run(() => setSelected(NONE));
    else if (key === "delete" || key === "backspace") run(removeSelected);
    else if (mod && key === "d") run(duplicateSelected);
    else if (mod && key === "a") run(() => setSelected([...eachBlock(editor.document as DocBlock[])].map((b) => b.id)));
    else if (key === "enter") {
      // Not a block hidden in a collapsed list
      const last = contents().map((el) => editor.getBlock(idOf(el))).findLast((b) => b && all.includes(b.id) && isTextBlock(b.type));
      if (last)
        run(() => {
          setSelected(NONE);
          editor.setTextCursorPosition(last.id, "end");
          editor.focus();
        });
    }
  };

  // Where the moved blocks land: next to the closest block that stays
  function placeAt(y: number, moved: ReadonlySet<string>): (Place & { el: HTMLElement }) | null {
    const rest = contents().filter((el) => !moved.has(idOf(el)));
    const distance = (el: HTMLElement) => {
      const r = el.getBoundingClientRect();
      return Math.max(r.top - y, y - r.bottom, 0);
    };
    if (!rest.length) return null;
    const el = rest.reduce((best, x) => (distance(x) < distance(best) ? x : best));
    const r = el.getBoundingClientRect();
    if (y < r.top + r.height / 2) return { id: idOf(el), side: "before", el };
    // Below a block with visible children comes its first child
    const next = rest[rest.indexOf(el) + 1];
    const isChild = next && editor.getParentBlock(idOf(next))?.id === idOf(el);
    return isChild ? { id: idOf(next), side: "before", el: next } : { id: idOf(el), side: "after", el };
  }
  function grab(e: Pick<PointerEvent, "button" | "clientX" | "clientY">) {
    const box = container.current;
    if (!box) return;
    const moved = new Set(all);
    let place: Place | null = null;
    start(e, {
      cursor: "grabbing",
      threshold: 5,
      vertical: { area: scrollArea(box), edge: 48 },
      onMove(_, y) {
        const at = placeAt(y, moved);
        place = at;
        if (!line.current) return;
        line.current.hidden = !at;
        if (!at) return;
        const frame = box.getBoundingClientRect();
        const r = at.el.getBoundingClientRect();
        Object.assign(line.current.style, { left: `${r.left - frame.left}px`, width: `${r.width}px`, top: `${(at.side === "before" ? r.top : r.bottom) - frame.top}px` });
      },
      onEnd(cancelled) {
        if (line.current) line.current.hidden = true;
        if (!cancelled && place) moveBlocks(editor, [...moved], place.id, place.side);
        box.focus({ preventScroll: true });
      },
    });
  }

  // The text of a block gets focus: typing must not happen next to selected blocks
  const focusText = (target: EventTarget) => selected.length > 0 && target instanceof HTMLElement && target.isContentEditable && setSelected(NONE);

  return {
    selected,
    roots: roots.map((b) => b.id),
    all,
    includes,
    select: setSelected,
    removeSelected,
    duplicateSelected,
    grab,
    justDropped,
    props: {
      tabIndex: -1,
      onKeyDown: keys,
      onCopyCapture: (e: ClipboardEvent) => void (write(e) && toast(`Skopiowano ${blocksLabel(all.length)}`)),
      onCutCapture: (e: ClipboardEvent) => {
        if (write(e)) cutToast.current = removeSelected();
      },
      // Undoing a cut after the paste would insert everything a second time
      onPaste: () => {
        if (cutToast.current !== undefined) toast.dismiss(cutToast.current);
        cutToast.current = undefined;
      },
      onFocus: (e: { target: EventTarget }) => void focusText(e.target),
    },
  };
}
