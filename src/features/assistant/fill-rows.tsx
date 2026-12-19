"use client";

// The fields of the card "Uzupełnij". What is chosen here is kept by the card, so that it survives a failed save.
import { useEffect, useState } from "react";

import { DatePicker } from "@/components/controls";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { sleepMinutes } from "@/features/habits/sleep";
import { hhmm, parseHour } from "@/features/sport/model";
import { cn } from "@/lib/utils";
import type { BlockDecision, FillCard, FilledRow } from "./changes/fill";
import { hours } from "./context/facts";
import { addDays } from "@/features/calendar/view-range";
import { shortDay } from "@/features/sport/week-model";
import { localDate } from "./chat-texts";
import type { ChatClock } from "./conversation-groups";

type Night = { sleptAt: string; wokeAt: string };
// By the row; hours as they were typed
export type Draft = Record<number, string | true | Night>;

const NO_NIGHT: Night = { sleptAt: "", wokeAt: "" };
const DECISIONS: [BlockDecision, string][] = [["done", "Zrobione"], ["partial", "Częściowo"], ["missed", "Niezrobione"]];

// null = not complete yet
function nightOf({ sleptAt, wokeAt }: Night) {
  const [slept, woke] = [parseHour(sleptAt), parseHour(wokeAt)];
  if (slept === null || woke === null || slept === woke) return null;
  const night = { sleptAt: hhmm(slept), wokeAt: hhmm(woke) };
  return { ...night, minutes: sleepMinutes(night.sleptAt, night.wokeAt)! };
}

// values: what "Zapisz" sends; isBroken: a night with only a part of its hours, which must not be dropped silently
export function readDraft(draft: Draft): { values: FilledRow[]; isBroken: boolean } {
  const rows = Object.entries(draft).map(([row, value]) => ({ row: Number(row), value: typeof value === "object" ? nightOf(value) : value }));
  return {
    isBroken: rows.some((r) => r.value === null),
    values: rows.flatMap(({ row, value }): FilledRow[] => (value === null ? [] : [{ row, value: typeof value === "object" ? { sleptAt: value.sleptAt, wokeAt: value.wokeAt } : (value as BlockDecision) }])),
  };
}

// The day of the screen goes stale in a window left open past midnight, and then "dziś" would name another day
function useToday({ today, timezone }: Pick<ChatClock, "today" | "timezone">) {
  const [shown, setShown] = useState(today);
  useEffect(() => {
    const look = () => setShown(localDate(new Date().toISOString(), timezone));
    const timer = setInterval(look, 30_000);
    window.addEventListener("focus", look);
    return () => {
      clearInterval(timer);
      window.removeEventListener("focus", look);
    };
  }, [timezone]);
  return shown;
}

