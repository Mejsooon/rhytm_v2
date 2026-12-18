"use client";

import { memo, useLayoutEffect, useRef, useState, type RefObject } from "react";
import { flushSync } from "react-dom";
import { Check, ChevronRight, FileText, GripVertical, PanelRight } from "lucide-react";

import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Popover, PopoverAnchor, PopoverContent } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import type { DatabaseStore } from "../database-store";
import { hasContent } from "../doc-model";
import { IconPicker } from "../icon-picker";
import { childrenLabel, endSeason, rowTitle, type PageField, type PageRow } from "../page-model";
import { CellInput, GridCell, CHECKBOX } from "./grid-cell";
import { MENU, MENU_PANEL, MENU_DELETE, RowIcon } from "./parts";
import type { RowMoveActions } from "./use-row-move";

export const MARGIN = 48;
// The checkbox shows on hover, from the keyboard and when something is selected
export const ROW_CHECKBOX = cn(
  CHECKBOX,
  "absolute top-1/2 left-[26px] z-[1] -mt-2 opacity-0 group-hover/row:opacity-100 group-data-[selecting=true]/table:opacity-100 after:absolute after:-inset-y-3.5 after:-right-1.5 after:-left-1 focus-visible:opacity-100",
);
export const SMALL_BUTTON = "grid h-7 w-6 flex-none cursor-pointer place-items-center rounded-[6px] border-0 bg-transparent p-0 outline-none hover:bg-black/[.06] focus-visible:shadow-focus aria-expanded:bg-black/[.06]";

type Props = {
  store: DatabaseStore;
  row: PageRow;
  // All live children
  kids: PageRow[];
  fields: PageField[];
  maxima: string;
  open: boolean;
  selected: boolean;
  // Open in the panel
  current: boolean;
  // The table has children: rows without them keep an empty place for the arrow
  gap: boolean;
  // The same for the whole life of the table
  actions: { open: (id: string) => void; select: (row: PageRow) => void; expand: (id: string, on: boolean) => void; addSub: (id: string) => void } & RowMoveActions;
};

