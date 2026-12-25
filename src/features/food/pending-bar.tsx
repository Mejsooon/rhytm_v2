"use client";

// The "Wczoraj" bar (CMNutritionPending): yesterday's meals not ticked off. Older days are confirmed in the Plan.
import Link from "next/link";

import { Button } from "@/components/ui/button";
import { WEEKDAYS } from "@/features/calendar/pl";
import { addDays, weekdayOf } from "@/features/calendar/view-range";
import { dm } from "@/features/projects/model";
import { plPlural } from "@/features/sport/model";
import { cn } from "@/lib/utils";
import { PANEL, ENTRANCE } from "./food-ui";
import { fmt } from "./format";
import { dayTotals, entryValue, mealOf, weekDays, type EntryOp, type FoodData, type FoodIndex } from "./model";

const BUTTON = "border-black/10 bg-white text-[13.5px] hover:bg-[#f6f6f6]";

export function PendingBar({ data, index, save }: { data: FoodData; index: FoodIndex; save: (ops: EntryOp[], text: string) => Promise<boolean> }) {
  const yesterday = addDays(data.today, -1);
  const { pending, pendingKcal } = dayTotals(data.entries, yesterday, data.today, index);
  if (!pending.length) return null;
  const entryRows = [...pending].sort((a, b) => mealOf(a.meal).startMin - mealOf(b.meal).startMin || a.position - b.position);
  // On the first day of the week yesterday is in the previous one
  const plan = weekDays(data.today, data.weekStart, 0).includes(yesterday) ? "/odzywianie/plan" : "/odzywianie/plan?tydzien=-1";

  return (
    <section aria-labelledby="nd-yesterday" className={cn(PANEL, "mb-4 overflow-hidden border-[#e8c9ae]", ENTRANCE)}>
      <div className="flex items-center justify-between gap-4 bg-[#fffaf5] px-6 py-3.5">
        <div className="flex flex-col gap-0.5">
          <b id="nd-yesterday" className="text-[15px] leading-5 font-medium">
            {`Wczoraj ${plPlural(entryRows.length, "posiłek czeka", "posiłki czekają", "posiłków czeka")} na potwierdzenie`}
          </b>
          <span className="text-[13px] leading-[18px] text-[#52525b]">
            {`${WEEKDAYS[weekdayOf(yesterday)].toLowerCase()}, ${dm(yesterday)} · było coś innego? `}
            <Link href={plan} className="rounded-sm text-inherit underline underline-offset-2 outline-none focus-visible:shadow-focus">
              Popraw w Planie
            </Link>
          </span>
        </div>
        {entryRows.length > 1 && (
          <Button
            variant="outline"
            size="sm"
            className={BUTTON}
            onClick={() =>
              void save(
                entryRows.map((e) => ({ op: "status", id: e.id, status: "eaten" })),
                `Wczoraj: wszystkie zjedzone · +${fmt(pendingKcal)} kcal`,
              )
            }
          >
            Wszystkie zjedzone
          </Button>
        )}
      </div>
      <ul className="m-0 list-none p-0">
        {entryRows.map((e) => {
          const { name, kcal } = entryValue(e, index);
          return (
            <li key={e.id} className="grid min-h-12 grid-cols-[96px_minmax(0,1fr)_auto_auto] items-center gap-4 border-t border-black/[.07] px-6 py-1.5">
              <span className="kk-12">{mealOf(e.meal).label}</span>
              <b title={name} className="truncate font-medium">
                {name}
              </b>
              <span className="font-mono text-[12.5px] text-[#52525b] tabular-nums">{`${fmt(kcal)} kcal`}</span>
              <span className="inline-flex gap-1.5">
                <Button
                  variant="outline"
                  size="sm"
                  aria-label={`Zjedzone: ${name}`}
                  className={BUTTON}
                  onClick={() => void save([{ op: "status", id: e.id, status: "eaten" }], `„${name}” zjedzone wczoraj · +${fmt(kcal)} kcal`)}
                >
                  Zjedzone
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  aria-label={`Pominięte: ${name}`}
                  className="text-[13.5px] hover:bg-black/[.04]"
                  onClick={() => void save([{ op: "status", id: e.id, status: "skipped" }], `„${name}” pominięte wczoraj`)}
                >
                  Pominięte
                </Button>
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
