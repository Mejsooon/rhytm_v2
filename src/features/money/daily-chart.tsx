"use client";

import { useState } from "react";
import { Activity } from "lucide-react";

import { NumberTicker } from "@/components/ui/number-ticker";
import { MONTHS_GENITIVE } from "@/features/calendar/pl";
import { cn } from "@/lib/utils";
import { formatMoney, type MoneyData, type MonthStats } from "./model";

const ROW = "flex items-baseline justify-between gap-3 border-b border-dashed border-black/10 py-1.5 text-[13px] leading-5 whitespace-nowrap";
const AMOUNT = "m-0 font-mono text-[13.5px] font-medium text-[#27272a]";
const EASING = "ease-[cubic-bezier(.16,1,.3,1)]";
const BAR = "block w-full origin-bottom animate-[rh-grow_.7s_cubic-bezier(.16,1,.3,1)_both] transition-[height] duration-400";

export function DailyChart({ data, stats: s }: { data: MoneyData; stats: MonthStats }) {
  const [hovered, setHovered] = useState<number | null>(null);
  const money = (cents: number, dec?: 0 | 2) => formatMoney(cents, data.currency, dec);
  const limit = s.dayLimit;
  const travelId = data.categories.find((c) => c.system === "trip")?.id;
  const monthGenitive = MONTHS_GENITIVE[Number(data.month.slice(5)) - 1];
  const ofIncome = s.income > 0 ? Math.max(0, Math.round(((s.spent - s.fromSavings) / s.income) * 100)) : null;

  // In a closed month against the sum of limits, in the current one against the plan for today
  const paceText = (s.pace ?? 0) >= 0 ? (s.past ? "poniżej limitów" : "mniej niż zakłada plan") : s.past ? "ponad limity" : "szybciej niż plan";

  // Scale: the highest day (at least 200 PLN) or the limit, so the line stays inside the chart. A trip raises it at most
  // three times, because one flight would flatten all other days; a higher bar is cut and the tooltip has the amount
  const dayTotal = (d: MonthStats["perDay"][number]) => d.free + d.fixed + d.trips;
  const base = Math.max(20000, limit ?? 0, ...s.perDay.map((d) => d.free + d.fixed));
  const scale = Math.max(base, Math.min(base * 3, Math.max(...s.perDay.map(dayTotal)))) * 1.1;
  const isCut = (d: MonthStats["perDay"][number]) => d.trips > 0 && Math.max(0, d.free) + d.fixed + d.trips > scale;
  const day = hovered === null ? undefined : s.perDay[hovered - 1];
  // With trips the tooltip is wider and their rows wrap, so that "poza limitem" is not cut off
  const tooltipWidth = day?.txs.some((t) => t.categoryId === travelId) ? 280 : 210;
  const dayList = s.perDay
    .filter((d) => dayTotal(d) > 0)
    .map((d) => `${d.day} ${monthGenitive} ${money(dayTotal(d))}`)
    .join(", ");

  return (
    <section aria-labelledby="daily-t" className="rounded-[12px] border border-black/[.07] bg-white shadow-xs">
      <div className="flex min-h-14 flex-wrap items-center justify-between gap-3 border-b border-black/[.07] px-6 py-2.5">
        <span id="daily-t" title="Limit nie obejmuje podróży, bo mają własny budżet" className="kk whitespace-nowrap">
          {":: 02 · "}
          <b>Wydatki dziennie</b>
          {limit !== null && (
            <>
              {" · limit "}
              <b>{money(limit, 0)}</b>
              {" bez stałych"}
            </>
          )}
        </span>
        <span className="kk inline-flex gap-3 whitespace-nowrap [&>span]:inline-flex [&>span]:items-center [&>span]:gap-1.5">
          <span>
            <i className="size-2 rounded-[2px] bg-[#3f7350]" />
            {limit === null ? "wydatki" : "w limicie"}
          </span>
          {limit !== null && (
            <span>
              <i className="size-2 rounded-[2px] bg-[#e9a46b]" />
              ponad limit
            </span>
          )}
          <span>
            <i className="size-2 rounded-[2px] bg-[#e3c77a]" />
            stałe
          </span>
          {s.perDay.some((d) => d.trips > 0) && (
            <span>
              <i className="size-2 rounded-[2px] bg-[#0e7490]" />
              podróże
            </span>
          )}
          {s.perDay.some(isCut) && (
            <span title="Kwota nie mieści się w skali. Dokładną zobaczysz po najechaniu na dzień.">
              <i className="relative size-2 overflow-hidden rounded-[2px] bg-[#0e7490]">
                <b className="absolute inset-x-0 top-[3px] h-[2px] -skew-y-12 bg-white" />
              </i>
              ponad skalę
            </span>
          )}
          {limit !== null && (
            <span>
              <i className="w-3.5 border-t-[1.5px] border-dashed border-[#71717a]" />
              limit
            </span>
          )}
        </span>
      </div>

      <div className="grid grid-cols-[248px_minmax(0,1fr)]">
        <div className="flex flex-col gap-3 border-r border-black/[.07] px-6 pt-4 pb-5">
          <dl className="m-0 flex flex-col">
            <div className={ROW}>
              <dt className="text-[#52525b]">Przychody</dt>
              <dd className={cn(AMOUNT, "text-[#2f5239]")}>
                {"+ "}
                <NumberTicker value={s.income} format={(v) => money(v, 0)} />
              </dd>
            </div>
            <div className={ROW}>
              <dt className="text-[#52525b]">Wydane</dt>
              <dd className={AMOUNT}>
                {/* Plus when refunds exceeded the expenses */}
                {s.spent < 0 ? "+ " : "− "}
                <NumberTicker value={s.spent} format={(v) => money(Math.abs(v))} />
              </dd>
            </div>
            <div className={ROW}>
              <dt className="text-[#52525b]">w tym stałe</dt>
              <dd className={AMOUNT}>
                <NumberTicker value={s.fixedPaid} format={(v) => money(v)} />
              </dd>
            </div>
            {s.trips !== 0 && (
              <div className={ROW}>
                <dt className="text-[#52525b]">w tym podróże</dt>
                <dd className={AMOUNT}>
                  <NumberTicker value={s.trips} format={(v) => money(v)} />
                </dd>
              </div>
            )}
            {s.fromSavings !== 0 && (
              <div className={ROW}>
                <dt className="text-[#52525b]" title="Pieniądze odłożone wcześniej, więc nie zmniejszają kwoty do wydania">
                  Z oszczędności
                </dt>
                <dd className={AMOUNT}>
                  {s.fromSavings < 0 ? "− " : "+ "}
                  <NumberTicker value={s.fromSavings} format={(v) => money(Math.abs(v), 0)} />
                </dd>
              </div>
            )}
            <div className="mt-1 flex flex-col items-start gap-0.5 border-t border-[#18181b] pt-2.5 pb-1.5">
              <dt className="text-[13px] leading-[18px] font-semibold">{s.past ? "Zostało" : "Zostało do wydania"}</dt>
              <dd className="m-0 text-[28px] leading-[34px] font-semibold tracking-[-.02em] whitespace-nowrap">
                <NumberTicker value={s.left} format={(v) => money(v)} />
              </dd>
            </div>
          </dl>
          {/* Without the pace badge, room for the "dziś" caption under the bar */}
          <div className={cn(s.pace === null && "pb-2")}>
            <div className="mb-1.5 flex justify-between text-xs leading-4 text-muted-foreground">
              <span>Wydane z przychodów</span>
              <b className="font-mono font-medium text-[#18181b]">{ofIncome === null ? "—" : `${ofIncome}%`}</b>
            </div>
            <div aria-hidden="true" className="relative h-2 rounded-full bg-black/[.06]">
              <span
                className={cn("absolute inset-y-0 left-0 rounded-full bg-[#3f7350] transition-[width] duration-600", EASING)}
                style={{ width: `${Math.min(100, ofIncome ?? 0)}%` }}
              />
              {!s.past && (
                <span className="absolute -inset-y-1 w-0.5 rounded-[2px] bg-[#18181b]" style={{ left: `${(s.day / s.days) * 100}%` }}>
                  <em className="absolute top-3.5 -left-2.5 font-mono text-[11px] leading-5 not-italic">dziś</em>
                </span>
              )}
            </div>
            {s.pace !== null && (
              <span
                className={cn(
                  "flex items-center gap-1.5 rounded-md border px-2 py-[5px] text-xs leading-[18px] font-medium",
                  // Room for "dziś" under the bar; a closed month does not have it
                  s.past ? "mt-3.5" : "mt-7",
                  s.pace >= 0 ? "border-[#d5e6da] bg-[#eef5f0] text-[#2f5239]" : "border-[#f3d6bd] bg-[#fdf1e7] text-[#9a4b12]",
                )}
              >
                <Activity aria-hidden="true" className="size-[13px] flex-none" />
                {`${money(Math.abs(s.pace), 0)} ${paceText}`}
              </span>
            )}
          </div>
        </div>

        <div className="flex min-w-0 flex-col px-6 py-4">
          <div
            role="img"
            aria-label={`Wydatki dziennie: ${dayList || "brak"}.${limit === null ? "" : ` Limit dzienny bez stałych: ${money(limit, 0)}.`}`}
            className="relative mt-2 grid min-h-[200px] flex-1 gap-[3px]"
            style={{ gridTemplateColumns: `repeat(${s.days}, minmax(0, 1fr))` }}
            onMouseLeave={() => setHovered(null)}
          >
            {limit !== null && (
              <span
                className={cn("pointer-events-none absolute inset-x-0 z-1 border-t-[1.5px] border-dashed border-[#a1a1aa] transition-[bottom] duration-400", EASING)}
                // 18 px under the bar for the day number
                style={{ bottom: `calc((100% - 18px) * ${(limit / scale).toFixed(4)} + 18px)` }}
              />
            )}
            {s.perDay.map((d) => {
              const isFuture = d.day > s.day;
              const isToday = !s.past && d.day === s.day;
              const over = limit !== null && d.free - d.noLimit > limit;
              const tripSpend = Math.max(0, d.trips);
              const below = Math.max(0, d.free) + d.fixed;
              const animationDelay = `${150 + (d.day - 1) * 15}ms`;
              return (
                <div key={d.day} className="flex h-full min-w-0 cursor-crosshair flex-col items-center gap-1.5" onMouseEnter={() => setHovered(d.day)}>
                  <span className="flex w-full flex-1 flex-col justify-end overflow-hidden rounded-[3px] bg-black/[.03]">
                    {tripSpend > 0 && (
                      <i
                        className={cn(BAR, "relative rounded-t-[3px] bg-[#0e7490]", below <= 0 && "rounded-b-[3px]")}
                        style={{ animationDelay, height: `${Math.max(2, (Math.min(tripSpend, scale - below) / scale) * 100)}%` }}
                      >
                        {/* Cut: the bar is higher than the chart */}
                        {isCut(d) && <b aria-hidden="true" className="absolute inset-x-0 top-2.5 h-[3px] -skew-y-12 bg-white" />}
                      </i>
                    )}
                    <i
                      className={cn(
                        BAR,
                        tripSpend > 0 ? d.fixed <= 0 && "rounded-b-[3px]" : d.fixed > 0 ? "rounded-t-[3px]" : "rounded-[3px]",
                        isFuture ? "bg-black/[.06]" : isToday ? "bg-[#1d3527]" : over ? "bg-[#e9a46b]" : "bg-[#3f7350]",
                      )}
                      style={{ animationDelay, height: `${isFuture ? 4 : (d.fixed > 0 || tripSpend > 0) && d.free <= 0 ? 0 : Math.max(2, (d.free / scale) * 100)}%` }}
                    />
                    <i
                      className={cn(BAR, "bg-[#e3c77a]", d.free > 0 || tripSpend > 0 ? "rounded-b-[3px]" : "rounded-[3px]")}
                      style={{ animationDelay, height: `${(d.fixed / scale) * 100}%` }}
                    />
                  </span>
                  <em className={cn("h-3 font-mono text-[11px] leading-5 whitespace-nowrap text-muted-foreground not-italic", isToday && "font-medium text-[#18181b]")}>
                    {isToday ? "dziś" : d.day === 1 || d.day % 5 === 0 ? d.day : ""}
                  </em>
                </div>
              );
            })}
            {day && (
              <div
                className="pointer-events-none absolute -top-1.5 z-3 -translate-x-1/2 rounded-md bg-[#18181b] px-3 py-2 text-xs leading-5 text-[#fafafa] shadow-[0_10px_15px_-3px_rgba(0,0,0,.1)]"
                style={{ width: tooltipWidth, left: `clamp(${tooltipWidth / 2}px, ${((day.day - 0.5) / s.days) * 100}%, calc(100% - ${tooltipWidth / 2}px))` }}
              >
                <b className="mb-1.5 block font-mono text-[11px] font-medium">
                  {`${day.day} ${monthGenitive} · ${day.day > s.day ? "przed Tobą" : money(dayTotal(day))}`}
                </b>
                {day.txs.map((t) => (
                  <div key={t.id} className="mt-[3px] flex justify-between gap-2.5">
                    <span className={cn("text-[#d4d4d8]", t.categoryId === travelId ? "min-w-0 break-words" : "truncate")}>{`${t.description}${t.renewal ? " (subskrypcja)" : t.categoryId === travelId ? " (podróż, poza limitem)" : ""}`}</span>
                    <b className="font-mono font-medium whitespace-nowrap">{money(-t.amount)}</b>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
