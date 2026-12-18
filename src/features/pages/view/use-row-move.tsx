"use client";

// Moving table rows by the handle. The line, the label at the pointer and the highlights change with every mouse move,
// so they go straight to the DOM instead of rendering the table.
import { useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent as ReactPointerEvent, type ReactNode, type RefObject } from "react";
import { flushSync } from "react-dom";

import type { DatabaseStore } from "../database-store";
import { childrenLabel, childrenOf, rowsLabel, rowTitle, type PageRow } from "../page-model";
import { dropTarget, keyTarget, movedIds, planMove, type Drop, type Line, type MoveContext, type MoveTarget } from "../row-move";
import { scrollArea, useDrag } from "./use-drag";

type Input = {
  store: DatabaseStore;
  context: MoveContext;
  selected: ReadonlySet<string>;
  // Shows the children of the row
  expand: (id: string) => void;
};
export type RowMoveActions = {
  grab: (row: PageRow, e: ReactPointerEvent<HTMLElement>) => void;
  // Alt and arrows
  moveByKey: (row: PageRow, e: KeyboardEvent<HTMLElement>) => void;
  makePlain: (row: PageRow) => void;
  // The click after dropping a row does not open the menu
  justDropped: () => boolean;
};

// `actions` are the same for the whole life of the table. `overlay` stands in a positioned element around the table.
export function useRowMove(table: RefObject<HTMLElement | null>, input: Input): { actions: RowMoveActions; overlay: ReactNode } {
  const latest = useRef(input);
  useLayoutEffect(() => {
    latest.current = input;
  });
  const style = useRef<HTMLStyleElement>(null);
  const line = useRef<HTMLDivElement>(null);
  const label = useRef<HTMLDivElement>(null);
  const { start, justDropped } = useDrag();

  const [actions] = useState((): RowMoveActions => {
    const apply = (ids: string[], target: MoveTarget) => {
      const { store, context, expand } = latest.current;
      const move = planMove(ids, target, context);
      if (!move) return;
      if (target.parentId) expand(target.parentId);
      void store.moveRows(move);
    };

    function draw(ids: string[], drop: Drop | "stay" | null, x: number, y: number) {
      const frame = line.current?.parentElement?.getBoundingClientRect();
      if (!frame || !style.current || !line.current || !label.current) return;
      const { store, context } = latest.current;
      const scope = `[data-table="${store.id}"]`;
      const dragged = ids.flatMap((id) => [id, ...childrenOf(id, context.rows).map((child) => child.id)]);
      const target = drop !== "stay" ? drop : null;
      style.current.textContent = [
        `*{cursor:${drop ? "grabbing" : "not-allowed"}!important;user-select:none!important}`,
        `${scope} [data-row]>td:first-child{opacity:0}${scope} [data-open]{display:none!important}`,
        `${dragged.map((id) => `${scope} [data-row="${id}"]>td,${scope} [data-add-child="${id}"]>td`).join()}{opacity:.4}`,
        target && !target.line ? `${scope} [data-row="${target.target.ref}"]>td:not(:first-child){background:#e6f0e9!important}` : "",
      ].join("\n");
      line.current.hidden = !target?.line;
      if (target?.line) {
        const left = target.line.child ? 52 : 0;
        Object.assign(line.current.style, { left: `${left}px`, width: `${frame.width - left}px`, top: `${target.line.y - frame.top}px` });
      }
      label.current.hidden = false;
      Object.assign(label.current.style, { left: `${x - frame.left + 12}px`, top: `${y - frame.top + 8}px` });
    }
    function clear() {
      if (style.current) style.current.textContent = "";
      if (line.current) line.current.hidden = true;
      if (label.current) label.current.hidden = true;
    }

    return {
      justDropped,
      grab(row, e) {
        if (e.button !== 0) return;
        // Keeps the menu closed (it would open on press) and the editor around the database out of it
        e.preventDefault();
        e.currentTarget.focus({ preventScroll: true });
        const { store, context, selected } = latest.current;
        const ids = movedIds(row, selected, context.nodes);
        const childCount = ids.reduce((n, id) => n + childrenOf(id, context.rows).length, 0);
        if (label.current) {
          const [name, more] = label.current.children;
          name.textContent = rowTitle(row, store.fields);
          more.textContent = ids.length > 1 ? `+ ${rowsLabel(ids.length - 1)}` : childCount ? `+ ${childrenLabel(childCount)}` : "";
        }
        let drop: Drop | "stay" | null = null;
        start(e, {
          cursor: "grabbing",
          threshold: 5,
          vertical: table.current ? { area: scrollArea(table.current), edge: 48 } : undefined,
          onMove(x, y) {
            // A large table draws only a part of its rows, and scrolling changes which
            const lines = [...(table.current?.querySelectorAll<HTMLElement>("[data-row], [data-add-child]") ?? [])].map((tr): Line => {
              const { top, bottom } = tr.getBoundingClientRect();
              const { row: rowId, addChild } = tr.dataset;
              return { rowId: rowId ?? addChild!, kind: rowId ? "row" : "add", top, bottom };
            });
            drop = dropTarget(ids, lines, y, latest.current.context);
            draw(ids, drop, x, y);
          },
          onEnd(cancelled) {
            clear();
            if (!cancelled && drop && drop !== "stay") apply(ids, drop.target);
          },
        });
      },
      moveByKey(row, e) {
        if (!e.altKey || !e.key.startsWith("Arrow")) return;
        e.preventDefault();
        e.stopPropagation();
        const { context, selected } = latest.current;
        const ids = movedIds(row, selected, context.nodes);
        const target = keyTarget(e.key, row, ids, context);
        if (!target) return;
        flushSync(() => apply(ids, target));
        // A moved element loses focus
        table.current?.querySelector<HTMLElement>(`[data-row="${row.id}"] [data-handle]`)?.focus();
      },
      makePlain: (row) => row.parentId && apply([row.id], { parentId: null, ref: row.parentId, at: "after" }),
    };
  });

  const overlay = (
    <>
      <style ref={style} />
      <div
        ref={line}
        hidden
        aria-hidden="true"
        className="pointer-events-none absolute z-[7] -mt-[1.5px] h-[3px] rounded-[2px] bg-[#3f7350] before:absolute before:-top-[3px] before:-left-1 before:size-[9px] before:rounded-full before:border-2 before:border-[#3f7350] before:bg-white"
      />
      <div
        ref={label}
        hidden
        aria-hidden="true"
        className="pointer-events-none absolute z-[8] flex h-9 max-w-[320px] items-center gap-2 rounded-[8px] border border-black/[.07] bg-white/[.94] px-3 text-[14px] font-medium whitespace-nowrap text-[#18181b] shadow-[0_10px_20px_-6px_rgba(0,0,0,.18)]"
      >
        <b className="truncate font-medium" />
        <small className="flex-none text-[12px] font-normal text-[#6b6b73] empty:hidden" />
      </div>
    </>
  );
  return { actions, overlay };
}
