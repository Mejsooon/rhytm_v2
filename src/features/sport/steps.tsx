"use client";

import { useId, type ReactNode } from "react";

import { Textarea } from "@/components/ui/textarea";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { addDays } from "@/features/calendar/view-range";
import { cn } from "@/lib/utils";
import type { IsoDate } from "./model";
import { DateField, FERR, FLD, LBL_12 as LBL, RpeScale, difficultyText } from "./sport-dialog";
import { shortDay, formatNumber } from "./week-model";

const FOCUS = "focus-visible:border-[#3f7350] focus-visible:ring-0 focus-visible:shadow-[0_0_0_3px_rgba(63,115,80,.25)]";
export const TILE = cn(
  "h-auto w-full min-w-0 flex-col items-start justify-start gap-0 rounded-[8px] border border-black/10 bg-white px-3.5 py-3 text-left text-sm leading-5 font-normal whitespace-normal text-[#18181b] transition-colors",
  "hover:border-[#a1a1aa] hover:bg-[#fafaf8] hover:text-[#18181b] data-[state=on]:border-[#18181b] data-[state=on]:bg-[#fafafa] data-[state=on]:text-[#18181b] data-[state=on]:shadow-[inset_0_0_0_1px_#18181b]",
  "[&_b]:font-medium [&_small]:text-[12.5px] [&_small]:leading-[17px] [&_small]:text-muted-foreground",
  FOCUS,
);
export const TILE_ROW = cn(TILE, "min-h-[42px] flex-row items-center gap-[9px] px-3 py-2 [&_b]:truncate");
// Dimmed but clickable: a click says what is missing
export const MUTED_BUTTON = "aria-disabled:cursor-not-allowed aria-disabled:opacity-45";
export const INPUT_UNIT = "pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 text-xs text-muted-foreground not-italic";

export function DayPicker({
  value,
  onChange,
  today,
  weekStart,
  past,
  items,
}: {
  value: IsoDate;
  onChange: (d: IsoDate) => void;
  today: IsoDate;
  weekStart: "mon" | "sun";
  // true = saving what has happened (no future dates), false = a plan
  past: boolean;
  // Workouts that already exist: saved or planned
  items: { date: IsoDate; title: string }[];
}) {
  const days = Array.from({ length: 7 }, (_, i) => addDays(today, past ? i - 6 : i));
  const neighbor = addDays(today, past ? -1 : 1);
  const titles = (d: IsoDate) => items.filter((i) => i.date === d).map((i) => i.title).join(", ");
  const isFar = !days.includes(value);
  return (
    <>
      <ToggleGroup type="single" aria-label="Dzień" value={value} onValueChange={(v) => v && onChange(v)} spacing={1.5} className="grid w-full flex-none grid-cols-7">
        {days.map((d) => {
          const existing = titles(d);
          const dayLabel = `${shortDay(d)}${existing ? `, ${past ? "zapisane" : "masz już"}: ${existing}` : ""}`;
          return (
            <ToggleGroupItem
              key={d}
              value={d}
              aria-label={dayLabel}
              title={dayLabel}
              className={cn(
                "relative h-auto w-full flex-col gap-0 rounded-[8px] border border-black/10 bg-white px-0 pt-2 pb-3 font-normal text-[#18181b] hover:border-[#a1a1aa] hover:bg-white hover:text-[#18181b]",
                "data-[state=on]:border-[#18181b] data-[state=on]:bg-[#18181b] data-[state=on]:text-white data-[state=on]:[&_small]:text-[#d4d4d8]",
                FOCUS,
              )}
            >
              <small className="text-xs leading-4 text-muted-foreground">{d === today ? "dziś" : d === neighbor ? (past ? "wczoraj" : "jutro") : shortDay(d).split(" ")[0]}</small>
              <b className="text-[17px] leading-[22px] font-semibold">{Number(d.slice(8))}</b>
              {existing && <i aria-hidden="true" className="absolute bottom-[5px] size-[5px] rounded-full bg-[#c2410c]" />}
            </ToggleGroupItem>
          );
        })}
      </ToggleGroup>
      <div className="flex min-h-7 flex-none items-center justify-between gap-3">
        <span className="min-w-0 text-xs text-muted-foreground">{titles(value) && `Tego dnia ${past ? "zapisane" : "masz już"}: ${titles(value)}.`}</span>
        <DateField
          value={value}
          onChange={onChange}
          today={today}
          weekStart={weekStart}
          {...(past ? { max: today } : { min: today })}
          label="Inny dzień"
          text={isFar ? shortDay(value) : "Inny dzień"}
          shortcuts={[
            { label: "Dziś", date: today },
            { label: past ? "Wczoraj" : "Jutro", date: neighbor },
          ]}
          className={cn(
            "ml-auto h-7 flex-none gap-1.5 border-0 bg-transparent px-2 text-[13px] font-medium text-[#2f5239] shadow-none hover:bg-black/[.04] hover:text-[#2f5239] has-[>svg]:px-2",
            isFar && "bg-[#18181b] text-white hover:bg-[#18181b] hover:text-white",
          )}
        />
      </div>
    </>
  );
}

