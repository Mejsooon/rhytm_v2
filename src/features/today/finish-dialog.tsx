"use client";

// Okno „Zakończyć „{blok}”?” (CMTodayFlow: .dlg, .rg, .tg, .dlg-ok; spec makiety §3): odhaczanie niezrobionych
// zadań i nawyków, „Co z resztą?” i „Zapisz blok jako”. Zapis podpina rodzic (today-view).
import { Fragment, useState } from "react";
import { Check } from "lucide-react";

import type { IsoDate } from "@/components/controls/calendar-math";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { DNI_SKROT } from "@/features/calendar/pl";
import { weekdayOf } from "@/features/calendar/view-range";
import type { HabitBlockItem } from "@/features/habits/block-items";
import { formatQty } from "@/features/habits/habit-qty-popover";
import type { HabitQty } from "@/features/habits/load-habits";
import type { CalendarData } from "@/features/calendar/load-calendar";
import type { TaskRow } from "@/features/tasks/model";
import { cn } from "@/lib/utils";
import { ProjectTaskLink } from "./project-task-link";
import { CK, przedCzasem } from "./day-flow";
import type { FinishTarget } from "./flow-model";
import type { TodayBlock } from "./status-model";

export type FinishChoice = {
  // Zadania odhaczone w oknie (zapisuje rodzic przez toggleTask przed finishBlock)
  checked: string[];
  // Nawyki odhaczone w oknie (zapisuje rodzic na dzień wystąpienia, też przed finishBlock)
  checkedHabits: string[];
  rest: "tomorrow" | "next" | "drop";
  status: "done" | "partial" | "missed";
};

const dzienKrotko = (d: IsoDate) => `${DNI_SKROT[weekdayOf(d)]} ${Number(d.slice(8))}.${d.slice(5, 7)}`;

