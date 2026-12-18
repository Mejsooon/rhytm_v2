"use client";

// "04 · Nawyki". The list comes ready from `todayHabits` (model.ts).
import Link from "next/link";
import { useState } from "react";
import { Check } from "lucide-react";

import type { IsoDate } from "@/components/controls/calendar-math";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { addDays, weekdayOf } from "@/features/calendar/view-range";
import { HabitQtyPopover } from "@/features/habits/habit-qty-popover";
import type { HabitQty } from "@/features/habits/load-habits";
import { archivedSince, lastSevenDays, scheduleOn, successRate30, type Checks, type Habit } from "@/features/habits/model";
import { describeSchedule } from "@/features/habits/text";
import { formatClockTime } from "@/lib/time/timezones";
import { cn } from "@/lib/utils";
import { CK } from "./day-flow";
import type { TodayHabit } from "./model";

const LETTERS = ["P", "W", "Ś", "C", "P", "S", "N"];
const TH = "h-10 px-2 text-[13px] font-medium text-[#18181b] first:pl-6 last:pr-6";
const TD = "px-2 py-2 first:pl-6 last:pr-6";

export function TodayHabits({
  habits,
  allHabits,
  checks,
  onToggle,
  onCreate,
  today,
  clock,
  num = "04",
  progress = [],
}: {
  habits: TodayHabit[];
  allHabits: Habit[];
  checks: Checks;
  // qty = the typed amount of a quantity habit
  onToggle: (habitId: string, qty?: number) => void;
  onCreate: () => void;
  today: IsoDate;
  clock: "24" | "12";
  num?: string;
  progress?: HabitQty[];
}) {
  const doneCount = habits.filter((h) => h.done).length;
  // Counts the check changes of this session: a new key starts the animation, 0 on the first render = no animation
  const [lastDone, setLastDone] = useState(() => Object.fromEntries(habits.map((h) => [h.id, h.done])));
  const [changeCounts, setChangeCounts] = useState<Record<string, number>>({});
  if (habits.some((h) => lastDone[h.id] !== undefined && lastDone[h.id] !== h.done) || habits.some((h) => lastDone[h.id] === undefined)) {
    const next = { ...changeCounts };
    for (const h of habits) if (lastDone[h.id] !== undefined && lastDone[h.id] !== h.done) next[h.id] = (next[h.id] ?? 0) + 1;
    setChangeCounts(next);
    setLastDone(Object.fromEntries(habits.map((h) => [h.id, h.done])));
  }
  const timeOf = (h: TodayHabit) => allHabits.find((x) => x.id === h.id)?.remindAt?.slice(0, 5) ?? null;
  const timeText = (t: string) => formatClockTime(Number(t.slice(0, 2)), Number(t.slice(3, 5)), clock);
  const remaining = habits.filter((h) => !h.done);
  const latest = remaining.map(timeOf).filter((t): t is string => t !== null).sort().at(-1);
  const statusText =
    habits.length === 0
      ? ""
      : remaining.length === 0
        ? " · komplet"
        : ` · ${remaining.length === 1 ? "został 1" : `zostały ${remaining.length}`}${latest ? ` do ${timeText(latest)}` : ""}`;
  const days = Array.from({ length: 7 }, (_, i) => addDays(today, i - 6));

  return (
    <section aria-labelledby="hb-t" className="min-w-0 rounded-[12px] border border-black/[.07] bg-white shadow-xs">
      <div className="flex items-center justify-between gap-3 border-b border-black/[.07] px-6 py-4">
        <span className="kk whitespace-nowrap" id="hb-t">
          :: {num} · <b>Nawyki</b> · dziś {doneCount}/{habits.length}
          {statusText}
        </span>
        <Link href="/nawyki" className="kk underline hover:text-[#18181b]">
          Wszystkie →
        </Link>
      </div>
      {habits.length === 0 && allHabits.some((h) => h.showOnToday && archivedSince(h, today) === null) ? (
        <p className="m-0 px-6 py-5 text-[13.5px] text-muted-foreground">
          <b className="block text-[15px] font-semibold text-foreground">Na dziś nic nie zostało</b>
          Cele tygodnia są spełnione albo dziś nie ma nic w planie.
        </p>
      ) : habits.length === 0 ? (
        <div className="flex flex-col items-start gap-1.5 px-6 py-5">
          <b className="text-[15px] font-semibold">Brak nawyków</b>
          <p className="m-0 max-w-[520px] text-[13.5px] text-muted-foreground">
            Codziennie albo w wybrane dni. Odhaczasz je tutaj, a serie liczą się same.
          </p>
          <div className="mt-1.5 flex gap-2">
            <Button variant="outline" onClick={onCreate}>
              Dodaj nawyk
            </Button>
            <Button asChild variant="ghost">
              <Link href="/nawyki">Zobacz przykłady</Link>
            </Button>
          </div>
        </div>
      ) : (
        <>
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead className={cn(TH, "w-[52px]")} />
                <TableHead className={TH}>Nawyk</TableHead>
                <TableHead className={cn(TH, "w-[172px] text-center")} aria-label="Ostatnie 7 dni">
                  <span className="mt-1 flex justify-center gap-1.5">
                    {days.map((d) => (
                      <i
                        key={d}
                        className={cn(
                          "w-4 text-center font-mono text-[11px] font-normal text-muted-foreground not-italic",
                          d === today && "font-semibold text-[#18181b]",
                        )}
                      >
                        {LETTERS[weekdayOf(d) - 1]}
                      </i>
                    ))}
                  </span>
                </TableHead>
                <TableHead className={cn(TH, "w-[84px] text-right")}>Seria</TableHead>
                <TableHead className={cn(TH, "w-[136px] text-right")}>Ostatnie 30 dni</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {habits.map((h) => {
                const full = allHabits.find((x) => x.id === h.id);
                const schedule = full ? scheduleOn(full, today) : null;
                const description = schedule ? describeSchedule(schedule) : "";
                const time = timeOf(h);
                const subtitle = time ? (h.done ? `${description} · ${timeText(time)}` : `do zrobienia · ${timeText(time)}`) : "cały dzień";
                // Today always comes from the list (an optimistic check), the previous 6 days from the checks
                const lastSeven = [...(full ? lastSevenDays(full, checks, today) : []).slice(0, 6).map((s) => s === "done"), h.done];
                const percent = full ? successRate30(full, checks, today) : null;
                const weak = percent !== null && percent < 70;
                const changeCount = changeCounts[h.id] ?? 0;
                const checkbox = (
                  <button
                    type="button"
                    className={CK}
                    aria-pressed={h.done}
                    aria-label={`${h.done ? "Odznacz" : "Odhacz"}: ${h.name}`}
                    onClick={h.goal ? undefined : () => onToggle(h.id)}
                  >
                    <Check
                      key={changeCount}
                      size={14}
                      aria-hidden="true"
                      className={cn(changeCount > 0 && h.done && "animate-[rh-pop_.35s_cubic-bezier(.34,1.56,.64,1)]")}
                    />
                  </button>
                );
                return (
                  <TableRow key={h.id} className="hover:bg-black/[.02]">
                    <TableCell className={cn(TD, "w-7")}>
                      {h.goal ? (
                        <HabitQtyPopover
                          habit={{ name: h.name, goalQty: h.goal.qty, goalUnit: h.goal.unit }}
                          qty={progress.find((p) => p.habitId === h.id && p.date === today)?.qty ?? 0}
                          done={h.done}
                          trigger={checkbox}
                          onSave={(amount) => onToggle(h.id, amount)}
                        />
                      ) : (
                        checkbox
                      )}
                    </TableCell>
                    <TableCell className={cn(TD, "text-[13px] font-medium")}>
                      {h.name}
                      <small className={cn("block text-xs font-normal text-muted-foreground", !h.done && time && "text-[#b45309]")}>
                        {subtitle}
                      </small>
                    </TableCell>
                    <TableCell className={cn(TD, "text-center")}>
                      <span
                        role="img"
                        aria-label={`${h.name}: ${lastSeven.filter(Boolean).length} z 7 dni`}
                        className="inline-flex gap-1.5"
                      >
                        {lastSeven.map((on, i) => (
                          <i
                            key={i === 6 ? `d${changeCount}` : i}
                            className={cn(
                              "size-4 rounded-[4px] transition-[background] duration-250",
                              i === 6 && changeCount > 0 && on && "animate-[rh-pop_.35s_cubic-bezier(.34,1.56,.64,1)_.05s]",
                              on ? "bg-[#3f7350]" : "bg-[#ececea]",
                              i === 6 && "shadow-[0_0_0_2px_#fff,0_0_0_3.5px_#18181b]",
                              i === 6 && !on && "bg-white shadow-[inset_0_0_0_1.5px_#e4e4e7,0_0_0_2px_#fff,0_0_0_3.5px_#18181b]",
                            )}
                          />
                        ))}
                      </span>
                    </TableCell>
                    <TableCell className={cn(TD, "text-right text-[13px] text-[#52525b]")}>
                      <b className="font-semibold text-[#18181b]">{h.streak.value}</b>{" "}
                      {h.streak.unit === "weeks" ? "tyg." : h.streak.value === 1 ? "dzień" : "dni"}
                    </TableCell>
                    <TableCell className={cn(TD, "text-right text-[13px]")}>
                      <span className="inline-flex items-center gap-2">
                        <span
                          role="progressbar"
                          aria-label={`${h.name}: ${percent ?? 0} procent w 30 dni`}
                          aria-valuemin={0}
                          aria-valuemax={100}
                          aria-valuenow={percent ?? 0}
                          className={cn("block h-1.5 w-14 overflow-hidden rounded-full bg-[rgba(63,115,80,.2)]", weak && "bg-[rgba(208,138,42,.2)]")}
                        >
                          <i className={cn("block h-full rounded-full bg-[#3f7350] transition-[width,background] duration-500 ease-[cubic-bezier(.16,1,.3,1)]", weak && "bg-[#d08a2a]")} style={{ width: `${percent ?? 0}%` }} />
                        </span>
                        <b
                          key={changeCount}
                          className={cn(
                            "inline-block min-w-[5ch] text-right font-semibold tabular-nums transition-colors",
                            weak && "text-[#b45309]",
                            changeCount > 0 && "animate-[rh-pc_.4s_cubic-bezier(.34,1.56,.64,1)]",
                          )}
                        >{percent === null ? "—" : `${percent}%`}</b>
                      </span>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
          <p className="m-0 border-t border-black/[.07] px-6 pt-3 pb-4 text-xs text-muted-foreground">
            Seria liczy dni z rzędu, w których nawyk był zrobiony. Kwadrat w obwódce to dziś.
          </p>
        </>
      )}
    </section>
  );
}