// The difficulty is required and empty at first; `missing` = an attempt to save without it
export function HowFields({
  difficulty,
  onDifficulty,
  missing,
  note,
  onNote,
  placeholder,
  children,
  footer,
}: {
  difficulty: number | null;
  onDifficulty: (n: number | null) => void;
  missing: boolean;
  note: string;
  onNote: (t: string) => void;
  placeholder: string;
  children?: ReactNode;
  footer?: ReactNode;
}) {
  return (
    <>
      <RequiredRpe value={difficulty} onChange={onDifficulty} missing={missing} ends />
      {children}
      <label className={cn(FLD, "mt-2 flex-none")}>
        <span className={LBL}>
          Notatka <span className="text-[#52525b]">opcjonalnie</span>
        </span>
        <Textarea
          rows={2}
          maxLength={1000}
          placeholder={placeholder}
          className="min-h-[72px] resize-y rounded-[6px] border-black/10 px-2.5 py-2 text-sm leading-5"
          value={note}
          onChange={(e) => onNote(e.target.value)}
        />
      </label>
      {footer}
    </>
  );
}

export function RequiredRpe({ value, onChange, missing, ends = false }: { value: number | null; onChange: (n: number | null) => void; missing: boolean; ends?: boolean }) {
  const errorId = useId();
  const showError = missing && value === null;
  return (
    <>
      <span className={LBL}>
        Trudność <span className="text-[#52525b]">· {value === null ? "wybierz od 1 do 10" : difficultyText(value)}</span>
      </span>
      <RpeScale value={value} onChange={onChange} required invalid={showError} describedBy={showError ? errorId : undefined} />
      {ends && (
        <span aria-hidden="true" className="-mt-1 flex flex-none justify-between text-xs text-muted-foreground">
          <span>bardzo lekko</span>
          <span>maksymalnie</span>
        </span>
      )}
      {showError && (
        <p id={errorId} role="alert" className={FERR}>
          Wybierz trudność, żeby zapisać trening.
        </p>
      )}
    </>
  );
}

// km null = a workout outside this week
export function WeekAfter({ km, goal, kcal }: { km: number | null; goal: number | null; kcal: string }) {
  if (km === null && !kcal) return null;
  return (
    <div className="mt-1 flex-none rounded-[8px] bg-[#fafaf8] px-3.5 pt-2.5 pb-3">
      <span className="flex flex-wrap gap-1 text-[13px] leading-5">
        {km !== null && (
          <span>
            Ten tydzień po zapisie: <b className="font-mono font-semibold tabular-nums">{`${formatNumber(km)}${goal ? ` z ${formatNumber(goal)}` : ""} km`}</b>
          </span>
        )}
        <span className="ml-auto font-mono text-muted-foreground tabular-nums">{kcal}</span>
      </span>
      {km !== null && goal && (
        <span aria-hidden="true" className="mt-1.5 block h-1.5 overflow-hidden rounded-full bg-[#e4e4e7]">
          <i className="block h-full rounded-full bg-[#3f7350]" style={{ width: `${Math.min(100, (km / goal) * 100)}%` }} />
        </span>
      )}
    </div>
  );
}