export function FillRows({ card, draft, onChange, disabled, clock }: { card: FillCard; draft: Draft; onChange: (draft: Draft) => void; disabled: boolean; clock: ChatClock }) {
  const { gap, rows } = card;
  const set = (row: number, value: Draft[number] | null) => {
    const next = { ...draft };
    if (value === null) delete next[row];
    else next[row] = value;
    onChange(next);
  };
  const today = useToday(clock);
  const dayText = (date: string) => (date === today ? "dziś" : date === addDays(today, -1) ? "wczoraj" : shortDay(date));
  // A card can be older than today
  const firstDay = (min = "") => (min > today ? min : today);
  const dates = { today, weekStart: clock.weekStart, max: `${Number(today.slice(0, 4)) + 2}${today.slice(4)}`, size: "sm" as const };

  return (
    // The card around it is the named group already
    <fieldset role="none" disabled={disabled} className="m-0 min-w-0 border-0 p-0">
      {gap === "due" && rows.length > 1 && (
        <div className="flex min-h-10 items-center justify-between gap-2.5 border-t border-border bg-[#fafaf9] px-3.5 py-1.5 text-[12.5px] text-[#52525b]">
          Jeden termin dla wszystkich pustych
          <DatePicker {...dates} ariaLabel="Ustaw wszystkie puste na jeden dzień" placeholder="Wszystkie na…" value={null} min={firstDay()} onChange={(date) => date && onChange({ ...Object.fromEntries(rows.flatMap((r, i) => (date >= firstDay(r.min) ? [[i, date]] : []))), ...draft })} />
        </div>
      )}
      {rows.map(({ label, date: day, detail: text, min, suggested }, i) => {
        const detail = [day && dayText(day), text].filter(Boolean).join(", ");
        const value = draft[i];
        const name = `${label}, ${detail}`;
        const night = value !== undefined && typeof value === "object" ? value : NO_NIGHT;
        const length = nightOf(night)?.minutes;
        const isBroken = gap === "nights" && value !== undefined && length === undefined;
        return (
          <div key={i} className="flex min-h-12 flex-wrap items-center gap-x-2.5 gap-y-1.5 border-t border-border px-3.5 py-2 text-[13.5px] leading-5">
            <span className="min-w-[35%] flex-1 break-words">
              {label}
              <span className="block text-[12.5px] leading-[18px] text-[#6b6b73]">{detail}</span>
            </span>
            {gap === "due" && (
              <span className="flex flex-none items-center gap-2">
                {suggested && suggested.value >= firstDay(min) && value === undefined && (
                  <Button type="button" variant="ghost" size="sm" aria-label={`${suggested.label}, wybierz dla: ${label}`} onClick={() => set(i, suggested.value)} className="h-7 px-2 text-[12.5px] font-normal text-[#2f5239] underline decoration-dotted underline-offset-2">
                    {suggested.label}
                  </Button>
                )}
                <DatePicker {...dates} ariaLabel={`Termin: ${name}${typeof value === "string" ? `, wybrany ${value.split("-").reverse().join(".")}` : ""}`} value={typeof value === "string" ? value : null} min={firstDay(min)} onChange={(date) => set(i, date)} className="min-w-[136px]" />
              </span>
            )}
            {gap === "blocks" && (
              <ToggleGroup type="single" variant="outline" size="sm" aria-label={name} disabled={disabled} value={typeof value === "string" ? value : ""} onValueChange={(v) => set(i, v || null)}>
                {DECISIONS.map(([key, text]) => (
                  <ToggleGroupItem key={key} value={key} className="h-7 px-2.5 text-[12.5px] font-normal data-[state=on]:bg-[#e3ede5] data-[state=on]:font-medium data-[state=on]:text-[#1d3527]">
                    {text}
                  </ToggleGroupItem>
                ))}
              </ToggleGroup>
            )}
            {gap === "habits" && <Checkbox aria-label={`Odhacz: ${name}`} checked={value === true} onCheckedChange={(checked) => set(i, checked === true || null)} className="mr-1" />}
            {gap === "nights" && (
              <span className="flex flex-none items-center gap-1.5">
                {(["sleptAt", "wokeAt"] as const).map((key) => (
                  <Input
                    key={key}
                    aria-label={`${key === "sleptAt" ? "Zaśnięcie" : "Pobudka"}: ${name}`}
                    aria-invalid={isBroken && parseHour(night[key]) === null}
                    placeholder={key === "sleptAt" ? "zaśnięcie" : "pobudka"}
                    autoComplete="off"
                    value={night[key]}
                    onChange={(e) => {
                      const next = { ...night, [key]: e.target.value };
                      set(i, next.sleptAt || next.wokeAt ? next : null);
                    }}
                    className="h-8 w-[84px] px-2 text-center font-sans text-[13px] tabular-nums"
                  />
                ))}
                <span className={cn("w-[52px] text-right font-mono text-[12.5px] tabular-nums", length === undefined ? "text-[#a1a1aa]" : "text-[#1d3527]")}>{length === undefined ? "— h" : hours(length)}</span>
              </span>
            )}
          </div>
        );
      })}
    </fieldset>
  );
}
