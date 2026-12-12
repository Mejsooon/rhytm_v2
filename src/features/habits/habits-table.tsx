"use client";

// „03 · Nawyki” (CMHabits .hist, .ht): zakładki, odhaczenie na dziś, 7 klikalnych dni, seria, skuteczność i menu wiersza.
import { useState } from "react";
import Link from "next/link";
import { Check, Ellipsis, Flame, Pin } from "lucide-react";

import type { IsoDate } from "@/components/controls/calendar-math";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { addDays } from "@/features/calendar/view-range";
import { dataKrotko } from "@/features/sport/week-model";
import { formatClockTime } from "@/lib/time/timezones";
import { cn } from "@/lib/utils";
import type { BlockSeries } from "./block-items";
import { dayState, HabitDayToggle } from "./habit-day-toggle";
import { HabitIcon } from "./habit-icon";
import type { HabitQty } from "./load-habits";
import { activeVersion, currentStreak, linkOn, scheduleOn, successRate30, type Checks, type Habit } from "./model";
import { dueToday } from "./overview-model";
import { describeSchedule, streakUnit } from "./text";
import type { DayValue } from "./use-habits-store";

const TH = "h-10 border-b border-[#f0f0f2] bg-[#fafafa] px-3 text-left text-xs font-medium whitespace-nowrap last:pr-6";
const TD = "h-14 border-b border-[#f4f4f5] px-3 py-2.5 align-middle group-last/w:border-b-0 last:pr-6";
// Kwadrat dnia: zrobione, niezrobione, nie w planie
const ZROBIONE = "bg-[#3f7350]";
const NIEZROBIONE = "bg-[#e3ede5] shadow-[inset_0_0_0_1px_rgba(47,82,57,.18)]";
const POZA = "bg-transparent shadow-[inset_0_0_0_1px_rgba(0,0,0,.12)]";
const FOKUS = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3f7350]";
const POZYCJA = "rounded-lg px-2 py-1.5 text-[13px] leading-5 font-medium text-foreground focus:bg-[#f4f4f5]";

type Zakladka = "all" | "today" | "left";

