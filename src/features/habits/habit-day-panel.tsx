"use client";

// Panel wybranego dnia w szczegółach nawyku (CMHabitDetail .hc-d): status z przełącznikiem, ilość i notatka do dnia.
import { useEffect, useRef, useState } from "react";

import type { IsoDate } from "@/components/controls/calendar-math";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { DNI_PELNE } from "@/features/calendar/pl";
import { weekdayOf } from "@/features/calendar/view-range";
import { FERR, FLD, LBL } from "@/features/sport/sport-dialog";
import { SEG, SEG_ITEM } from "@/features/sport/sport-filters";
import { cn } from "@/lib/utils";
import { HabitDayToggle, type dayState } from "./habit-day-toggle";
import type { HabitDetailData } from "./load-habits";
import { canCheck, isPlanned, type Habit, type MonthDayState } from "./model";
import { longDate } from "./text";
import type { DayValue } from "./use-habits-store";

export type HabitNote = HabitDetailData["notes"][number];

export const STAN_DNIA: Record<MonthDayState, string> = {
  done: "zrobione",
  skip: "pominięte",
  neutral: "niezrobione",
  future: "przed Tobą",
  off: "poza harmonogramem",
};
const PIGULKA: Record<MonthDayState, string> = {
  done: "bg-[#ecf5ee] text-[#2f5239]",
  skip: "bg-[#fdecec] text-[#b42318]",
  neutral: "bg-[#f4f4f5] text-[#52525b]",
  future: "bg-[#eef2fd] text-[#2643a8]",
  off: "bg-[#f4f4f5] text-[#52525b]",
};
const PRZYCISK = "h-8 border-black/10 bg-white px-3 text-[13.5px] hover:bg-[#f6f6f6] hover:text-foreground";

