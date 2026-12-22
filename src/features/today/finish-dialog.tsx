"use client";

// The "Zakończyć „{blok}”?" dialog. The parent (today-view) does the saving.
import { Fragment, useState } from "react";
import { Check } from "lucide-react";

import type { IsoDate } from "@/components/controls/calendar-math";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { WEEKDAYS_SHORT } from "@/features/calendar/pl";
import { weekdayOf } from "@/features/calendar/view-range";
import type { HabitBlockItem } from "@/features/habits/block-items";
import { formatQty } from "@/features/habits/habit-qty-popover";
import type { HabitQty } from "@/features/habits/load-habits";
import type { CalendarData } from "@/features/calendar/load-calendar";
import type { TaskRow } from "@/features/tasks/model";
import { cn } from "@/lib/utils";
import { ProjectTaskLink } from "./project-task-link";
import { CHECK_LABEL, CK, finishTiming } from "./day-flow";
import type { FinishTarget } from "./flow-model";
import type { TodayBlock } from "./status-model";

export type FinishChoice = {
  // Tasks checked in the dialog (the parent saves them with toggleTask before finishBlock)
  checked: string[];
  // Habits checked in the dialog (the parent saves them for the occurrence's day, also before finishBlock)
  checkedHabits: string[];
  rest: "tomorrow" | "next" | "drop";
  status: "done" | "partial" | "missed";
};

const shortDay = (d: IsoDate) => `${WEEKDAYS_SHORT[weekdayOf(d)]} ${Number(d.slice(8))}.${d.slice(5, 7)}`;

