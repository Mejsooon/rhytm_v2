"use client";

// „Filtry” i „Sortuj” nad historią treningów (CMSport .fpop, .spop)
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
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Switch } from "@/components/ui/switch";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { cn } from "@/lib/utils";
import { plPlural, SPORT_STATUS_LABEL, type SportStatus } from "./model";
import { activeFilterCount, type HistoryFilter } from "./sport-table-model";

// .btn.s; zielony, gdy filtr albo sortowanie odbiega od domyślnego
const BTN = "border-black/10 bg-white text-[13.5px] hover:bg-[#f6f6f6] hover:text-foreground has-[>svg]:px-3";
const BTN_ON = "border-[#cfe3d5] bg-[#ecf5ee] text-[#2f5239] hover:bg-[#ecf5ee] hover:text-[#2f5239]";
const ETYKIETA = "block px-2 pt-1.5 pb-1 text-[11px] leading-4 font-medium text-muted-foreground";
// .seg z makiety: białe pole z ramką, wybrany szary
export const SEG = "overflow-hidden rounded-md border border-black/10 bg-white shadow-xs";
export const SEG_ITEM =
  "h-8 border-l border-black/10 px-3 text-[13.5px] font-medium text-[#52525b] first:border-l-0 hover:bg-black/[.03] hover:text-[#18181b] focus-visible:ring-inset data-[state=on]:bg-black/[.06] data-[state=on]:text-[#18181b]";

const SORTY: { by: HistoryFilter["sort"]["by"]; t: string }[] = [
  { by: "date", t: "Data" },
  { by: "distance", t: "Dystans" },
  { by: "duration", t: "Czas trwania" },
  { by: "effort", t: "Wysiłek" },
  { by: "title", t: "Nazwa" },
];

