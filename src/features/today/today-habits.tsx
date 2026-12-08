// „Nawyki na dziś” wg CMToday (.tbl, .chk, .dots, .bar): tabela z kwadratem do odhaczenia, ostatnimi 7 dniami,
// serią i skutecznością z 30 dni. Bez nawyków na dziś pusty stan z CMEmptyToday.
// Lista przychodzi gotowa z `todayHabits` (model.ts); kropki i skuteczność liczymy z pełnych nawyków i odhaczeń.
import { useId } from "react";
import Link from "next/link";
import { Check, Flame, ListChecks } from "lucide-react";

import { Button } from "@/components/controls";
import type { IsoDate } from "@/components/controls/calendar-math";
import { HabitQtyPopover } from "@/features/habits/habit-qty-popover";
import { lastSevenDays, scheduleOn, successRate30, type Checks, type Habit } from "@/features/habits/model";
import { describeSchedule } from "@/features/habits/text";
import { cn } from "@/lib/utils";

import type { TodayHabit } from "./model";

export function TodayHabits({
  habits,
  allHabits,
  checks,
  onToggle,
  onCreate,
  today,
  progress = [],
}: {
  habits: TodayHabit[];
  allHabits: Habit[];
  checks: Checks;
  onToggle: (habitId: string) => void;
  onCreate: () => void;
  today: IsoDate;
  progress?: Array<{ habitId: string; qty: number }>;
}) {
  const id = useId();
  const odhaczone = habits.filter((h) => h.done).length;

  return (
    <section
      aria-labelledby={id}
      className="min-w-0 rounded-[14px] border border-[#ececef] bg-white shadow-[0_1px_2px_rgba(16,24,40,.04)] motion-safe:animate-[rh-rise_.6s_cubic-bezier(.16,1,.3,1)_both]"
      style={{ animationDelay: "320ms" }}
    >
      <div className="flex items-center justify-between gap-2 px-[18px] pt-4">
        <div className="flex items-center">
          <h2 id={id} className="m-0 text-[15px] leading-5 font-semibold">
            Nawyki na dziś
          </h2>
          {habits.length > 0 && (
            <span data-testid="licznik-nawykow" className="ml-1.5 inline-flex h-5 min-w-5 items-center justify-center rounded-[6px] bg-[#f4f4f5] px-1.5 text-xs font-medium whitespace-nowrap text-[#52525b] tabular-nums">
              {`${odhaczone}/${habits.length}`}
            </span>
          )}
        </div>
        {habits.length > 0 && (
          <Link href="/nawyki" className="text-[13px] leading-[18px] font-medium text-brand-foreground no-underline hover:underline">
            Wszystkie
          </Link>
        )}
      </div>
      {habits.length === 0 ? (
        <div className="flex flex-col items-center gap-1 px-6 pt-7 pb-[30px] text-center">
          <span aria-hidden="true" className="grid size-10 place-items-center rounded-[10px] bg-[#f4f4f5] text-[#52525b]">
            <ListChecks size={20} />
          </span>
          <b className="mt-1.5 text-[15px] font-semibold">Brak nawyków</b>
          <span className="text-[13px] leading-[18px] text-[#52525b]">
            Codziennie albo w wybrane dni. Odhaczasz je tutaj, a serie liczą się same.
          </span>
          <div className="mt-1.5 flex flex-wrap items-center justify-center gap-2">
            <Button variant="primary" size="sm" onClick={onCreate}>
              Dodaj nawyk
            </Button>
            <Button asChild variant="secondary" size="sm">
              <Link href="/nawyki">Zobacz przykłady</Link>
            </Button>
          </div>
        </div>
      ) : (
        <div className="overflow-x-auto px-1.5 pt-1.5 pb-2">
          <table className="w-full border-collapse">
            <thead>
              <tr>
                {["Nawyk", "Ostatnie 7 dni", "Seria", "Skuteczność"].map((t) => (
                  <th
                    key={t}
                    className={cn(
                      "border-b border-[#f0f0f2] px-2 py-2.5 text-left text-xs font-medium whitespace-nowrap text-[#71717a]",
                      t === "Skuteczność" && "text-right",
                    )}
                  >
                    {t}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {habits.map((h) => {
                const pelny = allHabits.find((x) => x.id === h.id);
                const wersja = pelny ? scheduleOn(pelny, today) : null;
                const siedem = pelny ? lastSevenDays(pelny, checks, today) : [];
                // Dziś zawsze z listy (optymistyczne odhaczenie), poprzednie 6 dni z odhaczeń
                const kropki = [...siedem.slice(0, 6).map((s) => s === "done"), h.done];
                const procent = pelny ? successRate30(pelny, checks, today) : null;
                const dobry = procent === null || procent >= 70;
                const td = "border-b border-[#f4f4f5] px-2 py-2.5 align-middle whitespace-nowrap group-last:border-b-0 group-hover:bg-[#fafafa]";
                // Obrys niezaznaczonego: field-border zamiast #c4c4cc z makiety (kontrast 3:1, tokens.test.ts)
                const kwadrat = (
                  <button
                    type="button"
                    aria-pressed={h.done}
                    aria-label={`${h.done ? "Odznacz" : "Odhacz"} nawyk: ${h.name}`}
                    onClick={h.goal ? undefined : () => onToggle(h.id)}
                    className={cn(
                      "grid size-5 flex-none cursor-pointer place-items-center rounded-[6px] border-[1.5px] p-0 outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring focus-visible:outline-solid",
                      h.done ? "border-[#3f7350] bg-[#3f7350] text-white" : "border-field-border bg-white text-transparent",
                    )}
                  >
                    <Check size={12} strokeWidth={3} aria-hidden="true" />
                  </button>
                );
                return (
                  <tr key={h.id} className="group">
                    <td className={td}>
                      <div className="flex min-w-0 items-center gap-2.5">
                        {h.goal ? (
                          <HabitQtyPopover
                            habit={{ id: h.id, name: h.name, goalQty: h.goal.qty, goalUnit: h.goal.unit }}
                            date={today}
                            qty={progress.find((p) => p.habitId === h.id)?.qty ?? 0}
                            done={h.done}
                            trigger={kwadrat}
                          />
                        ) : (
                          kwadrat
                        )}
                        <span className="min-w-0">
                          <b className="block font-medium text-[#18181b]">{h.name}</b>
                          {wersja && <span className="block text-xs text-[#71717a]">{describeSchedule(wersja)}</span>}
                        </span>
                      </div>
                    </td>
                    <td className={td}>
                      <span
                        role="img"
                        aria-label={`${h.name}: ${kropki.filter(Boolean).length} z 7 dni`}
                        className="flex gap-1"
                      >
                        {kropki.map((on, i) => (
                          <i
                            key={i}
                            className={cn(
                              "size-2.5 rounded-[3px]",
                              on ? "bg-[#7fae8c]" : "bg-[#ececef]",
                              i === 6 && "shadow-[inset_0_0_0_1.5px_#18181b]",
                            )}
                          />
                        ))}
                      </span>
                    </td>
                    <td className={td}>
                      <span data-testid="seria" className="inline-flex items-center gap-1 text-[#3f3f46] tabular-nums">
                        <Flame size={13} color="#c2410c" aria-hidden="true" />
                        {h.streak.unit === "weeks" ? `${h.streak.value} tyg.` : h.streak.value}
                      </span>
                    </td>
                    <td className={cn(td, "text-right")}>
                      <div className="flex items-center justify-end gap-2">
                        <b className="font-medium tabular-nums" style={{ color: dobry ? "#18181b" : "#b42318" }}>
                          {procent === null ? "—" : `${procent}%`}
                        </b>
                        <span className="block h-1.5 w-12 flex-none overflow-hidden rounded-full bg-[#f0f0f2]">
                          <i
                            className="block h-full rounded-full motion-safe:transition-[width] motion-safe:duration-[900ms] motion-safe:ease-[cubic-bezier(.16,1,.3,1)]"
                            style={{ width: `${procent ?? 0}%`, background: dobry ? "#3f7350" : "#c2410c" }}
                          />
                        </span>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