export function HabitsTable({
  habits,
  checks,
  progress,
  series,
  today,
  weekStart,
  clock,
  pop,
  onPopEnd,
  onChange,
  onNew,
  onEdit,
  onArchive,
  onDelete,
  onPin,
}: {
  habits: Habit[];
  checks: Checks;
  progress: HabitQty[];
  series: BlockSeries[];
  today: IsoDate;
  weekStart: "mon" | "sun";
  clock: "24" | "12";
  // Dzień nawyku zmieniony przed chwilą („nawyk|data”): jego kwadrat i pole odbijają się raz
  pop: string | null;
  onPopEnd: () => void;
  // `quiet` = dzisiejszy kwadrat, bez komunikatu
  onChange: (habit: Habit, date: IsoDate, value: DayValue, quiet: boolean) => void;
  onNew: () => void;
  onEdit: (habit: Habit) => void;
  onArchive: (habit: Habit) => void;
  onDelete: (habit: Habit) => void;
  onPin: (habit: Habit) => void;
}) {
  const [zakladka, setZakladka] = useState<Zakladka>("all");

  const naDzis = habits.filter((h) => dueToday(h, checks, today, weekStart));
  const zostale = naDzis.filter((h) => !checks.get(h.id)?.has(today));
  const zakladki: [Zakladka, string, Habit[]][] = [
    ["all", "Wszystkie", habits],
    ["today", "Na dziś", naDzis],
    ["left", "Do zrobienia", zostale],
  ];
  const widoczne = zakladki.find(([k]) => k === zakladka)![2];
  const dni = [6, 5, 4, 3, 2, 1, 0].map((n) => addDays(today, -n));

  return (
    <section aria-labelledby="naw-t" className="min-w-0 rounded-[12px] border border-black/[.07] bg-white shadow-xs">
      <Tabs
        value={zakladka}
        onValueChange={(v) => {
          setZakladka(v as Zakladka);
          // Wiersze wracające na ekran nie mogą odbić się drugi raz
          onPopEnd();
        }}
        className="gap-0"
      >
        <div className="flex min-h-14 flex-wrap items-center justify-between gap-x-3 gap-y-2 border-b border-black/[.07] px-6 py-2.5">
          <span id="naw-t" className="kk whitespace-nowrap">
            {`:: 03 · `}
            <b>Nawyki</b>
            {` · ${habits.length} · dziś `}
            <b className="text-[12.5px]">{`${naDzis.length - zostale.length} z ${naDzis.length}`}</b>
            {naDzis.length > 0 && (zostale.length ? ` · zostało ${zostale.length}` : " · komplet na dziś")}
          </span>
          <TabsList aria-label="Filtr nawyków" className="h-auto! gap-0.5 rounded-[9px] bg-[#f0f0f2]">
            {zakladki.map(([k, t, lista]) => (
              <TabsTrigger
                key={k}
                value={k}
                className="h-7 flex-none cursor-pointer rounded-[7px] border-0 px-2.5 py-0 text-[#52525b] data-[state=active]:shadow-[0_1px_2px_rgba(0,0,0,.08)]!"
              >
                {t}
                <span className="font-mono text-[12.5px] text-[#a1a1aa] tabular-nums">{lista.length}</span>
              </TabsTrigger>
            ))}
          </TabsList>
        </div>
        <TabsContent value={zakladka}>
          {widoczne.length === 0 ? (
            <div className="flex flex-col items-center gap-3 px-6 py-10 text-center text-[13px] text-[#52525b]">
              {habits.length === 0
                ? "Nie masz jeszcze nawyków."
                : naDzis.length === 0
                  ? "Na dziś nic nie jest zaplanowane."
                  : "Wszystko na dziś odhaczone."}
              {habits.length === 0 && (
                <Button size="sm" onClick={onNew}>
                  Dodaj pierwszy nawyk
                </Button>
              )}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-[13px] leading-[18px]">
                <thead>
                  <tr>
                    <th className={cn(TH, "w-[62px] pr-0 pl-6")}>Dziś</th>
                    <th className={TH}>Nawyk</th>
                    <th className={TH}>Ostatnie 7 dni</th>
                    {/* Stała szerokość: „dni” → „dzień” po odhaczeniu nie przesuwa kolumn */}
                    <th className={cn(TH, "w-[92px]")}>Seria</th>
                    <th className={TH}>Skuteczność 30 dni</th>
                    <th className={TH}>
                      <span className="sr-only">Akcje</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {widoczne.map((h) => {
                    const dzis = dayState(h, checks, progress, today, today);
                    const wersja = scheduleOn(h, today) ?? h.schedules[0];
                    const blok = series.find((s) => s.id === linkOn(h, today)?.blockId);
                    const opis = [
                      wersja && describeSchedule(wersja).replaceAll(", ", " · ").replace("codziennie", "Codziennie"),
                      blok?.title,
                      h.remindAt &&
                        `przypomnienie ${formatClockTime(Number(h.remindAt.slice(0, 2)), Number(h.remindAt.slice(3, 5)), clock)}`.replaceAll(" ", "\u00a0"),
                    ].filter(Boolean);
                    const seria = currentStreak(h, checks, today, weekStart);
                    const skutecznosc = successRate30(h, checks, today);
                    return (
                      <tr
                        key={h.id}
                        className={cn("group/w transition-colors duration-[120ms] hover:bg-[#fafafa]", !dzis.active && "bg-[#fcfcfc]")}
                      >
                        <td className={cn(TD, "pr-0 pl-6")}>
                          <HabitDayToggle
                            habit={h}
                            date={today}
                            state={dzis}
                            onChange={(v) => onChange(h, today, v, false)}
                            role="checkbox"
                            aria-checked={dzis.done}
                            aria-label={
                              dzis.text
                                ? `${h.name}: ${dzis.text}`
                                : dzis.active
                                  ? `${dzis.done ? "Cofnij odhaczenie" : "Odhacz dziś"}: ${h.name}`
                                  : `${h.name} — dziś nie w planie`
                            }
                            className={cn(
                              "grid size-[26px] cursor-pointer place-items-center rounded-[4px] border-[1.5px] p-0 transition-all duration-150",
                              FOKUS,
                              dzis.done
                                ? "border-[#3f7350] bg-[#3f7350] text-white"
                                : "border-[#c4c4cc] bg-white text-transparent hover:border-[#3f7350]",
                              !dzis.active && "cursor-not-allowed border-dashed opacity-35 hover:border-[#c4c4cc]",
                              dzis.done && pop === `${h.id}|${today}` && "[animation:rh-pop_.3s_cubic-bezier(.16,1,.3,1)]",
                            )}
                          >
                            <Check size={13} strokeWidth={3} aria-hidden="true" />
                          </HabitDayToggle>
                        </td>
                        <td className={TD}>
                          <span className="flex min-w-0 items-center gap-2.5">
                            <HabitIcon icon={h.icon} color={h.color} />
                            <span className="min-w-0">
                              <span className="flex flex-wrap items-center gap-x-2">
                                <Link
                                  href={`/nawyki/${h.id}`}
                                  className={cn("min-w-0 rounded-sm leading-5 font-medium break-words text-[#18181b] no-underline hover:underline", FOKUS)}
                                >
                                  {h.name}
                                </Link>
                                {!dueToday(h, checks, today, weekStart) && (
                                  <span className="inline-flex h-5 items-center rounded-[4px] bg-[#f4f4f5] px-[9px] text-xs font-medium text-[#52525b]">
                                    nie dziś
                                  </span>
                                )}
                                {h.pinned && <Pin size={12} role="img" aria-label="przypięty" className="text-[#a1a1aa]" />}
                              </span>
                              <span className="block text-xs leading-5 text-[#52525b]">{opis.join(" · ")}</span>
                            </span>
                          </span>
                        </td>
                        <td className={TD}>
                          <span role="group" aria-label={`${h.name}: ostatnie 7 dni`} className="flex gap-1">
                            {dni.map((d) => {
                              const stan = dayState(h, checks, progress, d, today);
                              const tekst = `${dataKrotko(d)}: ${
                                stan.done ? "zrobione" : stan.qty ? stan.text : stan.active ? "niezrobione" : "nie w planie"
                              }`;
                              return (
                                <HabitDayToggle
                                  key={d}
                                  habit={h}
                                  date={d}
                                  state={stan}
                                  onChange={(v) => onChange(h, d, v, d === today)}
                                  title={tekst}
                                  aria-label={tekst}
                                  aria-pressed={stan.done}
                                  onAnimationEnd={onPopEnd}
                                  className={cn(
                                    "size-4 rounded-[4px] border-0 p-0 [transition:scale_.12s,background-color_.25s,box-shadow_.25s]",
                                    stan.done ? ZROBIONE : stan.active ? NIEZROBIONE : POZA,
                                    stan.active ? "cursor-pointer hover:scale-[1.18]" : "cursor-default",
                                    d === today && "outline-2 outline-offset-1 outline-[#18181b]",
                                    FOKUS,
                                    stan.done && pop === `${h.id}|${d}` && "[animation:rh-pop_.35s_cubic-bezier(.34,1.56,.64,1)]",
                                  )}
                                />
                              );
                            })}
                          </span>
                        </td>
                        <td className={TD}>
                          <span className="inline-flex items-center gap-[5px] font-mono text-[12.5px] whitespace-nowrap">
                            {/* Tydzień serii „X razy w tygodniu” liczy się jak 7 dni */}
                            <Flame
                              size={14}
                              aria-hidden="true"
                              className={seria.value * (seria.unit === "weeks" ? 7 : 1) >= 7 ? "text-[#c2410c]" : "text-[#a1a1aa]"}
                            />
                            <b className="font-semibold">{seria.value}</b>
                            <span className="text-xs text-[#52525b]">{streakUnit(activeVersion(h, today)?.type, seria.value)}</span>
                          </span>
                        </td>
                        <td className={TD}>
                          <span className="flex items-center gap-2">
                            <span aria-hidden="true" className="h-1.5 w-20 flex-none overflow-hidden rounded-full bg-[#f0f0f2]">
                              <i
                                className={cn(
                                  "block h-full rounded-full transition-[width] duration-[600ms]",
                                  (skutecznosc ?? 0) >= 85 ? "bg-[#3f7350]" : (skutecznosc ?? 0) >= 65 ? "bg-[#93bb9e]" : "bg-[#e2c98a]",
                                )}
                                style={{ width: `${skutecznosc ?? 0}%` }}
                              />
                            </span>
                            <span className="font-mono text-[12.5px]">{skutecznosc === null ? "—" : `${skutecznosc}%`}</span>
                          </span>
                        </td>
                        <td className={cn(TD, "text-right")}>
                          {/* modal={false}: „Edytuj” otwiera okno, a menu modalne blokowałoby kliknięcia pod nim */}
                          <DropdownMenu modal={false}>
                            <DropdownMenuTrigger asChild>
                              <Button variant="ghost" size="icon-sm" aria-label={`Akcje: ${h.name}`}>
                                <Ellipsis aria-hidden="true" />
                              </Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent
                              align="end"
                              sideOffset={6}
                              className="flex w-[230px] flex-col gap-0.5 rounded-lg border-black/[.07] p-1.5 shadow-lg data-[state=open]:[animation:rh-mnin_.18s_cubic-bezier(.16,1,.3,1)_both]!"
                            >
                              <DropdownMenuItem asChild className={POZYCJA}>
                                <Link href={`/nawyki/${h.id}`}>Szczegóły i historia</Link>
                              </DropdownMenuItem>
                              <DropdownMenuItem className={POZYCJA} onSelect={() => onEdit(h)}>
                                Edytuj
                              </DropdownMenuItem>
                              <DropdownMenuItem className={POZYCJA} onSelect={() => onPin(h)}>
                                {h.pinned ? "Odepnij z paska bocznego" : "Przypnij w pasku bocznym"}
                              </DropdownMenuItem>
                              <DropdownMenuSeparator className="-mx-1.5 my-1 bg-[#f0f0f2]" />
                              <DropdownMenuItem className={POZYCJA} onSelect={() => onArchive(h)}>
                                Archiwizuj
                              </DropdownMenuItem>
                              <DropdownMenuItem className={cn(POZYCJA, "text-[#b42318] focus:text-[#b42318]")} onSelect={() => onDelete(h)}>
                                Usuń nawyk
                              </DropdownMenuItem>
                            </DropdownMenuContent>
                          </DropdownMenu>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </TabsContent>
      </Tabs>
      <div className="flex flex-wrap justify-between gap-2 border-t border-[#f0f0f2] px-6 py-2.5 font-mono text-[11px] leading-4 text-[#52525b]">
        <span className="inline-flex gap-3.5">
          {(
            [
              ["zrobione", ZROBIONE],
              ["niezrobione", NIEZROBIONE],
              ["nie w planie", POZA],
            ] as const
          ).map(([t, klasa]) => (
            <span key={t} className="inline-flex items-center gap-1.5">
              <i aria-hidden="true" className={cn("h-2.5 w-3 rounded-[3px]", klasa)} />
              {t}
            </span>
          ))}
        </span>
        <span>Kliknij dzień w „Ostatnie 7 dni”, żeby go zmienić.</span>
      </div>
    </section>
  );
}
