"use client";

// Pasek „Wczoraj” (CMNutritionPending): posiłki z wczoraj bez odhaczenia. Starsze dni potwierdza się w Planie.
import Link from "next/link";

import { Button } from "@/components/ui/button";
import { DNI_PELNE } from "@/features/calendar/pl";
import { addDays, weekdayOf } from "@/features/calendar/view-range";
import { dm } from "@/features/projects/model";
import { plPlural } from "@/features/sport/model";
import { cn } from "@/lib/utils";
import { fmt, PANEL, WEJSCIE } from "./food-ui";
import { dayTotals, entryValue, mealOf, weekDays, type EntryOp, type FoodData, type FoodIndex } from "./model";

const PRZYCISK = "border-black/10 bg-white text-[13.5px] hover:bg-[#f6f6f6]";

export function PendingBar({ data, index, save }: { data: FoodData; index: FoodIndex; save: (ops: EntryOp[], tekst: string) => Promise<boolean> }) {
  const wczoraj = addDays(data.today, -1);
  const { pending, pendingKcal } = dayTotals(data.entries, wczoraj, data.today, index);
  if (!pending.length) return null;
  const pozycje = [...pending].sort((a, b) => mealOf(a.meal).startMin - mealOf(b.meal).startMin || a.position - b.position);
  // W pierwszym dniu tygodnia wczoraj leży w poprzednim
  const plan = weekDays(data.today, data.weekStart, 0).includes(wczoraj) ? "/odzywianie/plan" : "/odzywianie/plan?tydzien=-1";

  return (
    <section aria-labelledby="nd-wczoraj" className={cn(PANEL, "mb-4 overflow-hidden border-[#e8c9ae]", WEJSCIE)}>
      <div className="flex items-center justify-between gap-4 bg-[#fffaf5] px-6 py-3.5">
        <div className="flex flex-col gap-0.5">
          <b id="nd-wczoraj" className="text-[15px] leading-5 font-medium">
            {`Wczoraj ${plPlural(pozycje.length, "posiłek czeka", "posiłki czekają", "posiłków czeka")} na potwierdzenie`}
          </b>
          <span className="text-[13px] leading-[18px] text-[#52525b]">
            {`${DNI_PELNE[weekdayOf(wczoraj)].toLowerCase()}, ${dm(wczoraj)} · było coś innego? `}
            <Link href={plan} className="rounded-sm text-inherit underline underline-offset-2 outline-none focus-visible:shadow-focus">
              Popraw w Planie
            </Link>
          </span>
        </div>
        {pozycje.length > 1 && (
          <Button
            variant="outline"
            size="sm"
            className={PRZYCISK}
            onClick={() =>
              void save(
                pozycje.map((e) => ({ op: "status", id: e.id, status: "eaten" })),
                `Wczoraj: wszystkie zjedzone · +${fmt(pendingKcal)} kcal`,
              )
            }
          >
            Wszystkie zjedzone
          </Button>
        )}
      </div>
      <ul className="m-0 list-none p-0">
        {pozycje.map((e) => {
          const { name, kcal } = entryValue(e, index);
          return (
            <li key={e.id} className="grid min-h-12 grid-cols-[96px_minmax(0,1fr)_auto_auto] items-center gap-4 border-t border-black/[.07] px-6 py-1.5">
              <span className="kk">{mealOf(e.meal).label}</span>
              <b title={name} className="truncate font-medium">
                {name}
              </b>
              <span className="font-mono text-[12.5px] text-[#52525b] tabular-nums">{`${fmt(kcal)} kcal`}</span>
              <span className="inline-flex gap-1.5">
                <Button
                  variant="outline"
                  size="sm"
                  aria-label={`Zjedzone: ${name}`}
                  className={PRZYCISK}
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