export function DayStatus({ state }: { state: MonthDayState }) {
  return (
    <span className={cn("inline-flex h-6 items-center gap-1.5 rounded-[4px] px-[9px] text-xs font-medium whitespace-nowrap", PIGULKA[state])}>
      <i aria-hidden="true" className="size-1.5 rounded-[2px] bg-current" />
      {STAN_DNIA[state]}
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
  // Notatki tego dnia; starsze dni mogą mieć kilka
  notes: HabitNote[];
  // Pisanie notatki zatrzymuje panel na tym dniu
  onPin: () => void;
  onChange: (value: DayValue) => void;
  // true = zapisane
  onAddNote: (date: IsoDate, text: string) => Promise<boolean>;
  onDeleteNote: (note: HabitNote) => void;
}) {
  // Szkic osobno dla każdego dnia: klik w inny dzień ani błąd zapisu go nie kasuje
  const [szkice, setSzkice] = useState<Record<IsoDate, string>>({});
  const [pustaNotatka, setPustaNotatka] = useState<IsoDate | null>(null);
  const [zapisywany, setZapisywany] = useState<IsoDate | null>(null);
  const panel = useRef<HTMLDivElement>(null);
  const pole = useRef<HTMLTextAreaElement>(null);

  // Kontrolka użyta w panelu może po zapisie zniknąć razem z fokusem; wtedy przejmuje go panel
  const oddajFokus = useRef(false);
  useEffect(() => {
    if (!oddajFokus.current) return;
    oddajFokus.current = false;
    if (document.activeElement === document.body) panel.current?.focus({ preventScroll: true });
  }, [notes.length, day.active]);

  const szkic = szkice[date] ?? "";
  const poczatek = habit.schedules[0]?.validFrom;
  const moznaNotatke = notes.length === 0 && date <= today && poczatek !== undefined && date >= poczatek;
  const podpowiedz = canCheck(habit, date, today)
    ? "Zmiana statusu przelicza serię i skuteczność."
    : day.active
      ? "Ten dzień jest poza planem, więc odhaczenie można tylko zdjąć."
      : status === "future"
        ? "Ten dzień jeszcze przed Tobą. Odhaczysz go w tabeli nawyków albo na ekranie Dziś."
        : `Tego dnia nawyku nie ${date <= today ? "było" : "ma"} w harmonogramie, więc nie wpływa na serię.`;

  async function dodaj() {
    if (zapisywany) return;
    const tekst = szkic.trim();
    if (!tekst) {
      setPustaNotatka(date);
      pole.current?.focus();
      return;
    }
    oddajFokus.current = true;
    setZapisywany(date);
    const ok = await onAddNote(date, tekst);
    setZapisywany(null);
    if (ok) setSzkice((s) => ({ ...s, [date]: "" }));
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
      <span className="kk">{`${DNI_PELNE[weekdayOf(date)]}${date === today ? " · dziś" : ""}`}</span>
      <b className="mt-1 mb-2.5 text-[22px] leading-7 font-semibold tracking-[-.02em]">{longDate(date, today)}</b>
      <DayStatus state={status} />
      {day.active && (
        <ToggleGroup
          type="single"
          role="radiogroup"
          aria-label="Status dnia"
          // Część ilości to ani jedno, ani drugie: oba wybory coś zmieniają
          value={day.done ? "tak" : day.qty ? "" : "nie"}
          onValueChange={(v) => {
            if (!v) return;
            oddajFokus.current = true;
            onChange({ done: v === "tak", qty: day.goal && (v === "tak" ? day.goal.qty : 0) });
          }}
          className={cn(SEG, "mt-3.5")}
        >
          <ToggleGroupItem value="tak" className={cn(SEG_ITEM, "text-sm")}>
            Zrobione
          </ToggleGroupItem>
          <ToggleGroupItem value="nie" className={cn(SEG_ITEM, "text-sm")}>
            {isPlanned(habit, date) && date < today ? "Pominięte" : "Niezrobione"}
          </ToggleGroupItem>
        </ToggleGroup>
      )}
      {day.text && (
        <HabitDayToggle
          habit={habit}
          date={date}
          state={day}
          onChange={onChange}
          aria-label={`Zmień ilość: ${day.text}`}
          className={cn("mt-2 cursor-pointer rounded-md border font-mono font-medium tabular-nums shadow-xs outline-none focus-visible:shadow-focus", PRZYCISK)}
        >
          {day.text}
        </HabitDayToggle>
      )}
      <p className="m-0 mt-2.5 text-xs leading-4 text-[#52525b]">{podpowiedz}</p>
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
              oddajFokus.current = true;
              onDeleteNote(n);
            }}
            className="cursor-pointer self-start rounded-sm border-0 bg-transparent p-0 font-medium text-[#3f7350] outline-none hover:underline focus-visible:shadow-focus"
          >
            Usuń
          </button>
        </blockquote>
      ))}
      {moznaNotatke && (
        <>
          <label className={cn(FLD, "mt-3.5 w-full")}>
            <span className={cn(LBL, "leading-5")}>Notatka do dnia</span>
            <Textarea
              ref={pole}
              maxLength={500}
              placeholder="np. po bieganiu idzie łatwiej"
              value={szkic}
              readOnly={zapisywany === date}
              aria-invalid={pustaNotatka === date}
              aria-describedby={pustaNotatka === date ? "notatka-blad" : undefined}
              onChange={(e) => {
                onPin();
                setSzkice({ ...szkice, [date]: e.target.value });
                setPustaNotatka(null);
              }}
              className="min-h-9 resize-none rounded-[6px] border-black/10 bg-white px-2.5 py-2 text-sm leading-[18px]"
            />
          </label>
          {pustaNotatka === date && (
            <p id="notatka-blad" role="alert" className={cn(FERR, "leading-5")}>
              Wpisz treść notatki.
            </p>
          )}
          <Button
            variant="outline"
            aria-disabled={zapisywany !== null}
            onClick={() => void dodaj()}
            className={cn("mt-2 aria-disabled:opacity-50", PRZYCISK)}
          >
            Dodaj notatkę
          </Button>
        </>
      )}
    </div>
  );
}
