"use client";

import { useState } from "react";
import Link from "next/link";
import { Pencil, Plus } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NumberTicker } from "@/components/ui/number-ticker";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { MONTHS_GENITIVE } from "@/features/calendar/pl";
import { plPlural } from "@/features/sport/model";
import { FERR, FLD, LBL, INPUT, useSave, useUndoToast } from "@/features/sport/sport-dialog";
import { monthBounds } from "@/features/today/model";
import { cn } from "@/lib/utils";
import { saveLimit, undoLimit } from "./actions";
import { dayMonth, formatMoney, formatAmount, parseAmount, type Category, type MoneyData, type MonthStats } from "./model";

type CategoryRow = MonthStats["byCategory"][number];

// Tiles of the starting colors (CATS0 in the mockup); other palette colors get 10% opacity
const TILE_BACKGROUNDS: Record<string, string> = {
  "#3f7350": "#ecf5ee",
  "#a16207": "#fdf6dc",
  "#2643a8": "#eef2fd",
  "#b45309": "#fff4e5",
  "#c2410c": "#fff1e8",
  "#6366f1": "#eef0fe",
  "#0e7490": "#e6f4f7",
  "#71717a": "#f4f4f5",
};
const NAME =
  "flex min-w-0 items-center gap-2.5 rounded-md border-0 bg-transparent p-0 pr-7 text-left text-[#18181b] no-underline outline-none focus-visible:shadow-focus";
const BADGE = "ml-auto inline-flex h-[22px] items-center rounded-md px-[9px] font-mono text-[11.5px] font-medium whitespace-nowrap";

