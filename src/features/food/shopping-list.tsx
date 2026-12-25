"use client";

// Shopping list from the plan's uneaten entries: aisles, bought, "Mam w domu" and the period (CMNutritionPlan :: 03)
import { useId } from "react";
import { Copy, House, Undo2 } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { plPlural } from "@/features/sport/model";
import { SEG, SEG_ITEM } from "@/features/sport/sport-filters";
import { cn } from "@/lib/utils";
import { PANEL, ENTRANCE } from "./food-ui";
import { dec, fmt } from "./format";
import type { FoodData } from "./model";
import { dayDate, items, lastDay, weekRange } from "./plan-model";
import { AISLES, buyText, periodDays, type Period, type ShoppingRow } from "./shopping";

type Shop = (productId: string, shop: { atHome?: boolean; boughtQty?: number }, text: string | null) => void;

// Partly bought already: the missing rest stays on the list
const count = (r: ShoppingRow) => (r.have > 0 && !r.done ? `jeszcze ${buyText(r.product, r.need - r.have)}` : buyText(r.product, r.need));

export function ShoppingList({ data, rows, period, periodText, onPeriod, onShop }: { data: FoodData; rows: ShoppingRow[]; period: Period; periodText: string; onPeriod: (p: Period) => void; onShop: Shop }) {
  const toBuy = rows.filter((r) => !r.atHome);
  const atHomeCount = rows.filter((r) => r.atHome);
  const aisles = AISLES.map((a) => ({ ...a, rows: toBuy.filter((r) => r.product.aisle === a.key) })).filter((a) => a.rows.length);
  const unplanned = periodDays(period, data).filter((x) => !data.entries.some((e) => e.date === x));
  const periods: [Period, string][] = [
    ["week", `Do ${lastDay(data.weekStart).gen}`],
    ["next", data.week > 1 ? weekRange(data, data.week) : "Następny tydzień"],
    ["7d", "7 dni od dziś"],
  ];

  const copyList = async () => {
    try {
      await navigator.clipboard.writeText(aisles.map((a) => `${a.label}:\n${a.rows.map((r) => `- ${r.product.name} ${count(r)}`).join("\n")}`).join("\n"));
      toast(`Skopiowano listę: ${items(toBuy.length)}`);
    } catch {
      toast.error("Nie udało się skopiować listy. Zezwól przeglądarce na schowek i spróbuj ponownie.");
    }
  };

  return (
    <section id="shopping-list" tabIndex={-1} aria-labelledby="sl-t" className={cn(PANEL, "scroll-mt-4 outline-none [animation-delay:90ms]", ENTRANCE)}>
      <div className="flex min-h-14 items-center justify-between gap-3 border-b border-black/[.07] px-6 py-2.5">
        <h2 id="sl-t" className="kk-13 m-0 font-normal">
          {":: 03 · "}
          <b>Lista zakupów</b>
          {` · ${periodText}`}
        </h2>
        <span className="kk-12 whitespace-nowrap">{`${toBuy.length} do kupienia`}</span>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-black/[.07] px-6 py-2.5">
        <ToggleGroup type="single" aria-label="Okres zakupów" value={period} onValueChange={(v) => v && onPeriod(v as Period)} className={SEG}>
          {periods.map(([k, t]) => (
            <ToggleGroupItem key={k} value={k} className={cn(SEG_ITEM, "text-sm")}>
              {t}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
        {unplanned.length > 0 && <span className="text-xs leading-4 text-[#52525b]">{`bez planu: ${unplanned.length > 3 ? plPlural(unplanned.length, "dzień", "dni", "dni") : unplanned.map(dayDate).join(", ")}`}</span>}
      </div>

      {aisles.length ? (
        <div className="columns-3 gap-10 px-6 pt-2 pb-4">
          {aisles.map((a) => (
            <div key={a.key} role="group" aria-label={a.label} className="break-inside-avoid pt-2.5">
              <div className="flex h-7 items-center justify-between border-b border-black/[.07]">
                <span className="kk-12">
                  <b>{a.label}</b>
                </span>
                <span className="kk-12">{a.rows.length}</span>
              </div>
              {a.rows.map((r) => (
                <Row key={r.product.id} r={r} onShop={onShop} />
              ))}
            </div>
          ))}
        </div>
      ) : (
        <div className="flex flex-col items-center gap-1.5 px-6 py-7 text-center">
          <b>Nic do kupienia</b>
          <span className="text-[13px] leading-[18px] text-[#52525b]">Dodaj przepisy do planu albo przywróć pozycje z „Mam w domu”.</span>
        </div>
      )}

      {atHomeCount.length > 0 && (
        <div role="group" aria-label="Mam w domu" className="border-t border-black/[.07] px-6 pt-1 pb-4">
          <div className="flex h-10 items-center justify-between">
            <span className="kk-12">
              <b>Mam w domu</b> · nie trafia na listę
            </span>
            <span className="kk-12">{atHomeCount.length}</span>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {atHomeCount.map((r) => (
              <span key={r.product.id} className="inline-flex h-7 items-center gap-1.5 rounded-[6px] border border-black/10 bg-[#fafafa] pr-1 pl-2.5 text-[13px] whitespace-nowrap text-[#52525b]">
                {r.product.name}
                <span className="font-mono text-xs text-muted-foreground">{buyText(r.product, r.need)}</span>
                <button
                  type="button"
                  aria-label={`Wróć na listę: ${r.product.name}`}
                  title="Wróć na listę"
                  onClick={() => onShop(r.product.id, { atHome: false }, `${r.product.name} wraca na listę zakupów`)}
                  className="relative grid size-5 after:absolute after:-inset-1 cursor-pointer place-items-center rounded-[4px] border-0 bg-transparent p-0 text-muted-foreground outline-none hover:bg-black/[.06] hover:text-[#18181b] focus-visible:shadow-[0_0_0_2px_#3f7350]"
                >
                  <Undo2 aria-hidden="true" className="size-3" />
                </button>
              </span>
            ))}
          </div>
        </div>
      )}

      <div className="flex items-center justify-between gap-3 border-t border-black/[.07] px-6 py-3">
        <span className="kk-12">{`${items(rows.length)} · kupione ${toBuy.filter((r) => r.done).length} · w domu ${atHomeCount.length}`}</span>
        <Button variant="outline" size="sm" disabled={!toBuy.length} title={toBuy.length ? undefined : "Lista zakupów jest pusta"} className="border-black/10 bg-white text-[13.5px]" onClick={copyList}>
          <Copy aria-hidden="true" className="size-3.5" />
          Kopiuj listę
        </Button>
      </div>
    </section>
  );
}

function Row({ r, onShop }: { r: ShoppingRow; onShop: Shop }) {
  const tooltipId = useId();
  const { product: p } = r;
  return (
    <div className="group/item relative flex h-9 items-center gap-2.5 border-b border-black/[.07] last:border-b-0">
      <Checkbox
        checked={r.done}
        aria-label={`Kupione: ${p.name}`}
        aria-describedby={tooltipId}
        // We save as much as is needed now (together with meals before this period); when the plan grows the list shows
        // "jeszcze …". Unticking leaves the purchase for earlier days.
        onCheckedChange={(v) => onShop(p.id, { boughtQty: v ? r.reserved + r.need : r.reserved }, v ? null : `Niekupione: ${p.name}`)}
        className="cursor-pointer data-[state=checked]:border-[#3f7350] data-[state=checked]:bg-[#3f7350]"
      />
      <span className={cn("min-w-0 flex-1 truncate text-sm", r.done && "text-muted-foreground line-through")}>{p.name}</span>
      <span className={cn("font-mono text-xs whitespace-nowrap text-[#52525b]", r.done && "text-muted-foreground")}>{count(r)}</span>
      <button
        type="button"
        aria-label={`Mam w domu: ${p.name}`}
        title="Mam w domu"
        onClick={() => onShop(p.id, { atHome: true }, `${p.name} → Mam w domu`)}
        className="grid size-[26px] flex-none cursor-pointer place-items-center rounded-[5px] border-0 bg-transparent p-0 text-muted-foreground outline-none hover:bg-black/[.04] hover:text-[#18181b] focus-visible:shadow-[0_0_0_2px_#3f7350]"
      >
        <House aria-hidden="true" className="size-3.5" />
      </button>
      <span
        id={tooltipId}
        role="tooltip"
        className="pointer-events-none absolute bottom-[calc(100%-4px)] left-[26px] z-20 hidden w-max max-w-[300px] rounded-[6px] bg-[#18181b] px-2.5 py-1.5 text-xs leading-4 text-[#fafafa] group-hover/item:block group-has-[:focus-visible]/item:block"
      >
        <b className="block font-mono text-xs font-medium tracking-[.06em] text-[#a1a1aa] uppercase">z przepisów</b>
        {r.sources.map((s) => (s.product ? `produkt ${fmt(s.qty)} ${p.unit}` : `${s.name} ×${dec(s.qty)}`)).join(", ")}
      </span>
    </div>
  );
}
