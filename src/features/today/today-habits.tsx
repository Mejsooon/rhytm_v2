// „Nawyki na dziś” wg NWToday: karta z chipami (aria-pressed), maksymalnie 5 i „Więcej”, podpis
// „3 z 5 zrobione · Woda 2 l: seria 12 dni”. Bez nawyków na dziś: „Brak nawyków” i „Dodaj nawyk”.
// Lista przychodzi gotowa z `todayHabits` (model.ts).
import { Fragment, useState } from "react";
import Link from "next/link";
import { Check } from "lucide-react";

import { Button } from "@/components/controls";
import type { IsoDate } from "@/components/controls/calendar-math";
import { HabitQtyPopover } from "@/features/habits/habit-qty-popover";
import { cn } from "@/lib/utils";

import type { TodayHabit } from "./model";

const LIMIT = 5;

function seria(h: TodayHabit): string {
  const n = h.streak.value;
  const jednostka = h.streak.unit === "days" ? (n === 1 ? "dzień" : "dni") : "tyg.";
  return `${h.name}: seria ${n} ${jednostka}`;
}

export function TodayHabits({
  habits,
  onToggle,
  onCreate,
  today,
  progress = [],
}: {
  habits: TodayHabit[];
  onToggle: (habitId: string) => void;
  onCreate: () => void;
  today?: IsoDate;
  progress?: Array<{ habitId: string; qty: number }>;
}) {
  const [wszystkie, setWszystkie] = useState(false);
  const odhaczone = habits.filter((h) => h.done).length;
  const widoczne = wszystkie ? habits : habits.slice(0, LIMIT);
  // Najdłuższa passa (tygodnie liczą się jako 7 dni)
  const najlepszy = habits
    .filter((h) => h.streak.value >= 1)
    .sort((a, b) => b.streak.value * (b.streak.unit === "weeks" ? 7 : 1) - a.streak.value * (a.streak.unit === "weeks" ? 7 : 1))[0];

  return (
    <section aria-labelledby="nawyki-na-dzis" className="min-w-0 rounded-lg border border-border bg-white">
      <div className="flex items-center justify-between gap-3 px-5 pt-4">
        <h2 id="nawyki-na-dzis" className="m-0 text-[15px] font-semibold">Nawyki na dziś</h2>
        <Link href="/nawyki" className="text-sm text-[#52525b] no-underline hover:text-foreground hover:underline">
          Wszystkie
        </Link>
      </div>
      {habits.length === 0 ? (
        <div className="flex flex-col items-start gap-2.5 px-5 pt-4 pb-5">
          <div>
            <b className="font-medium">Brak nawyków</b>
            <p className="m-0 mt-1 text-muted-foreground">Codziennie albo w wybrane dni tygodnia.</p>
          </div>
          <Button variant="secondary" onClick={onCreate}>Dodaj nawyk</Button>
        </div>
      ) : (
        <>
          <div className="flex flex-wrap gap-2 px-5 pt-4 pb-2">
            {widoczne.map((h) => {
              const chip = (
                <button
                  type="button"
                  aria-pressed={h.done}
                  onClick={h.goal ? undefined : () => onToggle(h.id)}
                  className={cn(
                    "inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 text-[13px] font-medium outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring focus-visible:outline-solid",
                    h.done
                      ? "border-brand-border bg-brand-soft text-brand-foreground"
                      : "border-black/10 bg-white text-foreground hover:bg-subtle",
                  )}
                >
                  <span
                    aria-hidden="true"
                    className={cn(
                      "grid size-4 place-items-center rounded-[5px]",
                      h.done ? "bg-brand text-white" : "border-[1.5px] border-field-border text-transparent",
                    )}
                  >
                    <Check size={10} strokeWidth={3.5} />
                  </span>
                  {h.name}
                </button>
              );
              return h.goal && today ? (
                <HabitQtyPopover
                  key={h.id}
                  habit={{ id: h.id, name: h.name, goalQty: h.goal.qty, goalUnit: h.goal.unit }}
                  date={today}
                  qty={progress.find((p) => p.habitId === h.id)?.qty ?? 0}
                  done={h.done}
                  trigger={chip}
                />
              ) : (
                <Fragment key={h.id}>{chip}</Fragment>
              );
            })}
            {habits.length > LIMIT && (
              <button
                type="button"
                aria-expanded={wszystkie}
                onClick={() => setWszystkie((w) => !w)}
                className="inline-flex h-7 cursor-pointer items-center rounded-lg border border-transparent bg-transparent px-2.5 text-[13px] font-medium text-[#52525b] outline-none hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring focus-visible:outline-solid"
              >
                {wszystkie ? "Mniej" : `Więcej (${habits.length - LIMIT})`}
              </button>
            )}
          </div>
          <p data-testid="licznik-nawykow" className="m-0 px-5 pt-1 pb-[18px] text-xs text-muted-foreground tabular-nums">
            {`${odhaczone} z ${habits.length} zrobione`}
            {najlepszy ? ` · ${seria(najlepszy)}` : ""}
          </p>
        </>
      )}
    </section>
  );
}