export function Budgets({
  data,
  stats: s,
  selected,
  onSelect,
  onEditCategory,
  onAddCategory,
}: {
  data: MoneyData;
  stats: MonthStats;
  selected: string | null;
  onSelect: (id: string | null) => void;
  // Without them the pencil and "+" are hidden
  onEditCategory?: (c: Category) => void;
  onAddCategory?: () => void;
}) {
  const money = (cents: number, dec?: 0 | 2) => formatMoney(cents, data.currency, dec);
  const limitedCount = s.byCategory.filter((c) => c.limit !== null).length;
  // In a closed month a category without a limit and expenses says nothing
  const rows = s.byCategory.filter((c) => !s.past || c.limit !== null || c.n > 0);

  return (
    <section aria-labelledby="bc-t" className="rounded-[12px] border border-black/[.07] bg-white shadow-xs">
      <div className="flex min-h-14 items-center justify-between gap-3 border-b border-black/[.07] px-6 py-2.5">
        <span id="bc-t" className="kk whitespace-nowrap">
          {":: 03 · "}
          <b>Budżety kategorii</b>
          {limitedCount > 0 ? ` · ${limitedCount - s.over.length} z ${limitedCount} w limicie` : " · bez limitów"}
        </span>
        <span className={cn("inline-flex items-center gap-1.5", onAddCategory && "-mr-2")}>
          {selected !== null && (
            <Button variant="outline" size="sm" className="border-black/10 bg-white text-[13.5px] font-normal hover:bg-[#f6f6f6]" onClick={() => onSelect(null)}>
              Pokaż wszystkie
            </Button>
          )}
          {onAddCategory && (
            <Button variant="ghost" size="icon-sm" aria-label="Dodaj kategorię" title="Dodaj kategorię" onClick={onAddCategory}>
              <Plus aria-hidden="true" className="size-3.5" />
            </Button>
          )}
        </span>
      </div>

      <ul className="m-0 flex list-none flex-col px-3 pt-2 pb-3">
        {rows.map((row) => {
          const { category: c, spent, limit, auto } = row;
          const isFixed = c.system === "fixed";
          const isTravel = c.system === "trip";
          const trip = isTravel && s.trip && s.trip.paid > 0 ? s.trip : null;
          const decimals = isFixed ? 2 : 0;
          const share = limit === null ? 0 : spent / limit;
          const over = limit !== null && spent > limit;
          const nearLimit = !isFixed && !s.past && !over && share > 0.85;
          const label = (
            <>
              <span aria-hidden="true" className="grid size-[30px] flex-none place-items-center rounded-md" style={{ background: TILE_BACKGROUNDS[c.color] ?? `${c.color}1a` }}>
                <i className="size-2 rounded-[2px]" style={{ background: c.color }} />
              </span>
              <span className="flex min-w-0 flex-col">
                <b className="truncate text-[13px] leading-[18px] font-medium">{isFixed ? `${c.name} →` : c.name}</b>
                <span className="text-xs leading-4 whitespace-nowrap text-[#52525b]">
                  {isFixed
                    ? `${plPlural(row.n, "odnowienie", "odnowienia", "odnowień")}${s.past ? "" : ` · ${money(s.fixedLeft)} do ${dayMonth(monthBounds(data.month).to)}`}`
                    : plPlural(row.n, "transakcja", "transakcje", "transakcji")}
                </span>
              </span>
            </>
          );
          return (
            <li
              key={c.id}
              className={cn(
                "group/k relative grid grid-cols-[232px_minmax(0,1fr)] items-center gap-5 rounded-lg px-3 py-2 transition-[background-color,opacity] duration-150 hover:bg-[#fcfcfb]",
                selected === c.id && "bg-[#f6faf7] shadow-[inset_0_0_0_1px_#cfe3d5] hover:bg-[#f6faf7]",
                selected !== null && selected !== c.id && "opacity-50",
              )}
            >
              {isFixed ? (
                <Link href="/pieniadze/subskrypcje" title="Otwórz subskrypcje" className={cn(NAME, "[&_b]:underline-offset-3 hover:[&_b]:underline")}>
                  {label}
                </Link>
              ) : (
                <button type="button" aria-pressed={selected === c.id} className={cn(NAME, "cursor-pointer")} onClick={() => onSelect(selected === c.id ? null : c.id)}>
                  {label}
                </button>
              )}
              {onEditCategory && (
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label={`Edytuj kategorię: ${c.name}`}
                  title="Edytuj kategorię"
                  className="absolute top-1/2 left-[216px] -translate-y-1/2 opacity-0 group-hover/k:opacity-100 focus-visible:opacity-100"
                  onClick={() => onEditCategory(c)}
                >
                  <Pencil aria-hidden="true" className="size-3.5" />
                </Button>
              )}
              <div className="flex min-w-0 flex-col gap-1.5">
                <div className="flex h-[22px] items-baseline gap-1.5">
                  <b className="font-mono text-[13.5px] font-medium whitespace-nowrap">
                    <NumberTicker value={spent} format={(v) => money(v, decimals)} />
                  </b>
                  {limit !== null && <span className="text-xs leading-4 text-[#52525b]">/</span>}
                  {isTravel ? (
                    <span title="Podróże mają budżet wyjazdu zamiast limitu miesiąca" className="whitespace-nowrap text-muted-foreground">
                      bez limitu
                    </span>
                  ) : s.past ? (
                    <span title={`Limit ${MONTHS_GENITIVE[Number(data.month.slice(5)) - 1]}`} className="whitespace-nowrap text-muted-foreground">
                      {limit === null ? "bez limitu" : money(limit, decimals)}
                    </span>
                  ) : (
                    <Limit row={row} currency={data.currency} />
                  )}
                  {limit !== null && (
                    <span className={cn(BADGE, over ? "bg-[#fdecec] text-[#b42318]" : nearLimit ? "bg-[#fdf4d7] text-[#7a5a06]" : "bg-[#f4f4f5] text-[#52525b]")}>
                      {/* Below one zloty with cents, so it does not read "+0 zł ponad" */}
                      {over
                        ? `+${money(spent - limit, spent - limit < 100 ? 2 : 0)} ponad`
                        : auto && s.past
                          ? "opłacone"
                          : `${money(limit - spent, decimals)} ${auto ? "do odnowień" : "zostało"}`}
                    </span>
                  )}
                  {trip && (
                    <Link
                      href={`/podroze/${trip.id}`}
                      title="Otwórz wyjazd"
                      className={cn(BADGE, "min-w-0 rounded-md bg-[#f4f4f5] text-[#52525b] no-underline outline-none hover:underline focus-visible:shadow-focus")}
                    >
                      <span className="truncate">{trip.title}</span>{" "}
                      <span className="ml-[1ch] flex-none">{`${formatAmount(trip.paid, 0)} z ${money(trip.budget, 0)}`}</span>
                    </Link>
                  )}
                </div>
                {trip && (
                  <div aria-hidden="true" className="h-2 overflow-hidden rounded-full bg-black/[.06]">
                    <i
                      className="block h-full rounded-full transition-[width] duration-500 ease-[cubic-bezier(.16,1,.3,1)]"
                      style={{ width: `${Math.min(100, (trip.paid / trip.budget) * 100)}%`, background: trip.paid > trip.budget ? "#d1453b" : c.color }}
                    />
                  </div>
                )}
                {limit !== null && (
                  <div aria-hidden="true" className="relative h-2 overflow-hidden rounded-full bg-black/[.06]">
                    <i
                      className={cn(
                        "block h-full rounded-full transition-[width] duration-500 ease-[cubic-bezier(.16,1,.3,1)]",
                        over ? "bg-[#d1453b]" : nearLimit ? "bg-[#d0a93c]" : "bg-[#3f7350]",
                      )}
                      style={{ width: `${Math.min(100, share * 100)}%` }}
                    />
                    {!s.past && <span className="absolute inset-y-0 w-0.5 bg-[#18181b] opacity-45" style={{ left: `${(s.day / s.days) * 100}%` }} />}
                  </div>
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function Limit({ row, currency }: { row: CategoryRow; currency: string }) {
  const [open, setOpen] = useState(false);
  const decimals = row.category.system === "fixed" ? 2 : 0;
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        title="Zmień limit"
        aria-label={row.limit === null ? `Ustaw limit: ${row.category.name}` : `Limit ${row.category.name}: ${formatMoney(row.limit, currency, decimals)}, zmień`}
        className="-mx-1 cursor-pointer rounded-[5px] border-0 bg-transparent px-1 whitespace-nowrap text-muted-foreground underline decoration-dotted underline-offset-3 outline-none hover:bg-[#f4f4f5] hover:text-[#18181b] focus-visible:shadow-focus"
      >
        {row.limit === null ? (
          "ustaw limit"
        ) : (
          // inline: the button's underline does not pass to inline-block
          <NumberTicker className="inline normal-nums" value={row.limit} format={(v) => formatMoney(v, currency, decimals)} />
        )}
      </PopoverTrigger>
      <PopoverContent
        align="start"
        sideOffset={6}
        alignOffset={4}
        aria-label={`Limit: ${row.category.name}`}
        className="w-[220px] rounded-[12px] border-[#e4e4e7] p-3 shadow-[0_16px_40px_rgba(16,24,40,.16)]"
      >
        <LimitForm row={row} currency={currency} onClose={() => setOpen(false)} />
      </PopoverContent>
    </Popover>
  );
}

// Separate, so that every opening starts from the amount in force
function LimitForm({ row: { category: c, limit, auto }, currency, onClose }: { row: CategoryRow; currency: string; onClose: () => void }) {
  // An automatic limit stays empty: "Zapisz" alone must not turn it into a manual one
  const [text, setText] = useState(limit === null || auto ? "" : String(limit / 100).replace(".", ","));
  const [error, setError] = useState<string | null>(null);
  const { pending, save } = useSave();
  const undoToast = useUndoToast();
  const emptyLabel = c.system === "fixed" ? "automatyczny" : "bez limitu";

  async function submitLimit() {
    const typed = text.trim() === "" ? null : (parseAmount(text) ?? 0);
    if (typed !== null && typed < 1000) return setError(`Podaj kwotę od 10 ${currency}.`);
    // The limit is in whole zloty, as on screen
    const amount = typed === null ? null : Math.round(typed / 100) * 100;
    const result = await save(() => saveLimit(c.id, amount));
    if (!result) return;
    if (!result.ok) return setError(result.message);
    const before = "before" in result ? result.before : undefined;
    undoToast(`Limit „${c.name}”: ${amount === null ? emptyLabel : formatMoney(amount, currency, 0)}`, before && (() => undoLimit(c.id, before)));
    onClose();
  }

  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        void submitLimit();
      }}
    >
      <label className={FLD}>
        <span className={cn(LBL, "leading-5")}>Limit miesięczny</span>
        <span className="relative block">
          <Input
            inputMode="decimal"
            autoComplete="off"
            placeholder={emptyLabel}
            value={text}
            aria-invalid={error !== null}
            aria-describedby={error === null ? undefined : "limit-error"}
            onChange={(e) => {
              setText(e.target.value);
              setError(null);
            }}
            className={cn(INPUT, "pr-9")}
          />
          <i aria-hidden="true" className="pointer-events-none absolute inset-y-0 right-2.5 flex items-center text-xs text-muted-foreground not-italic">
            {currency}
          </i>
        </span>
      </label>
      {error !== null && (
        <p id="limit-error" role="alert" className={cn(FERR, "mt-1")}>
          {error}
        </p>
      )}
      <div className="mt-1.5 flex justify-between border-t border-[#f0f0f2] pt-2">
        <Button type="button" variant="ghost" size="sm" className="text-[13.5px] font-normal" disabled={pending} onClick={onClose}>
          Anuluj
        </Button>
        <Button type="submit" size="sm" className="text-[13.5px] font-normal" disabled={pending}>
          Zapisz
        </Button>
      </div>
    </form>
  );
}
