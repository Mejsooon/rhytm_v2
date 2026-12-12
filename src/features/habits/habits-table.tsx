"use client";

// Tabela „Nawyki” (NWHabits): przycisk na dziś, harmonogram, ostatnie 7 dni, seria, skuteczność, przypomnienie, menu
import { useState } from "react";
import Link from "next/link";
import { Check, Ellipsis } from "lucide-react";

import { ActionPopover, Button, MENU_ITEM, MENU_ITEM_DANGER } from "@/components/controls";
import type { IsoDate } from "@/components/controls/calendar-math";
import { cn } from "@/lib/utils";
import { formatQty, HabitQtyPopover } from "./habit-qty-popover";
import {
  canCheck,
  currentStreak,
  habitColor,
  habitInitials,
  lastSevenDays,
  scheduleOn,
  successRate30,
  weekProgress,
  type Checks,
  type Habit,
  type WeekDayState,
} from "./model";
import type { HabitQty } from "./load-habits";
import { describeSchedule, streakLabel } from "./text";

const KWADRAT: Record<WeekDayState, string> = {
  done: "bg-[#3f7350]",
  missed: "bg-[#e3ede5]",
  future: "bg-[#e3ede5]",
  off: "bg-transparent shadow-[inset_0_0_0_1px_rgba(0,0,0,.12)]",
};