export function SportFilters({
  filter,
  onChange,
  onClear,
  count,
  resultCount,
}: {
  filter: HistoryFilter;
  onChange: (f: HistoryFilter) => void;
  // „Wyczyść”: filtry, szukanie i zakładka
  onClear: () => void;
  // Ile wierszy da dany stan w tej zakładce
  count: (s: SportStatus) => number;
  resultCount: number;
}) {
  const [otwarty, setOtwarty] = useState(false);
  const aktywne = activeFilterCount(filter);
  // „Do potwierdzenia” (makieta go nie ma) tylko wtedy, gdy taki trening jest na liście
  const stany = (["done", "missed", "live", "toConfirm"] as const).filter(
    (s) => s !== "toConfirm" || count(s) > 0 || filter.statuses.includes(s),
  );

  return (
    <Popover open={otwarty} onOpenChange={setOtwarty}>
      <PopoverTrigger asChild>
        <Button size="sm" variant="outline" className={cn(BTN, aktywne > 0 && BTN_ON)}>
          <ListFilter aria-hidden="true" className="size-3.5" />
          Filtry
          {aktywne > 0 && (
            <span className="inline-grid h-[18px] min-w-[18px] place-items-center rounded-full bg-[#3f7350] px-1 font-mono text-[11px] text-white tabular-nums">
              {aktywne}
            </span>
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="end"
        sideOffset={6}
        aria-label="Filtry treningów"
        className="flex w-[290px] flex-col gap-1 rounded-[12px] border-black/10 p-1.5 text-[13px]"
      >
        <div className="flex items-center justify-between px-2 py-1">
          <b className="font-semibold">Filtry</b>
          {aktywne > 0 && (
            <button
              type="button"
              onClick={onClear}
              className="cursor-pointer rounded-sm text-xs font-medium text-[#2f5239] underline underline-offset-[3px] outline-none focus-visible:shadow-focus"
            >
              Wyczyść
            </button>
          )}
        </div>
        <span className={ETYKIETA}>Stan</span>
        <ToggleGroup
          type="multiple"
          aria-label="Stan"
          spacing={1.5}
          value={filter.statuses}
          onValueChange={(v) => onChange({ ...filter, statuses: v as SportStatus[] })}
          className="flex-wrap px-2 pb-1.5"
        >
          {stany.map((s) => (
            <ToggleGroupItem
              key={s}
              value={s}
              className="h-[30px] gap-1.5 rounded-md border border-black/10 bg-white px-2.5 text-[13px] font-medium text-[#3f3f46] shadow-xs hover:bg-black/[.04] data-[state=on]:border-[#18181b] data-[state=on]:bg-[#18181b] data-[state=on]:text-white"
            >
              {SPORT_STATUS_LABEL[s]}
              <span className="font-mono text-[12.5px] tabular-nums opacity-70">{count(s)}</span>
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
        <span className={ETYKIETA}>Wysiłek co najmniej</span>
        <ToggleGroup
          type="single"
          aria-label="Minimalny wysiłek"
          value={String(filter.minEffort)}
          onValueChange={(v) => v && onChange({ ...filter, minEffort: Number(v) as HistoryFilter["minEffort"] })}
          className={cn(SEG, "mx-2 mb-1.5")}
        >
          {["0", "5", "7", "9"].map((v) => (
            <ToggleGroupItem key={v} value={v} className={SEG_ITEM}>
              {v === "0" ? "Dowolny" : `${v}+`}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
        {([["onlyRecords", "Tylko z rekordem"], ["onlyNotes", "Tylko z notatką"]] as const).map(([pole, t]) => (
          <label key={pole} className="flex cursor-pointer items-center gap-2.5 rounded-lg px-2 py-[7px] hover:bg-[#f4f4f5]">
            <Switch checked={filter[pole]} onCheckedChange={(v) => onChange({ ...filter, [pole]: v })} />
            {t}
          </label>
        ))}
        <div className="mt-1 flex items-center justify-between border-t border-[#f0f0f2] px-2 pt-2 pb-0.5">
          <span className="font-mono text-xs text-[#52525b] tabular-nums">{plPlural(resultCount, "trening", "treningi", "treningów")}</span>
          <Button size="sm" className="text-[13.5px]" onClick={() => setOtwarty(false)}>
            Pokaż
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}

export function SportSort({ sort, onChange }: { sort: HistoryFilter["sort"]; onChange: (s: HistoryFilter["sort"]) => void }) {
  const domyslne = sort.by === "date" && sort.dir === -1;
  const nazwa = SORTY.find((s) => s.by === sort.by)!.t.toLowerCase();
  const kierunki = sort.by === "title" ? ["A → Z", "Z → A"] : sort.by === "date" ? ["Najstarsze", "Najnowsze"] : ["Rosnąco", "Malejąco"];

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button size="sm" variant="outline" className={cn(BTN, !domyslne && BTN_ON)}>
          <ArrowDownUp aria-hidden="true" className="size-3.5" />
          {domyslne ? "Sortuj" : `Sortuj: ${nazwa}`}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" sideOffset={6} className="w-[220px] rounded-[12px] border-black/10 bg-white p-1.5">
        <DropdownMenuLabel className={ETYKIETA}>Sortuj według</DropdownMenuLabel>
        {/* Nowe pole zaczyna malejąco, nazwa od A */}
        <DropdownMenuRadioGroup
          value={sort.by}
          onValueChange={(by) => onChange({ by: by as HistoryFilter["sort"]["by"], dir: by === "title" ? 1 : -1 })}
          className="flex flex-col gap-0.5"
        >
          {SORTY.map((o) => (
            <DropdownMenuRadioItem
              key={o.by}
              value={o.by}
              onSelect={(e) => e.preventDefault()}
              className="cursor-pointer rounded-lg px-2 py-1.5 text-[13px] font-medium data-[state=checked]:bg-[#f4f4f5] [&>span:first-child]:hidden"
            >
              {o.t}
              {sort.by === o.by && <Check aria-hidden="true" strokeWidth={2.5} className="ml-auto size-3.5 text-[#3f7350]" />}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
        <DropdownMenuSeparator className="-mx-1.5 bg-[#f0f0f2]" />
        <DropdownMenuRadioGroup
          aria-label="Kierunek"
          value={String(sort.dir)}
          onValueChange={(v) => onChange({ ...sort, dir: v === "1" ? 1 : -1 })}
          className={cn(SEG, "flex")}
        >
          {["1", "-1"].map((v, i) => (
            <DropdownMenuRadioItem
              key={v}
              value={v}
              onSelect={(e) => e.preventDefault()}
              className="h-8 flex-1 cursor-pointer justify-center rounded-none border-l border-black/10 px-2 text-[13px] font-medium text-[#52525b] first:border-l-0 data-[state=checked]:bg-black/[.06] data-[state=checked]:text-[#18181b] [&>span:first-child]:hidden"
            >
              {kierunki[i]}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
