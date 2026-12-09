"use client";

// „Filtry” (Popover) i „Sortuj” (DropdownMenu) w nagłówku karty „Treningi” (CMSport, `.fpop` / `.spop`)
import { useState } from "react";
import { ArrowDownUp, Check, ListFilter } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Popover as PopoverPrimitive } from "radix-ui";

import { Popover, PopoverContent } from "@/components/ui/popover";
import { Switch } from "@/components/ui/switch";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { cn } from "@/lib/utils";
import { plPlural } from "./model";
import { activeFilterCount, type SportViewFilter } from "./sport-table-model";

// .btn s z makiety; „on” = zielony, gdy filtr albo sortowanie odbiega od domyślnego
export const BTN_S = "h-[30px] gap-1.5 rounded-[8px] border-[#e4e4e7] bg-white px-2.5 text-[13px] font-medium shadow-none has-[>svg]:px-2.5 hover:bg-[#f4f4f5]";
const BTN_ON = "border-[#cfe3d5] bg-[#ecf5ee] text-[#2f5239] hover:bg-[#ecf5ee] hover:text-[#2f5239]";
// .menu z makiety
const MENU = "flex flex-col gap-1 rounded-[12px] border-[#e4e4e7] bg-white p-1.5 shadow-[0_16px_40px_rgba(16,24,40,.16)]";
const MLBL = "block px-2 pt-1.5 pb-1 text-[11px] font-medium text-[#71717a]";
// .seg z makiety na ToggleGroup
const SEG = "gap-0.5 rounded-[9px] bg-[#f0f0f2] p-[3px]";
const SEG_ITEM =
  "h-7 flex-1 rounded-[7px] px-3 text-[13px] font-medium text-[#52525b] data-[spacing=0]:rounded-[7px] data-[state=on]:bg-white data-[state=on]:text-foreground data-[state=on]:shadow-[0_1px_2px_rgba(0,0,0,.08)]";

const STANY = [
  { s: "done", t: "Zrobione" },
  { s: "skipped", t: "Pominięte" },
  { s: "in_progress", t: "Trwa" },
] as const;
const SORTY = [
  { by: "date", t: "Data" },
  { by: "distance", t: "Dystans" },
  { by: "duration", t: "Czas trwania" },
  { by: "effort", t: "Wysiłek" },
  { by: "title", t: "Nazwa" },
] as const;

export const treningi = (n: number) => plPlural(n, "trening", "treningi", "treningów");

