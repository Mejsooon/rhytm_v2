"use client";

import { useEffect, useRef, useState } from "react";

import type { IsoDate } from "@/components/controls/calendar-math";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { WEEKDAYS } from "@/features/calendar/pl";
import { weekdayOf } from "@/features/calendar/view-range";
import { FERR, FLD, LBL_12 as LBL } from "@/features/sport/sport-dialog";
import { SEG, SEG_ITEM } from "@/features/sport/sport-filters";
import { cn } from "@/lib/utils";
import { HabitDayToggle, type dayState } from "./habit-day-toggle";
import type { HabitDetailData } from "./load-habits";
import { canCheck, isPlanned, type Habit, type MonthDayState } from "./model";
import { longDate } from "./text";
import type { DayValue } from "./use-habits-store";

export type HabitNote = HabitDetailData["notes"][number];

export const DAY_STATE_LABELS: Record<MonthDayState, string> = {
  done: "zrobione",
  skip: "pominięte",
  neutral: "niezrobione",
  future: "przed Tobą",
  off: "poza harmonogramem",
};
const PILL: Record<MonthDayState, string> = {
  done: "bg-[#ecf5ee] text-[#2f5239]",
  skip: "bg-[#fdecec] text-[#b42318]",
  neutral: "bg-[#f4f4f5] text-[#52525b]",
  future: "bg-[#eef2fd] text-[#2643a8]",
  off: "bg-[#f4f4f5] text-[#52525b]",
};
const BUTTON = "h-8 border-black/10 bg-white px-3 text-[13.5px] hover:bg-[#f6f6f6] hover:text-foreground";

export function DayStatus({ state }: { state: MonthDayState }) {
  return (
    <span className={cn("inline-flex h-6 items-center gap-1.5 rounded-[4px] px-[9px] text-xs font-medium whitespace-nowrap", PILL[state])}>
      <i aria-hidden="true" className="size-1.5 rounded-[2px] bg-current" />
      {DAY_STATE_LABELS[state]}
    </span>
  );
}

