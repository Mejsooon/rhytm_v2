"use client";

// „04 · Nawyki” wg CMTodayFlow (.hb, .ck, .wd, .d7, .pc; spec makiety §6): odhaczenie, nazwa z podpisem
// (harmonogram i godzina), ostatnie 7 dni z dzisiejszym kwadratem w obwódce, seria i skuteczność z 30 dni.
// Bez nawyków: pusty stan z CMEmptyToday; gdy są, ale nie na dziś albo z celem tygodnia już spełnionym: jedno zdanie. Lista przychodzi gotowa z `todayHabits` (model.ts).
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

// Litery dni (indeks 0 = pn)
const LITERY = ["P", "W", "Ś", "C", "P", "S", "N"];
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
  // qty = wpisana ilość nawyku ilościowego
  onToggle: (habitId: string, qty?: number) => void;
  onCreate: () => void;
  today: IsoDate;
  clock: "24" | "12";
  num?: string;
  progress?: HabitQty[];
}) {
  const odhaczone = habits.filter((h) => h.done).length;
  // Licznik zmian odhaczenia z tej sesji: nowy klucz uruchamia animację (pop znacznika i kwadratu, procent),
  // przy pierwszym renderze 0 = bez animacji (makieta: .ready)
  const [stan0, setStan0] = useState(() => Object.fromEntries(habits.map((h) => [h.id, h.done])));
  const [zmiany, setZmiany] = useState<Record<string, number>>({});
  if (habits.some((h) => stan0[h.id] !== undefined && stan0[h.id] !== h.done) || habits.some((h) => stan0[h.id] === undefined)) {
    const nowe = { ...zmiany };
    for (const h of habits) if (stan0[h.id] !== undefined && stan0[h.id] !== h.done) nowe[h.id] = (nowe[h.id] ?? 0) + 1;
    setZmiany(nowe);
    setStan0(Object.fromEntries(habits.map((h) => [h.id, h.done])));
  }
  const godzina = (h: TodayHabit) => allHabits.find((x) => x.id === h.id)?.remindAt?.slice(0, 5) ?? null;
  const pokaz = (t: string) => formatClockTime(Number(t.slice(0, 2)), Number(t.slice(3, 5)), clock);
  // „zostały 2 do 22:45”: najpóźniejsza godzina z nieodhaczonych
  const zostale = habits.filter((h) => !h.done);
  const ostatnia = zostale.map(godzina).filter((t): t is string => t !== null).sort().at(-1);
  const stan =
    habits.length === 0
      ? ""
      : zostale.length === 0
        ? " · komplet"
        : ` · ${zostale.length === 1 ? "został 1" : `zostały ${zostale.length}`}${ostatnia ? ` do ${pokaz(ostatnia)}` : ""}`;
  const dni = Array.from({ length: 7 }, (_, i) => addDays(today, i - 6));

  return (
    <section aria-labelledby="hb-t" className="min-w-0 rounded-[12px] border border-black/[.07] bg-white shadow-xs">
      <div className="flex items-center justify-between gap-3 border-b border-black/[.07] px-6 py-4">
        <span className="kk whitespace-nowrap" id="hb-t">
          :: {num} · <b>Nawyki</b> · dziś {odhaczone}/{habits.length}
          {stan}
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
                    {dni.map((d) => (
                      <i
                        key={d}
                        className={cn(
                          "w-4 text-center font-mono text-[11px] font-normal text-muted-foreground not-italic",
                          d === today && "font-semibold text-[#18181b]",
                        )}
                      >
                        {LITERY[weekdayOf(d) - 1]}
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
                const pelny = allHabits.find((x) => x.id === h.id);
                const wersja = pelny ? scheduleOn(pelny, today) : null;
                const opis = wersja ? describeSchedule(wersja) : "";
                const czas = godzina(h);
                const pod = czas ? (h.done ? `${opis} · ${pokaz(czas)}` : `do zrobienia · ${pokaz(czas)}`) : "cały dzień";
                // Dziś zawsze z listy (optymistyczne odhaczenie), poprzednie 6 dni z odhaczeń
                const siedem = [...(pelny ? lastSevenDays(pelny, checks, today) : []).slice(0, 6).map((s) => s === "done"), h.done];
                const procent = pelny ? successRate30(pelny, checks, today) : null;
                const slaby = procent !== null && procent < 70;
                const zm = zmiany[h.id] ?? 0;
                const kwadrat = (
                  <button
                    type="button"
                    className={CK}
                    aria-pressed={h.done}
                    aria-label={`${h.done ? "Odznacz" : "Odhacz"}: ${h.name}`}
                    onClick={h.goal ? undefined : () => onToggle(h.id)}
                  >
                    <Check
                      key={zm}
                      size={14}
                      aria-hidden="true"
                      className={cn(zm > 0 && h.done && "animate-[rh-pop_.35s_cubic-bezier(.34,1.56,.64,1)]")}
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
                          trigger={kwadrat}
                          onSave={(ile) => onToggle(h.id, ile)}
                        />
                      ) : (
                        kwadrat
                      )}
                    </TableCell>
                    <TableCell className={cn(TD, "text-[13px] font-medium")}>
                      {h.name}
                      <small className={cn("block text-xs font-normal text-muted-foreground", !h.done && czas && "text-[#b45309]")}>
                        {pod}
                      </small>
                    </TableCell>
                    <TableCell className={cn(TD, "text-center")}>
                      <span
                        role="img"
                        aria-label={`${h.name}: ${siedem.filter(Boolean).length} z 7 dni`}
                        className="inline-flex gap-1.5"
                      >
                        {siedem.map((on, i) => (
                          <i
                            key={i === 6 ? `d${zm}` : i}
                            className={cn(
                              "size-4 rounded-[4px] transition-[background] duration-250",
                              i === 6 && zm > 0 && on && "animate-[rh-pop_.35s_cubic-bezier(.34,1.56,.64,1)_.05s]",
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
                          aria-label={`${h.name}: ${procent ?? 0} procent w 30 dni`}
                          aria-valuemin={0}
                          aria-valuemax={100}
                          aria-valuenow={procent ?? 0}
                          className={cn("block h-1.5 w-14 overflow-hidden rounded-full bg-[rgba(63,115,80,.2)]", slaby && "bg-[rgba(208,138,42,.2)]")}
                        >
                          <i className={cn("block h-full rounded-full bg-[#3f7350] transition-[width,background] duration-500 ease-[cubic-bezier(.16,1,.3,1)]", slaby && "bg-[#d08a2a]")} style={{ width: `${procent ?? 0}%` }} />
                        </span>
                        <b
                          key={zm}
                          className={cn(
                            "inline-block min-w-[5ch] text-right font-semibold tabular-nums transition-colors",
                            slaby && "text-[#b45309]",
                            zm > 0 && "animate-[rh-pc_.4s_cubic-bezier(.34,1.56,.64,1)]",
                          )}
                        >{procent === null ? "—" : `${procent}%`}</b>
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