export function SportFilterPopover({
  filter,
  onChange,
  onClear,
  counts,
  resultCount,
}: {
  filter: SportViewFilter;
  onChange: (f: SportViewFilter) => void;
  // „Wyczyść”: filtry, szukanie i zakładka
  onClear: () => void;
  // Liczba treningów w zakładce w danym stanie
  counts: Record<(typeof STANY)[number]["s"], number>;
  resultCount: number;
}) {
  const [open, setOpen] = useState(false);
  const aktywne = activeFilterCount(filter);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverPrimitive.Trigger asChild>
        <Button variant="outline" className={cn(BTN_S, aktywne > 0 && BTN_ON)}>
          <ListFilter size={14} aria-hidden="true" />
          Filtry
          {aktywne > 0 && (
            <span className="inline-grid h-[18px] min-w-[18px] place-items-center rounded-full bg-[#3f7350] text-[11px] text-white tabular-nums">
              {aktywne}
            </span>
          )}
        </Button>
      </PopoverPrimitive.Trigger>
      <PopoverContent align="end" sideOffset={6} aria-label="Filtry treningów" className={cn(MENU, "w-[290px] text-[13px]")}>
        <div className="flex items-center justify-between px-2 py-1">
          <b className="font-semibold">Filtry</b>
          {aktywne > 0 && (
            <button
              type="button"
              onClick={onClear}
              className="cursor-pointer border-0 bg-transparent p-0 text-xs font-medium text-[#2f5239] underline underline-offset-[3px]"
            >
              Wyczyść
            </button>
          )}
        </div>
        <span className={MLBL}>Stan</span>
        <ToggleGroup
          type="multiple"
          aria-label="Stan"
          value={filter.statuses}
          onValueChange={(v) => onChange({ ...filter, statuses: v as SportViewFilter["statuses"] })}
          spacing={1.5}
          className="flex-wrap px-2 pb-1.5"
        >
          {STANY.map((o) => (
            <ToggleGroupItem
              key={o.s}
              value={o.s}
              className="h-7 gap-1.5 rounded-full border border-[#e4e4e7] bg-white px-2.5 text-xs font-medium text-[#3f3f46] hover:bg-[#f4f4f5] data-[state=on]:border-[#18181b] data-[state=on]:bg-[#18181b] data-[state=on]:text-white"
            >
              {o.t}
              <span className="tabular-nums opacity-60">{counts[o.s]}</span>
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
        <span className={MLBL}>Wysiłek co najmniej</span>
        <ToggleGroup
          type="single"
          aria-label="Minimalny wysiłek"
          value={String(filter.minEffort)}
          onValueChange={(v) => v && onChange({ ...filter, minEffort: Number(v) })}
          className={cn(SEG, "mx-2 mb-1.5 w-auto")}
        >
          {[
            ["0", "Dowolny"],
            ["5", "5+"],
            ["7", "7+"],
            ["9", "9+"],
          ].map(([v, t]) => (
            <ToggleGroupItem key={v} value={v} className={SEG_ITEM}>
              {t}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
        {(
          [
            ["onlyRecords", "Tylko z rekordem"],
            ["onlyNotes", "Tylko z notatką"],
          ] as const
        ).map(([k, t]) => (
          <label key={k} className="flex cursor-pointer items-center gap-2.5 rounded-[8px] px-2 py-[7px] hover:bg-[#f4f4f5]">
            <Switch checked={filter[k]} onCheckedChange={(v) => onChange({ ...filter, [k]: v })} className="data-[state=checked]:bg-[#3f7350]" />
            {t}
          </label>
        ))}
        <div className="mt-1 flex items-center justify-between border-t border-[#f0f0f2] px-2 pt-2 pb-0.5">
          <span className="text-xs text-[#52525b] tabular-nums">{treningi(resultCount)}</span>
          <Button className="h-[30px] rounded-[8px] bg-[#18181b] px-2.5 text-[13px] text-white hover:bg-[#27272a]" onClick={() => setOpen(false)}>
            Pokaż
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}

export function SportSortMenu({ sort, onChange }: { sort: SportViewFilter["sort"]; onChange: (s: SportViewFilter["sort"]) => void }) {
  const domyslne = sort.by === "date" && sort.dir === "desc";
  const kierunki = sort.by === "title" ? ["A → Z", "Z → A"] : sort.by === "date" ? ["Najstarsze", "Najnowsze"] : ["Rosnąco", "Malejąco"];
  const nazwa = SORTY.find((s) => s.by === sort.by)?.t ?? "Data";

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" className={cn(BTN_S, !domyslne && BTN_ON)}>
          <ArrowDownUp size={14} aria-hidden="true" />
          {domyslne ? "Sortuj" : `Sortuj: ${nazwa.toLowerCase()}`}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" sideOffset={6} className={cn(MENU, "w-[220px] gap-0.5 text-[13px]")}>
        <DropdownMenuLabel className={MLBL}>Sortuj według</DropdownMenuLabel>
        <DropdownMenuRadioGroup
          value={sort.by}
          // Wybór pola ustawia malejąco (nazwa: A → Z)
          onValueChange={(by) => onChange({ by: by as SportViewFilter["sort"]["by"], dir: by === "title" ? "asc" : "desc" })}
        >
          {SORTY.map((o) => (
            <DropdownMenuRadioItem
              key={o.by}
              value={o.by}
              onSelect={(e) => e.preventDefault()}
              className="rounded-[8px] px-2 py-1.5 font-medium data-[state=checked]:bg-[#f4f4f5] [&>span:first-child]:hidden"
            >
              {o.t}
              {sort.by === o.by && <Check size={14} strokeWidth={2.5} aria-hidden="true" className="ml-auto text-[#3f7350]" />}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
        <DropdownMenuSeparator className="-mx-1.5 my-1 bg-[#f0f0f2]" />
        <DropdownMenuRadioGroup
          value={sort.dir}
          onValueChange={(dir) => onChange({ ...sort, dir: dir as "asc" | "desc" })}
          aria-label="Kierunek"
          className="flex gap-0.5 rounded-[9px] bg-[#f0f0f2] p-[3px]"
        >
          {(["asc", "desc"] as const).map((d, j) => (
            <DropdownMenuRadioItem
              key={d}
              value={d}
              onSelect={(e) => e.preventDefault()}
              className="h-7 flex-1 justify-center rounded-[7px] px-3 font-medium text-[#52525b] data-[state=checked]:bg-white data-[state=checked]:text-foreground data-[state=checked]:shadow-[0_1px_2px_rgba(0,0,0,.08)] [&>span:first-child]:hidden"
            >
              {kierunki[j]}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