export function FinishDialog({
  block,
  tasks,
  projectTasks,
  habits,
  progress,
  total,
  leftSec,
  targets,
  onSubmit,
  onClose,
}: {
  block: TodayBlock;
  tasks: TaskRow[];
  projectTasks?: CalendarData["projectTasks"];
  // Habits of the block still unchecked when the dialog opened: they cannot be moved, so they do not count in "Co z
  // resztą?"
  habits: HabitBlockItem[];
  progress: HabitQty[];
  total: number;
  leftSec: number;
  targets: { tomorrow: FinishTarget | null; next: FinishTarget | null };
  onSubmit: (c: FinishChoice) => void;
  onClose: () => void;
}) {
  const [checkedTasks, setCheckedTasks] = useState<string[]>([]);
  const [checkedHabits, setCheckedHabits] = useState<string[]>([]);
  const [rest, setRest] = useState<FinishChoice["rest"]>(
    targets.tomorrow ? "tomorrow" : targets.next ? "next" : "drop",
  );
  const [status, setStatus] = useState<FinishChoice["status"]>("partial");
  const remaining = tasks.length - checkedTasks.length;
  const allDone = remaining === 0;
  const options: { v: FinishChoice["rest"]; t: string; m: string; off: boolean }[] = [
    {
      v: "tomorrow",
      t: "Przenieś na jutro",
      m: targets.tomorrow ? `${shortDay(targets.tomorrow.day)} · trafią do zadań dnia` : "Jutro nie ma bloku tej kategorii",
      off: !targets.tomorrow,
    },
    {
      v: "next",
      t: "Dołącz do następnego bloku",
      m: targets.next ? `${shortDay(targets.next.day)} · ${targets.next.title}` : "Brak następnego bloku tej kategorii",
      off: !targets.next,
    },
    { v: "drop", t: "Usuń z planu", m: "Zadania znikną, blok zostanie", off: false },
  ];
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent aria-describedby="finish-d" className="flex w-[480px] flex-col gap-2.5 sm:max-w-[480px]">
        <DialogTitle className="text-lg leading-6 font-medium tracking-[-.01em]">Zakończyć „{block.title}”?</DialogTitle>
        <p id="finish-d" className="m-0 mb-1.5 text-sm text-[#6b6b73]">
          {total === 0
            ? ["Wszystkie nawyki zrobione", "Został 1 nawyk"][habits.length - checkedHabits.length] ?? "Zostały nawyki"
            : allDone
              ? "Wszystkie zadania zrobione"
              : `${remaining} z ${total} zadań niezrobione`}{" "}
          · kończysz {finishTiming(leftSec)}.
        </p>
        {[
          {
            heading: "Niezrobione zadania · odhacz, jeśli jednak zrobione",
            items: tasks.map((t) => ({ id: t.id, title: t.title, goal: null, qty: 0, projectTask: projectTasks?.get(t.project_task_id ?? "") })),
            selected: checkedTasks,
            setSelected: setCheckedTasks,
          },
          {
            heading: "Nawyki · odhacz, jeśli zrobione",
            items: habits.map(({ habit: h, date }) => ({
              id: h.id,
              title: h.name,
              goal: h.goalQty && h.goalUnit ? { qty: h.goalQty, unit: h.goalUnit } : null,
              qty: progress.find((p) => p.habitId === h.id && p.date === date)?.qty ?? 0,
              projectTask: undefined,
            })),
            selected: checkedHabits,
            setSelected: setCheckedHabits,
          },
        ]
          .filter((group) => group.items.length > 0)
          .map(({ heading, items, selected, setSelected }) => (
            <Fragment key={heading}>
              <span className="kk-12">{heading}</span>
              <ul className="m-0 mb-1.5 flex list-none flex-col p-0">
                {items.map(({ id, title, goal, qty, projectTask }) => {
                  const on = selected.includes(id);
                  return (
                    <li key={id} className={cn("flex items-center gap-2 text-sm", on && "text-muted-foreground")}>
                      <label className={CHECK_LABEL}>
                        <button
                          type="button"
                          className={CK}
                          aria-pressed={on}
                          aria-label={`${on ? "Odznacz" : "Odhacz"}: ${title}`}
                          onClick={() => setSelected(on ? selected.filter((x) => x !== id) : [...selected, id])}
                        >
                          <Check size={14} aria-hidden="true" />
                        </button>
                        <span className={cn(on && "line-through")}>{title}</span>
                      </label>
                      <ProjectTaskLink source={projectTask} />
                      {goal && (
                        <span className="text-xs text-muted-foreground tabular-nums">
                          {formatQty(on ? goal.qty : qty)} z {formatQty(goal.qty)} {goal.unit}
                        </span>
                      )}
                    </li>
                  );
                })}
              </ul>
            </Fragment>
          ))}
        {allDone ? (
          <p className="m-0 flex items-center gap-2 rounded-lg bg-[rgba(63,115,80,.08)] px-3 py-2.5 text-sm text-[#2f5239]">
            <Check size={14} aria-hidden="true" />
            {total === 0 ? "Blok zapiszemy jako zrobiony." : "Wszystkie zadania zrobione, blok zapiszemy jako zrobiony."}
          </p>
        ) : (
          <div className="flex flex-col gap-2.5">
            <span className="kk-12">Co z resztą?</span>
            <RadioGroup
              aria-label="Co z niezrobionymi zadaniami"
              value={rest}
              onValueChange={(v) => setRest(v as FinishChoice["rest"])}
              className="mb-1.5 gap-1.5"
            >
              {options.map((o) => (
                <label
                  key={o.v}
                  className={cn(
                    "flex cursor-pointer items-start gap-2.5 rounded-lg border border-black/[.07] bg-white px-3 py-2.5 hover:bg-black/[.02] has-data-[state=checked]:border-[#18181b]",
                    o.off && "cursor-not-allowed opacity-50",
                  )}
                >
                  <RadioGroupItem value={o.v} disabled={o.off} className="mt-0.5" />
                  <span>
                    <b className="block text-sm font-medium whitespace-nowrap">{o.t}</b>
                    <small className="mt-0.5 block text-[12.5px] whitespace-nowrap text-muted-foreground">{o.m}</small>
                  </span>
                </label>
              ))}
            </RadioGroup>
            <span className="kk-12">Zapisz blok jako</span>
            <ToggleGroup
              type="single"
              variant="outline"
              aria-label="Status bloku"
              value={status}
              onValueChange={(v) => v && setStatus(v as FinishChoice["status"])}
              className="self-start"
            >
              <ToggleGroupItem value="partial" className="h-8 px-3">Częściowo</ToggleGroupItem>
              <ToggleGroupItem value="done" className="h-8 px-3">Zrobiony</ToggleGroupItem>
              <ToggleGroupItem value="missed" className="h-8 px-3">Niezrobiony</ToggleGroupItem>
            </ToggleGroup>
          </div>
        )}
        <div className="mt-2 flex justify-end gap-2">
          <Button variant="outline" onClick={onClose}>
            Wróć
          </Button>
          <Button onClick={() => onSubmit({ checked: checkedTasks, checkedHabits, rest, status: allDone ? "done" : status })}>
            {allDone ? "Zakończ jako zrobiony" : "Zakończ blok"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