function Row({ store, row, kids, fields, open, selected, current, gap, actions }: Props) {
  const title = rowTitle(row, store.fields);
  const isTopLevel = row.parentId === null;
  // What to do after the menu closes when focus should move on instead of returning to the handle
  const afterMenu = useRef<(() => void) | null>(null);
  const [menu, setMenu] = useState(false);
  useLayoutEffect(() => () => setMenu(false), []);
  return (
    <tr data-row={row.id} className="group/row">
      <td className="relative p-0">
        <DropdownMenu open={menu} onOpenChange={setMenu}>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              aria-label={`Menu wiersza: ${title}`}
              title="Przeciągnij, żeby przenieść. Kliknij, żeby otworzyć menu"
              aria-keyshortcuts="Alt+ArrowUp Alt+ArrowDown Alt+ArrowLeft Alt+ArrowRight"
              data-handle=""
              onPointerDown={(e) => actions.grab(row, e)}
              onKeyDown={(e) => actions.moveByKey(row, e)}
              onClick={() => !actions.justDropped() && setMenu(true)}
              className="absolute top-1/2 left-0.5 grid h-6 w-5 -translate-y-1/2 cursor-grab place-items-center rounded-[5px] border-0 bg-transparent p-0 text-[#8a8a86] opacity-0 outline-none group-hover/row:opacity-100 hover:bg-black/[.06] hover:text-[#3f3f46] focus-visible:opacity-100 focus-visible:shadow-focus aria-expanded:bg-black/[.06] aria-expanded:text-[#3f3f46] aria-expanded:opacity-100"
            >
              <GripVertical aria-hidden="true" className="size-3.5" />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent
            align="start"
            sideOffset={2}
            className={cn(MENU_PANEL, "w-[220px] data-[state=closed]:animate-none!")}
            onCloseAutoFocus={(e) => {
              if (!afterMenu.current) return;
              e.preventDefault();
              afterMenu.current();
              afterMenu.current = null;
            }}
          >
            <DropdownMenuItem className={MENU} onSelect={() => (afterMenu.current = () => actions.open(row.id))}>
              Otwórz
            </DropdownMenuItem>
            {isTopLevel ? (
              <DropdownMenuItem className={MENU} onSelect={() => (afterMenu.current = () => actions.addSub(row.id))}>
                Dodaj podwiersz
              </DropdownMenuItem>
            ) : (
              <DropdownMenuItem className={MENU} onSelect={() => actions.makePlain(row)}>
                Zmień w zwykły wiersz
              </DropdownMenuItem>
            )}
            <DropdownMenuItem className={MENU} onSelect={() => void store.duplicate([row.id])}>
              Duplikuj
            </DropdownMenuItem>
            {isTopLevel && endSeason(row, store.fields) && (
              <DropdownMenuItem className={MENU} onSelect={() => void store.episode(row.id, "season")}>
                Koniec sezonu
              </DropdownMenuItem>
            )}
            <DropdownMenuItem className={cn(MENU, MENU_DELETE)} onSelect={() => void store.deleteRows([row.id])}>
              Usuń
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
        <button type="button" role="checkbox" aria-checked={selected} aria-label={`Zaznacz: ${title}`} onClick={() => actions.select(row)} className={ROW_CHECKBOX}>
          {selected && <Check aria-hidden="true" className="size-3" />}
        </button>
      </td>
      {fields.map((f, i) => (
        <td
          key={f.id}
          // A click anywhere in the cell opens the edit field, not only on the text
          onClick={(e) => !(e.target as Element).closest("button, a, input") && e.currentTarget.querySelector<HTMLElement>("[data-edit]")?.click()}
          className={cn("relative h-11 scroll-my-12 truncate border-t border-black/[.07] px-3 has-[[data-edit]]:cursor-text", i === 0 && "pl-1.5", selected || current ? "bg-[#f1f6f2]" : "group-hover/row:bg-[#fcfcfb]")}
        >
          {f.isTitle ? <NameCell {...{ store, row, field: f, kids, open, gap, actions }} /> : <GridCell store={store} row={row} field={f} />}
        </td>
      ))}
      <td colSpan={2} className={cn("h-11 border-t border-black/[.07] p-0", selected || current ? "bg-[#f1f6f2]" : "group-hover/row:bg-[#fcfcfb]")} />
    </tr>
  );
}