// Okno „Zakończyć „{blok}”?” (makieta: .dlg, .rg, .tg, .dlg-ok)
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
  // Niezrobione zadania z chwili otwarcia
  tasks: TaskRow[];
  // Projekt i kamień zadania (po project_task_id)
  projectTasks?: CalendarData["projectTasks"];
  // Nieodhaczone nawyki bloku z chwili otwarcia: nie da się ich przenieść, więc nie liczą się do „Co z resztą?”
  habits: HabitBlockItem[];
  // Częściowe ilości nawyków
  progress: HabitQty[];
  // Wszystkie zadania bloku
  total: number;
  leftSec: number;
  targets: { tomorrow: FinishTarget | null; next: FinishTarget | null };
  onSubmit: (c: FinishChoice) => void;
  onClose: () => void;
}) {
  const [odhaczone, setOdhaczone] = useState<string[]>([]);
  const [odhaczoneNawyki, setOdhaczoneNawyki] = useState<string[]>([]);
  const [reszta, setReszta] = useState<FinishChoice["rest"]>(
    targets.tomorrow ? "tomorrow" : targets.next ? "next" : "drop",
  );
  const [status, setStatus] = useState<FinishChoice["status"]>("partial");
  const zostalo = tasks.length - odhaczone.length;
  const wszystkie = zostalo === 0;
  const opcje: { v: FinishChoice["rest"]; t: string; m: string; off: boolean }[] = [
    {
      v: "tomorrow",
      t: "Przenieś na jutro",
      m: targets.tomorrow ? `${dzienKrotko(targets.tomorrow.day)} · trafią do zadań dnia` : "Jutro nie ma bloku tej kategorii",
      off: !targets.tomorrow,
    },
    {
      v: "next",
      t: "Dołącz do następnego bloku",
      m: targets.next ? `${dzienKrotko(targets.next.day)} · ${targets.next.title}` : "Brak następnego bloku tej kategorii",
      off: !targets.next,
    },
    { v: "drop", t: "Usuń z planu", m: "Zadania znikną, blok zostanie", off: false },
  ];
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent aria-describedby="zak-d" className="flex w-[480px] flex-col gap-2.5 sm:max-w-[480px]">
        <DialogTitle className="text-lg leading-6 font-medium tracking-[-.01em]">Zakończyć „{block.title}”?</DialogTitle>
        <p id="zak-d" className="m-0 mb-1.5 text-sm text-[#6b6b73]">
          {total === 0
            ? ["Wszystkie nawyki zrobione", "Został 1 nawyk"][habits.length - odhaczoneNawyki.length] ?? "Zostały nawyki"
            : wszystkie
              ? "Wszystkie zadania zrobione"
              : `${zostalo} z ${total} zadań niezrobione`}{" "}
          · kończysz {przedCzasem(leftSec)}.
        </p>
        {[
          {
            naglowek: "Niezrobione zadania · odhacz, jeśli jednak zrobione",
            pozycje: tasks.map((t) => ({ id: t.id, tytul: t.title, cel: null, qty: 0, zrodlo: projectTasks?.get(t.project_task_id ?? "") })),
            wybrane: odhaczone,
            ustaw: setOdhaczone,
          },
          {
            naglowek: "Nawyki · odhacz, jeśli zrobione",
            pozycje: habits.map(({ habit: h, date }) => ({
              id: h.id,
              tytul: h.name,
              cel: h.goalQty && h.goalUnit ? { qty: h.goalQty, unit: h.goalUnit } : null,
              qty: progress.find((p) => p.habitId === h.id && p.date === date)?.qty ?? 0,
              zrodlo: undefined,
            })),
            wybrane: odhaczoneNawyki,
            ustaw: setOdhaczoneNawyki,
          },
        ]
          .filter((l) => l.pozycje.length > 0)
          .map(({ naglowek, pozycje, wybrane, ustaw }) => (
            <Fragment key={naglowek}>
              <span className="kk">{naglowek}</span>
              <ul className="m-0 mb-1.5 flex list-none flex-col gap-2 p-0">
                {pozycje.map(({ id, tytul, cel, qty, zrodlo }) => {
                  const on = wybrane.includes(id);
                  return (
                    <li key={id} className={cn("flex items-center gap-2 text-sm", on && "text-muted-foreground")}>
                      <button
                        type="button"
                        className={CK}
                        aria-pressed={on}
                        aria-label={`${on ? "Odznacz" : "Odhacz"}: ${tytul}`}
                        onClick={() => ustaw(on ? wybrane.filter((x) => x !== id) : [...wybrane, id])}
                      >
                        <Check size={14} aria-hidden="true" />
                      </button>
                      <span className={cn(on && "line-through")}>{tytul}</span>
                      <ProjectTaskLink source={zrodlo} />
                      {cel && (
                        <span className="text-xs text-muted-foreground tabular-nums">
                          {formatQty(on ? cel.qty : qty)} z {formatQty(cel.qty)} {cel.unit}
                        </span>
                      )}
                    </li>
                  );
                })}
              </ul>
            </Fragment>
          ))}
        {wszystkie ? (
          <p className="m-0 flex items-center gap-2 rounded-lg bg-[rgba(63,115,80,.08)] px-3 py-2.5 text-sm text-[#2f5239]">
            <Check size={14} aria-hidden="true" />
            {total === 0 ? "Blok zapiszemy jako zrobiony." : "Wszystkie zadania zrobione, blok zapiszemy jako zrobiony."}
          </p>
        ) : (
          <div className="flex flex-col gap-2.5">
            <span className="kk">Co z resztą?</span>
            <RadioGroup
              aria-label="Co z niezrobionymi zadaniami"
              value={reszta}
              onValueChange={(v) => setReszta(v as FinishChoice["rest"])}
              className="mb-1.5 gap-1.5"
            >
              {opcje.map((o) => (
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
            <span className="kk">Zapisz blok jako</span>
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
          <Button onClick={() => onSubmit({ checked: odhaczone, checkedHabits: odhaczoneNawyki, rest: reszta, status: wszystkie ? "done" : status })}>
            {wszystkie ? "Zakończ jako zrobiony" : "Zakończ blok"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
