"use client";

import { createContext, use, useState, type KeyboardEvent, type RefObject } from "react";
import { Check } from "lucide-react";

import { Popover, PopoverAnchor, PopoverContent } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import { optionColor, type PageField, type PageRow } from "../page-model";
import type { DatabaseStore } from "../database-store";
import { KK, OptionPill } from "./parts";

// Fresh state for a popover opened in a row: the row itself renders only after its own change (memo in page-grid)
export const StoreContext = createContext<DatabaseStore | null>(null);

const MENU_ITEM = "flex min-h-8 w-full cursor-pointer items-center gap-2 rounded-[6px] border-0 bg-transparent px-1.5 py-1 text-left outline-none";

// anchor: the pill the popover stands under; focus returns to it on closing
export function OptionMenu({ row, field, anchor, onClose }: { row: PageRow; field: PageField; anchor: RefObject<HTMLButtonElement | null>; onClose: () => void }) {
  const store = use(StoreContext)!;
  const [query, setQuery] = useState("");
  const isStatus = field.type === "status";
  const options = field.config.options ?? [];
  const text = query.trim();
  const needle = text.toLowerCase();
  const matching = options.filter((o) => !needle || o.label.toLowerCase().includes(needle));
  const sameLabel = options.find((o) => o.label.trim().toLowerCase() === needle);
  const selectedId = row.values[field.id];
  const canCreate = text !== "" && !sameLabel;
  const counts = new Map<unknown, number>();
  for (const r of store.rows) counts.set(r.values[field.id], (counts.get(r.values[field.id]) ?? 0) + 1);

  const choose = (id: string | null) => {
    onClose();
    void store.setCell(row.id, field.id, id);
  };
  const create = () => {
    onClose();
    void store.createOption(field.id, text, [row.id]);
  };
  const onArrows = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    e.preventDefault();
    const focusables = [...e.currentTarget.querySelectorAll<HTMLElement>("input,button")];
    focusables[(focusables.indexOf(document.activeElement as HTMLElement) + (e.key === "ArrowDown" ? 1 : -1) + focusables.length) % focusables.length]?.focus();
  };

  return (
    <Popover open onOpenChange={(o) => !o && onClose()}>
      <PopoverAnchor virtualRef={anchor as RefObject<HTMLButtonElement>} />
      <PopoverContent
        align="start"
        alignOffset={-4}
        sideOffset={6}
        aria-label={`Opcje: ${field.name}`}
        onKeyDown={onArrows}
        // A click on the pill closes the popover itself
        onInteractOutside={(e) => anchor.current?.contains(e.target as Node) && e.preventDefault()}
        onCloseAutoFocus={(e) => {
          e.preventDefault();
          if (document.activeElement === document.body) anchor.current?.focus();
        }}
        className="flex w-[260px] flex-col rounded-[8px] border-black/[.07] p-1.5"
      >
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== "Enter") return;
            e.preventDefault();
            const found = sameLabel ?? (matching.length === 1 ? matching[0] : undefined);
            if (found) choose(found.id);
            else if (canCreate) create();
          }}
          maxLength={60}
          placeholder={isStatus ? "Szukaj albo utwórz status…" : "Szukaj albo utwórz opcję…"}
          aria-label={isStatus ? "Szukaj albo utwórz status" : "Szukaj albo utwórz opcję"}
          className="-mx-0.5 -mt-0.5 mb-1 h-[34px] rounded-t-[6px] border-0 border-b border-black/[.07] bg-transparent px-2 text-[13.5px] text-[#18181b] outline-none placeholder:text-[#6b6b73]"
        />
        <span className={cn(KK, "px-1.5 pt-1.5 pb-1")}>{`${isStatus ? "Status" : "Opcje"} · ${options.length}`}</span>
        <div role="listbox" aria-label={field.name} className="flex max-h-[220px] flex-col overflow-auto">
          {matching.map((o) => (
            <button key={o.id} type="button" role="option" aria-selected={o.id === selectedId} onClick={() => choose(o.id)} className={cn(MENU_ITEM, "flex-none hover:bg-black/[.04] focus-visible:bg-black/[.04]")}>
              <OptionPill option={o} />
              <span className="ml-auto font-mono text-[11px] text-[#6b6b73]">{counts.get(o.id) ?? 0}</span>
              {o.id === selectedId && <Check aria-hidden="true" strokeWidth={2.5} className="size-[13px] flex-none" />}
            </button>
          ))}
        </div>
        {text !== "" && !matching.length && <span className="px-1.5 py-2 text-[12px] text-[#6b6b73]">Brak pasujących opcji</span>}
        {canCreate && (
          <button type="button" onClick={create} className={cn(MENU_ITEM, "mt-1 rounded-t-none border-t border-black/[.07] text-[13px] text-[#52525b] hover:bg-[#f6faf7] hover:text-[#18181b] focus-visible:bg-[#f6faf7]")}>
            <span className="flex-none">+ Utwórz</span>
            <OptionPill option={{ id: "", label: text, color: optionColor(isStatus ? "status" : "select", options.length) }} />
          </button>
        )}
        {!!selectedId && (
          <div className="mt-1 border-t border-black/[.07] pt-1">
            <button type="button" onClick={() => choose(null)} className={cn(MENU_ITEM, "text-[13px] text-[#6b6b73] hover:bg-[#f4f4f5] hover:text-[#b42318] focus-visible:bg-[#f4f4f5]")}>
              Wyczyść wartość
            </button>
          </div>
        )}
      </PopoverContent>
    </Popover>
  );
}