export function HabitsTable({
  habits,
  checks,
  progress = [],
  today,
  weekStart,
  onToggle,
  onEdit,
  onArchive,
  onDelete,
  onPin,
}: {
  habits: Habit[];
  checks: Checks;
  progress?: HabitQty[];
  today: IsoDate;
  weekStart: "mon" | "sun";
  onToggle: (habitId: string, date: IsoDate) => void;
  onEdit: (habitId: string) => void;
  onArchive: (habit: Habit) => void;
  onDelete: (habit: Habit) => void;
  onPin: (habit: Habit) => void;
}) {
  const [menu, setMenu] = useState<string | null>(null);

  return (
    <div className="overflow-x-auto rounded-lg border border-border bg-white">
      <table className="w-full border-collapse text-sm">
        <thead>
          <tr className="border-b border-border text-left text-xs font-medium text-muted-foreground">
            <th className="h-[42px] w-12 bg-subtle px-3 py-2.5"><span className="sr-only">Dziś</span></th>
            <th className="h-[42px] bg-subtle px-3 py-2.5">Nawyk</th>
            <th className="h-[42px] bg-subtle px-3 py-2.5">Harmonogram</th>
            <th className="h-[42px] bg-subtle px-3 py-2.5">Ostatnie 7 dni</th>
            <th className="h-[42px] bg-subtle px-3 py-2.5 text-right">Seria</th>
            <th className="h-[42px] bg-subtle px-3 py-2.5">Skuteczność 30 dni</th>
            <th className="h-[42px] bg-subtle px-3 py-2.5">Przypomnienie</th>
            <th className="h-[42px] w-10 bg-subtle px-3 py-2.5"><span className="sr-only">Akcje</span></th>
          </tr>
        </thead>
        <tbody>
          {habits.map((habit) => {
            const kolor = habitColor(habit.name);
            const wersja = scheduleOn(habit, today) ?? habit.schedules[0];
            const dziennie = wersja?.type === "daily";
            const siedem = lastSevenDays(habit, checks, today);
            const seria = currentStreak(habit, checks, today, weekStart);
            const skutecznosc = successRate30(habit, checks, today);
            const postep = weekProgress(habit, checks, today, weekStart);
            const odhaczoneDzis = checks.get(habit.id)?.has(today) ?? false;
            const aktywny = canCheck(habit, today, today) || odhaczoneDzis;
            const ilosc =
              habit.goalQty && habit.goalUnit
                ? { id: habit.id, name: habit.name, goalQty: habit.goalQty, goalUnit: habit.goalUnit }
                : null;
            const postepDzis = progress.find((p) => p.habitId === habit.id && p.date === today)?.qty ?? 0;

            const przycisk = (
              <button
                type="button"
                aria-label={
                  ilosc
                    ? `${habit.name}: ${formatQty(odhaczoneDzis ? ilosc.goalQty : postepDzis)} z ${formatQty(ilosc.goalQty)} ${ilosc.goalUnit}`
                    : !aktywny
                      ? `${habit.name}, dziś nie w planie`
                      : odhaczoneDzis
                        ? `Cofnij odhaczenie: ${habit.name}`
                        : `Odhacz dziś: ${habit.name}`
                }
                aria-pressed={odhaczoneDzis}
                disabled={!aktywny}
                onClick={ilosc ? undefined : () => onToggle(habit.id, today)}
                className={cn(
                  "grid size-6 cursor-pointer place-items-center rounded-[7px] border-[1.5px] p-0 outline-none focus-visible:shadow-focus disabled:cursor-not-allowed disabled:border-dashed disabled:opacity-60",
                  odhaczoneDzis
                    ? "border-[#3f7350] bg-[#3f7350] text-white"
                    : "border-black/[.42] bg-white text-transparent",
                )}
              >
                <Check size={12} strokeWidth={3.5} aria-hidden="true" />
              </button>
            );

            return (
              // Nawyk spoza dzisiejszego planu (przycisk zablokowany) na szarym tle, jak tr.off w makiecie
              <tr key={habit.id} className={cn("border-b border-black/[.06] last:border-b-0", !aktywny && "bg-[#fafafa]")}>
                <td className="h-12 px-3 py-2.5">
                  {ilosc ? (
                    <HabitQtyPopover habit={ilosc} date={today} qty={postepDzis} done={odhaczoneDzis} trigger={przycisk} />
                  ) : (
                    przycisk
                  )}
                </td>
                <td className="h-12 max-w-[260px] px-3 py-2.5">
                  <Link
                    href={`/nawyki/${habit.id}`}
                    className={cn(
                      "inline-flex max-w-full items-center gap-2.5 font-medium no-underline outline-none hover:text-black focus-visible:rounded-sm focus-visible:shadow-focus",
                      aktywny ? "text-foreground" : "text-[#52525b]",
                    )}
                  >
                    <span
                      aria-hidden="true"
                      className="grid size-7 flex-none place-items-center rounded-lg text-xs font-semibold"
                      style={{ background: kolor.bg, color: kolor.fg }}
                    >
                      {habitInitials(habit.name)}
                    </span>
                    <span className="truncate">{habit.name}</span>
                  </Link>
                </td>
                <td className="h-12 px-3 py-2.5">
                  {wersja && (
                    <span
                      className={cn(
                        "inline-flex h-5 items-center rounded-md px-1.5 text-xs font-medium whitespace-nowrap",
                        dziennie ? "bg-subtle text-[#52525b]" : "bg-[#f1f6f2] text-[#2f5239]",
                      )}
                    >
                      {describeSchedule(wersja)}
                      {postep && ` · ${postep.done}/${postep.target}`}
                    </span>
                  )}
                </td>
                <td className="h-12 px-3 py-2.5">
                  <span
                    role="img"
                    aria-label={`Ostatnie 7 dni: ${siedem.filter((s) => s === "done").length} z ${siedem.filter((s) => s !== "off").length} zrobione`}
                    className="inline-flex gap-1"
                  >
                    {siedem.map((s, i) => (
                      <i key={i} className={cn("inline-block size-3.5 rounded-[4px]", KWADRAT[s])} />
                    ))}
                  </span>
                </td>
                <td className="h-12 px-3 py-2.5 text-right tabular-nums">
                  {/* Seria od 7 jako plakietka limonkowa (.pill.lime), krótsza zwykłym tekstem (.hint.strk) */}
                  <span
                    className={
                      seria.value >= 7
                        ? "inline-flex h-5 items-center gap-1 rounded-md bg-lime px-1.5 text-xs font-medium whitespace-nowrap text-lime-foreground before:size-1.5 before:flex-none before:rounded-full before:bg-current"
                        : "text-sm whitespace-nowrap text-muted-foreground [&>b]:text-foreground"
                    }
                  >
                    <b className="font-semibold">{seria.value}</b> {streakLabel(seria).split(" ").slice(1).join(" ")}
                  </span>
                </td>
                <td className="h-12 px-3 py-2.5">
                  <span className="inline-flex items-center gap-2.5">
                    <span aria-hidden="true" className="h-1.5 w-20 overflow-hidden rounded-full bg-black/[.06]">
                      <span
                        data-testid="skutecznosc"
                        // Poniżej 60% kolor ostrzeżenia (.mbar.bad)
                        className={cn("block h-full rounded-full", skutecznosc !== null && skutecznosc < 60 ? "bg-[#ea580c]" : "bg-[#3f7350]")}
                        style={{ width: `${skutecznosc ?? 0}%` }}
                      />
                    </span>
                    <span className="tabular-nums">{skutecznosc === null ? "—" : `${skutecznosc}%`}</span>
                  </span>
                </td>
                <td className="h-12 px-3 py-2.5 text-xs text-muted-foreground tabular-nums">
                  {habit.remindAt ? `push ${habit.remindAt}` : "—"}
                </td>
                <td className="h-12 px-3 py-2.5">
                  <ActionPopover
                    open={menu === habit.id}
                    onOpenChange={(o) => setMenu(o ? habit.id : null)}
                    align="end"
                    width={220}
                    className="p-1"
                    trigger={
                      <Button variant="ghost" size="sm" icon aria-label={`Akcje nawyku ${habit.name}`}>
                        <Ellipsis size={16} aria-hidden="true" />
                      </Button>
                    }
                  >
                    <Link href={`/nawyki/${habit.id}`} className={MENU_ITEM}>
                      Szczegóły i historia
                    </Link>
                    {(
                      [
                        ["Edytuj", () => onEdit(habit.id), ""],
                        [habit.pinned ? "Odepnij z paska bocznego" : "Przypnij w pasku bocznym", () => onPin(habit), ""],
                        ["Archiwizuj", () => onArchive(habit), ""],
                        ["Usuń nawyk", () => onDelete(habit), MENU_ITEM_DANGER],
                      ] as const
                    ).map(([nazwa, akcja, klasa]) => (
                      <button
                        key={nazwa}
                        type="button"
                        className={cn(MENU_ITEM, klasa)}
                        onClick={() => {
                          setMenu(null);
                          akcja();
                        }}
                      >
                        {nazwa}
                      </button>
                    ))}
                  </ActionPopover>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