export function HabitDayPanel({
  habit,
  date,
  today,
  status,
  day,
  notes,
  onPin,
  onChange,
  onAddNote,
  onDeleteNote,
}: {
  habit: Habit;
  date: IsoDate;
  today: IsoDate;
  status: MonthDayState;
  day: ReturnType<typeof dayState>;
  // Older days may have several
  notes: HabitNote[];
  // Writing a note keeps the panel on this day
  onPin: () => void;
  onChange: (value: DayValue) => void;
  // true = saved
  onAddNote: (date: IsoDate, text: string) => Promise<boolean>;
  onDeleteNote: (note: HabitNote) => void;
}) {
  // A draft per day: neither a click on another day nor a save error clears it
  const [drafts, setDrafts] = useState<Record<IsoDate, string>>({});
  const [emptyNoteDate, setEmptyNoteDate] = useState<IsoDate | null>(null);
  const [savingDate, setSavingDate] = useState<IsoDate | null>(null);
  const panel = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLTextAreaElement>(null);

  // The control used in the panel may disappear after saving together with the focus; the panel then takes it
  const restoreFocus = useRef(false);
  useEffect(() => {
    if (!restoreFocus.current) return;
    restoreFocus.current = false;
    if (document.activeElement === document.body) panel.current?.focus({ preventScroll: true });
  }, [notes.length, day.active]);

  const draft = drafts[date] ?? "";
  const startDate = habit.schedules[0]?.validFrom;
  const canAddNote = notes.length === 0 && date <= today && startDate !== undefined && date >= startDate;
  const hint = canCheck(habit, date, today)
    ? "Zmiana statusu przelicza serię i skuteczność."
    : day.active
      ? "Ten dzień jest poza planem, więc odhaczenie można tylko zdjąć."
      : status === "future"
        ? "Ten dzień jeszcze przed Tobą. Odhaczysz go w tabeli nawyków albo na ekranie Dziś."
        : `Tego dnia nawyku nie ${date <= today ? "było" : "ma"} w harmonogramie, więc nie wpływa na serię.`;

  async function addNote() {
    if (savingDate) return;
    const text = draft.trim();
    if (!text) {
      setEmptyNoteDate(date);
      field.current?.focus();
      return;
    }
    restoreFocus.current = true;
    setSavingDate(date);
    const ok = await onAddNote(date, text);
    setSavingDate(null);
    if (ok) setDrafts((s) => ({ ...s, [date]: "" }));
  }

  return (
    <div
      ref={panel}
      tabIndex={-1}
      role="group"
      aria-label={`Dzień ${longDate(date, today)}`}
      aria-live="polite"
      className="flex flex-col items-start rounded-lg border border-black/[.07] bg-[#fcfcfb] p-4 outline-none"
    >
      <span className="kk-12">{`${WEEKDAYS[weekdayOf(date)]}${date === today ? " · dziś" : ""}`}</span>
      <b className="mt-1 mb-2.5 text-[22px] leading-7 font-semibold tracking-[-.02em]">{longDate(date, today)}</b>
      <DayStatus state={status} />
      {day.active && (
        <ToggleGroup
          type="single"
          role="radiogroup"
          aria-label="Status dnia"
          // A partial amount is neither: both choices change something
          value={day.done ? "yes" : day.qty ? "" : "no"}
          onValueChange={(v) => {
            if (!v) return;
            restoreFocus.current = true;
            onChange({ done: v === "yes", qty: day.goal && (v === "yes" ? day.goal.qty : 0) });
          }}
          className={cn(SEG, "mt-3.5")}
        >
          <ToggleGroupItem value="yes" className={cn(SEG_ITEM, "text-sm")}>
            Zrobione
          </ToggleGroupItem>
          <ToggleGroupItem value="no" className={cn(SEG_ITEM, "text-sm")}>
            {isPlanned(habit, date) && date < today ? "Pominięte" : "Niezrobione"}
          </ToggleGroupItem>
        </ToggleGroup>
      )}
      {day.text && (
        <HabitDayToggle
          habit={habit}
          state={day}
          onChange={onChange}
          aria-label={`Zmień ilość: ${day.text}`}
          className={cn("mt-2 cursor-pointer rounded-md border font-mono font-medium tabular-nums shadow-xs outline-none focus-visible:shadow-focus", BUTTON)}
        >
          {day.text}
        </HabitDayToggle>
      )}
      <p className="m-0 mt-2.5 text-xs leading-4 text-[#52525b]">{hint}</p>
      {notes.map((n) => (
        <blockquote
          key={n.id}
          className="m-0 mt-3 flex w-full flex-col gap-1 rounded-r-[6px] border border-l-[3px] border-black/[.07] border-l-[#e2a23b] bg-white px-3 py-2.5 text-[13px] leading-5"
        >
          <span className="break-words whitespace-pre-line">{`„${n.text}”`}</span>
          <button
            type="button"
            aria-label={`Usuń notatkę „${n.text}”`}
            onClick={() => {
              restoreFocus.current = true;
              onDeleteNote(n);
            }}
            className="cursor-pointer self-start rounded-sm border-0 bg-transparent p-0 font-medium text-[#3f7350] outline-none hover:underline focus-visible:shadow-focus"
          >
            Usuń
          </button>
        </blockquote>
      ))}
      {canAddNote && (
        <>
          <label className={cn(FLD, "mt-3.5 w-full")}>
            <span className={cn(LBL, "leading-5")}>Notatka do dnia</span>
            <Textarea
              ref={field}
              maxLength={500}
              placeholder="np. po bieganiu idzie łatwiej"
              value={draft}
              readOnly={savingDate === date}
              aria-invalid={emptyNoteDate === date}
              aria-describedby={emptyNoteDate === date ? "note-error" : undefined}
              onChange={(e) => {
                onPin();
                setDrafts({ ...drafts, [date]: e.target.value });
                setEmptyNoteDate(null);
              }}
              className="min-h-9 resize-none rounded-[6px] border-black/10 bg-white px-2.5 py-2 text-sm leading-[18px]"
            />
          </label>
          {emptyNoteDate === date && (
            <p id="note-error" role="alert" className={cn(FERR, "leading-5")}>
              Wpisz treść notatki.
            </p>
          )}
          <Button
            variant="outline"
            aria-disabled={savingDate !== null}
            onClick={() => void addNote()}
            className={cn("mt-2 aria-disabled:opacity-50", BUTTON)}
          >
            Dodaj notatkę
          </Button>
        </>
      )}
    </div>
  );
}
