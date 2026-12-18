"use client";

import * as React from "react";
import { createPortal } from "react-dom";
import { ChevronDown, Copy, Download, Trash2, X } from "lucide-react";
import { toast } from "sonner";

import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import type { DatabaseStore } from "../database-store";
import { TOO_MANY_ROWS } from "../messages";
import { boardField, childrenOf, exportCsv, rowsLabel, type PageTree } from "../page-model";
import { downloadCsv } from "./download-csv";
import { OptionPill } from "./parts";

const BUTTON = "flex h-9 cursor-pointer items-center gap-2 rounded-[6px] px-3 outline-none hover:bg-white/[.12] focus-visible:ring-2 focus-visible:ring-white/70 aria-expanded:bg-white/[.12]";
const DIVIDER = "mx-1 h-5 w-px bg-white/20";

// One bar on screen: a selection in another database clears the previous one
let clearPrevious: (() => void) | null = null;

// The counter and all actions use the same list `selectedIds`. `base`: the database the bar is centered under; `panel`:
// the row panel is open
export function BulkBar({ store, ids, tree, base, panel, onClear }: { store: DatabaseStore; ids: ReadonlySet<string>; tree: PageTree; base: React.RefObject<HTMLElement | null>; panel: boolean; onClear: () => void }) {
  const { fields, rows, settings } = store;
  const [menu, setMenu] = React.useState(false);
  const covered = new Set(
    tree.nodes.flatMap(({ row, children, open }) => {
      if (!ids.has(row.id)) return open ? children.filter((child) => ids.has(child.id)) : [];
      // A parent takes its collapsed children too. When a filter hides some of them, the parent does not match and only
      // heads the matching ones: deleting it would also take the hidden ones.
      return children.length < childrenOf(row.id, rows).length ? children : [row, ...children];
    }),
  );
  const selectedIds = rows.filter((r) => covered.has(r)).map((r) => r.id);
  const hasSelection = selectedIds.length > 0;

  const clear = React.useEffectEvent(onClear);
  React.useEffect(() => {
    if (!hasSelection) return;
    const clearMine = () => clear();
    clearPrevious?.();
    clearPrevious = clearMine;
    // database-view handles Esc with focus inside the database; here focus is outside it. A text field, a menu and the
    // panel have their own Esc.
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !e.defaultPrevented && !(e.target instanceof Element && e.target.closest("input, textarea, select, [contenteditable=true], [role=dialog]"))) clear();
    };
    window.addEventListener("keydown", onKeyDown);
    // The toast stands above the bar
    document.documentElement.style.setProperty("--toast-bottom", "84px");
    return () => {
      if (clearPrevious === clearMine) clearPrevious = null;
      window.removeEventListener("keydown", onKeyDown);
      document.documentElement.style.removeProperty("--toast-bottom");
      setMenu(false);
    };
  }, [hasSelection]);

  // The middle of the visible part of the database: the row panel covers 560 px on the right unless the database is
  // inside it
  const [placement, setPlacement] = React.useState<{ center: number; narrow: boolean; inPanel: boolean } | null>(null);
  React.useLayoutEffect(() => {
    const el = base.current;
    if (!hasSelection || !el) return;
    const measure = () => {
      const { left, right } = el.getBoundingClientRect();
      const inPanel = el.closest("[data-panel]") !== null;
      const edge = Math.max(left, Math.min(right, panel && !inPanel ? window.innerWidth - 560 : window.innerWidth));
      setPlacement({ center: (left + edge) / 2, narrow: edge - left < 700, inPanel });
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    window.addEventListener("resize", measure);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, [hasSelection, panel, base]);
  if (!hasSelection || !placement) return null;

  // Up to 500 rows at once; the selection stays so that it can be reduced
  const withinLimit = (f: () => void) => () => {
    if (selectedIds.length > 500) toast.error(TOO_MANY_ROWS, { id: "pages-error" });
    else f();
  };
  const field = boardField(fields, settings);
  const options = field?.config.options ?? [];
  const labelClass = placement.narrow ? "sr-only" : undefined;

  return createPortal(
    <div
      role="toolbar"
      aria-label="Zaznaczone wiersze"
      className={cn(
        "fixed bottom-6 flex -translate-x-1/2 items-center gap-0.5 rounded-[10px] bg-[#18181b] p-1.5 text-[13.5px] leading-5 whitespace-nowrap text-white shadow-[0_12px_30px_rgba(0,0,0,.25)]",
        // The row panel has 46
        placement.inPanel ? "z-[47]" : "z-[44]",
      )}
      style={{ left: placement.center }}
    >
      <b aria-live="polite" className="px-3 font-medium">
        Zaznaczone: {selectedIds.length}
      </b>
      <span aria-hidden="true" className={DIVIDER} />
      {field && options.length > 0 && (
        <DropdownMenu open={menu} onOpenChange={setMenu}>
          <DropdownMenuTrigger asChild>
            <button type="button" className={BUTTON}>
              <span className={cn("truncate", placement.narrow ? "max-w-[120px]" : "max-w-[220px]")}>Zmień: {field.name}</span>
              <ChevronDown aria-hidden="true" className="size-3.5" />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent side="top" align="start" sideOffset={12} className="w-[248px] rounded-[10px] border-black/[.07] p-1.5">
            {options.map((o) => (
              <DropdownMenuItem
                key={o.id}
                className="min-h-9 cursor-pointer rounded-[6px] px-2 focus:bg-black/[.04]"
                onSelect={withinLimit(() => void store.setCells(selectedIds, field.id, o.id, `${field.name} „${o.label}” · ${rowsLabel(selectedIds.length)}`))}
              >
                <OptionPill option={o} />
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      )}
      <button
        type="button"
        title="Duplikuj"
        className={BUTTON}
        onClick={withinLimit(() => {
          void store.duplicate(selectedIds);
          onClear();
        })}
      >
        <Copy aria-hidden="true" className="size-3.5" />
        <span className={labelClass}>Duplikuj</span>
      </button>
      <button type="button" title="Eksportuj CSV" className={BUTTON} onClick={withinLimit(() => downloadCsv(exportCsv(store.title || "Baza danych", fields, rows, selectedIds)))}>
        <Download aria-hidden="true" className="size-3.5" />
        <span className={labelClass}>Eksportuj CSV</span>
      </button>
      <button
        type="button"
        title="Usuń"
        className={BUTTON}
        onClick={withinLimit(() => {
          void store.deleteRows(selectedIds);
          onClear();
        })}
      >
        <Trash2 aria-hidden="true" className="size-3.5" />
        <span className={labelClass}>Usuń</span>
      </button>
      <span aria-hidden="true" className={DIVIDER} />
      <button type="button" aria-label="Odznacz wszystkie" title="Odznacz (Esc)" className={BUTTON} onClick={onClear}>
        <X aria-hidden="true" className="size-[13px]" />
      </button>
    </div>,
    document.body,
  );
}