function NameCell({ store, row, field, kids, open, gap, actions }: Pick<Props, "store" | "row" | "kids" | "open" | "gap" | "actions"> & { field: PageField }) {
  const [editing, setEditing] = useState(false);
  const [pickingIcon, setPickingIcon] = useState(false);
  const nameButton = useRef<HTMLButtonElement>(null);
  const iconButton = useRef<HTMLButtonElement>(null);
  useLayoutEffect(
    () => () => {
      setEditing(false);
      setPickingIcon(false);
    },
    [],
  );
  const title = rowTitle(row, store.fields);
  const stored = typeof row.values[field.id] === "string" ? String(row.values[field.id]) : "";
  const isTopLevel = row.parentId === null;
  const hasBody = hasContent(row.body);
  const iconLabel = `${row.icon ? "Zmień" : "Dodaj"} ikonę: ${title}`;
  return (
    <div className={cn("-ml-1 flex min-w-0 items-center gap-1", !isTopLevel && "pl-[52px]")}>
      {kids.length > 0 ? (
        <button type="button" aria-expanded={open} aria-label={`${open ? "Zwiń" : "Rozwiń"}: ${title}, ${childrenLabel(kids.length)}`} onClick={() => actions.expand(row.id, !open)} className={cn(SMALL_BUTTON, "text-[#6b6b73] aria-expanded:not-hover:bg-transparent")}>
          <ChevronRight aria-hidden="true" className={cn("size-3.5 transition-transform motion-reduce:transition-none", open && "rotate-90")} />
        </button>
      ) : (
        isTopLevel && gap && <span className="w-6 flex-none" />
      )}
      <button ref={iconButton} type="button" aria-haspopup="dialog" aria-expanded={pickingIcon} aria-label={iconLabel} title={iconLabel} onClick={() => setPickingIcon(!pickingIcon)} className={SMALL_BUTTON}>
        <RowIcon icon={row.icon} filled={hasBody} />
      </button>
      {pickingIcon && (
        <Popover open onOpenChange={(o) => !o && setPickingIcon(false)}>
          <PopoverAnchor virtualRef={iconButton as RefObject<HTMLButtonElement>} />
          <PopoverContent
            align="start"
            aria-label={`Ikona: ${title}`}
            onOpenAutoFocus={(e) => e.preventDefault()}
            // A click on the icon closes the popover itself
            onInteractOutside={(e) => iconButton.current?.contains(e.target as Node) && e.preventDefault()}
            onCloseAutoFocus={(e) => {
              e.preventDefault();
              if (document.activeElement === document.body) iconButton.current?.focus();
            }}
            className="w-auto border-0 bg-transparent p-0 shadow-none"
          >
            <IconPicker
              value={row.icon}
              onPick={(icon, options) => {
                if (!options?.keepOpen) setPickingIcon(false);
                void store.setIcon(row.id, icon);
              }}
              onClose={() => setPickingIcon(false)}
            />
          </PopoverContent>
        </Popover>
      )}
      {editing ? (
        <CellInput
          label="Nazwa wiersza"
          start={stored}
          placeholder="Bez nazwy"
          onDone={(text, refocus) => {
            flushSync(() => setEditing(false));
            if (refocus) nameButton.current?.focus();
            if (text !== null) void store.setCell(row.id, field.id, text.trim() || null);
          }}
        />
      ) : (
        <>
          <button
            ref={nameButton}
            type="button"
            data-focus=""
            data-edit=""
            aria-label={`Zmień nazwę: ${title}`}
            onClick={() => setEditing(true)}
            className="flex h-8 min-w-0 flex-1 cursor-text items-center gap-2 rounded-[6px] border-0 bg-transparent px-1 text-left text-[14px] text-[#18181b] outline-none focus-visible:shadow-focus"
          >
            <b className={cn("min-w-0 truncate", !stored ? "font-normal text-[#737373]" : isTopLevel ? "font-medium" : "font-normal")}>{title}</b>
            {row.icon && hasBody && (
              <span title="Wiersz ma treść" className="flex-none text-[#6b6b73]">
                <FileText aria-hidden="true" className="size-[13px]" />
              </span>
            )}
          </button>
          <button
            type="button"
            data-open=""
            aria-label={`Otwórz: ${title}`}
            onClick={() => actions.open(row.id)}
            // Hidden without hover, but reachable from the keyboard
            className="inline-flex h-[26px] flex-none cursor-pointer items-center gap-[5px] rounded-[6px] border border-black/10 bg-white px-2 text-[14px] leading-5 text-[#52525b] shadow-xs outline-none not-group-hover/row:not-focus-visible:sr-only hover:bg-[#fafafa] hover:text-[#18181b] focus-visible:shadow-focus"
          >
            <PanelRight aria-hidden="true" className="size-[13px]" />
            Otwórz
          </button>
        </>
      )}
    </div>
  );
}

// A row renders only when something it shows changes: typing in one cell does not touch other rows. A new `store` alone
// does not cause it: its functions are constant, and of the data a row uses itself, its children, the columns and the
// largest values.
export const GridRow = memo(
  Row,
  (a, b) =>
    a.row === b.row &&
    a.maxima === b.maxima &&
    a.open === b.open &&
    a.selected === b.selected &&
    a.current === b.current &&
    a.gap === b.gap &&
    a.store.fields === b.store.fields &&
    a.fields.length === b.fields.length &&
    a.fields.every((f, i) => f === b.fields[i]) &&
    a.kids.length === b.kids.length &&
    a.kids.every((k, i) => k === b.kids[i]),
);
