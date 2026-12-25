"use client";

// The fields of the card "Uzupełnij". What is chosen here is kept by the card, so that it survives a failed save.
import { useEffect, useState } from "react";

import { DatePicker } from "@/components/controls";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { parseHour } from "@/features/sport/model";
import { cn } from "@/lib/utils";
import { lastDue, type FillCard } from "./changes/fill";
import { DECISION_LABELS, fillDay, firstDay, nightOf, NO_NIGHT, withValue, type Draft } from "./changes/fill-draft";
import { hours } from "./context/facts";
import { localDate } from "./chat-texts";
import type { ChatClock } from "./conversation-groups";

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
  const set = (row: number, value: Draft[number] | null) => onChange(withValue(draft, row, value));
  const today = useToday(clock);
  const dates = { today, weekStart: clock.weekStart, max: lastDue(today), size: "sm" as const };

  return (
    // The card around it is the named group already
    <fieldset role="none" disabled={disabled} className="m-0 min-w-0 border-0 p-0">
      {gap === "due" && rows.length > 1 && (
        <div className="flex min-h-10 items-center justify-between gap-2.5 border-t border-border bg-[#fafaf9] px-3.5 py-1.5 text-[12.5px] text-[#52525b]">
          Jeden termin dla wszystkich pustych
          <DatePicker {...dates} ariaLabel="Ustaw wszystkie puste na jeden dzień" placeholder="Wszystkie na…" value={null} min={firstDay(undefined, today)} onChange={(date) => date && onChange({ ...Object.fromEntries(rows.flatMap((r, i) => (date >= firstDay(r.min, today) ? [[i, date]] : []))), ...draft })} />
        </div>
      )}
      {rows.map(({ label, date: day, detail: text, min, suggested }, i) => {
        const detail = [day && fillDay(day, today), text].filter(Boolean).join(", ");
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
                {suggested && suggested.value >= firstDay(min, today) && value === undefined && (
                  <Button type="button" variant="ghost" size="sm" aria-label={`${suggested.label}, wybierz dla: ${label}`} onClick={() => set(i, suggested.value)} className="h-7 px-2 text-[12.5px] font-normal text-[#2f5239] underline decoration-dotted underline-offset-2">
                    {suggested.label}
                  </Button>
                )}
                <DatePicker {...dates} ariaLabel={`Termin: ${name}${typeof value === "string" ? `, wybrany ${value.split("-").reverse().join(".")}` : ""}`} value={typeof value === "string" ? value : null} min={firstDay(min, today)} onChange={(date) => set(i, date)} className="min-w-[136px]" />
              </span>
            )}
            {gap === "blocks" && (
              <ToggleGroup type="single" variant="outline" size="sm" aria-label={name} disabled={disabled} value={typeof value === "string" ? value : ""} onValueChange={(v) => set(i, v || null)}>
                {DECISION_LABELS.map(([key, text]) => (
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
