"use client";

// The "Podsumuj dzień" dialog only displays and calls callbacks; the parent does the saving.
import { useRef, useState } from "react";
import { Dialog as DialogPrimitive } from "radix-ui";

import type { IsoDate } from "@/components/controls/calendar-math";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { WEEKDAYS, MONTHS_GENITIVE } from "@/features/calendar/pl";
import type { CategoryRow } from "@/features/calendar/load-calendar";
import { addDays, weekdayOf } from "@/features/calendar/view-range";
import type { MealToConfirm } from "@/features/food/load-food";
import { formatClockTime } from "@/lib/time/timezones";
import { cn } from "@/lib/utils";
import { pendingLabel } from "./model";
import { CHIP, STICKY_FOOTER } from "./move-dialog";
import { moveProposals, type BestSpan, type Busy, type Proposal } from "./slots-model";
import type { saveDaySummary } from "./status-actions";
import { MISS_REASONS, pendingBlocks, suggestion, type MissReason, type TodayBlock } from "./status-model";
import { PASTEL } from "./today-stats";

type SummaryItem = Parameters<typeof saveDaySummary>[0]["items"][number];
type Choice = { s: "done" | "missed" | "move"; reason: MissReason | null; slot: number };

const DAYS = ["pn", "wt", "śr", "czw", "pt", "sob", "nd"];

// A meal without a choice stays to be confirmed tomorrow, so it is not saved
export type MealChoice = { id: string; status: "eaten" | "skipped" };

export function DaySummaryDialog({
  blocks,
  meals = [],
  busy,
  best,
  today,
  nowMin,
  clock,
  evening,
  categories = [],
  onSave,
  onClose,
}: {
  blocks: TodayBlock[];
  meals?: MealToConfirm[];
  busy: Busy[];
  best?: BestSpan | null;
  today: IsoDate;
  nowMin: number;
  clock: "24" | "12";
  evening: boolean;
  categories?: CategoryRow[];
  onSave: (items: SummaryItem[], meals: MealChoice[]) => Promise<void>;
  onClose: () => void;
}) {
  const list = pendingBlocks(blocks, today);
  // Proposals are computed once per opening of the dialog
  const [proposals] = useState(
    () =>
      new Map<string, Proposal[]>(
        list.map((b) => [
          b.key,
          moveProposals({ durationMin: b.durationMin, sameStartMin: b.startMin, busy, today, nowMin, clock, best }),
        ]),
      ),
  );
  const [choices, setChoices] = useState<Record<string, Choice>>({});
  const [mealChoices, setMealChoices] = useState<Record<string, MealChoice["status"] | null>>({});
  const [changingKey, setChangingKey] = useState<string | null>(null);
  // The ref blocks a second click in the same frame, the state renders `disabled`
  const saving = useRef(false);
  const [submitting, setSubmitting] = useState(false);

  const slotsOf = (b: TodayBlock) => proposals.get(b.key) ?? [];
  // Without free slots "Przenieś" disappears and the default is "Niezrobione"
  const choiceOf = (b: TodayBlock): Choice => {
    if (choices[b.key]) return choices[b.key];
    const pick = suggestion(b).pick;
    return { s: pick === "move" && slotsOf(b).length === 0 ? "missed" : pick, reason: null, slot: 0 };
  };
  const update = (b: TodayBlock, patch: Partial<Choice>) =>
    setChoices((all) => ({ ...all, [b.key]: { ...(all[b.key] ?? choiceOf(b)), ...patch } }));

  const time = (min: number) => formatClockTime(Math.floor(min / 60) % 24, min % 60, clock);
  const yesterday = addDays(today, -1);
  const formatDay = (d: IsoDate) =>
    d === today ? "Dziś" : d === yesterday ? "Wczoraj" : `${DAYS[weekdayOf(d) - 1]} ${Number(d.slice(8))}.${Number(d.slice(5, 7))}`;
  const colorOf = (b: TodayBlock) => {
    const category = categories.find((c) => c.id === b.categoryId);
    return category ? (PASTEL[category.color.toLowerCase()] ?? "#c4c4cc") : "#c4c4cc";
  };

  const progressLabel = (b: TodayBlock) => {
    const total = b.tasksTotal + b.habitsTotal;
    if (total === 0) return "";
    const unit = b.habitsTotal === 0 ? "zadań" : b.tasksTotal === 0 ? "nawyków" : "zadań i nawyków";
    return ` · ${b.tasksDone + b.habitsDone}/${total} ${unit}`;
  };

  const n = list.length;
  const chosenMeals = meals.flatMap((m): MealChoice[] => {
    const status = mealChoices[m.id];
    return status ? [{ id: m.id, status }] : [];
  });
  const saveCount = n + chosenMeals.length;
  const pendingText = pendingLabel(n, meals.length);
  const description = evening
    ? `${WEEKDAYS[weekdayOf(today)]}, ${Number(today.slice(8))} ${MONTHS_GENITIVE[Number(today.slice(5, 7)) - 1]} · ${pendingText}`
    : `${pendingText} (z dziś i wczoraj)`;

  function markAllDone() {
    setChoices(Object.fromEntries(list.map((b) => [b.key, { ...choiceOf(b), s: "done" as const }])));
    // "Resztę": a meal already marked as skipped stays skipped
    setMealChoices((p) => Object.fromEntries(meals.map((m) => [m.id, p[m.id] ?? "eaten"])));
  }

  async function save() {
    if (saving.current) return;
    saving.current = true;
    setSubmitting(true);
    const items = list.map((b): SummaryItem => {
      const choice = choiceOf(b);
      if (choice.s === "done") return { blockId: b.blockId, date: b.origDate, status: "done" };
      if (choice.s === "missed") return { blockId: b.blockId, date: b.origDate, status: "missed", reason: choice.reason };
      const target = slotsOf(b)[choice.slot];
      return { blockId: b.blockId, date: b.origDate, status: "move", to: { date: target.date, startMin: target.startMin } };
    });
    try {
      await onSave(items, chosenMeals);
    } catch {
      // The parent shows the save error (toast); here only the button is unlocked
    } finally {
      saving.current = false;
      setSubmitting(false);
    }
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        className={cn(
          "flex max-h-[calc(100vh-48px)] w-[560px] flex-col gap-2.5 overflow-auto p-6 transition-[width] duration-300 ease-[cubic-bezier(.16,1,.3,1)] sm:max-w-[calc(100vw-48px)]",
          changingKey && "w-[900px]",
        )}
      >
        <DialogTitle className="text-lg leading-6 font-medium tracking-[-.01em]">Podsumuj dzień</DialogTitle>
        <DialogPrimitive.Description className="m-0 mb-1.5 text-sm text-[#6b6b73]">{description}</DialogPrimitive.Description>
        {n + meals.length === 0 && (
          <p className="my-3 text-sm text-muted-foreground">Nic nie czeka na potwierdzenie.</p>
        )}
        {n > 0 && (
          <ul className="m-0 mt-1 flex list-none flex-col p-0">
            {list.map((b) => {
              const choice = choiceOf(b);
              const slots = slotsOf(b);
              const suggested = suggestion(b);
              const target = slots[choice.slot];
              const meta = `${formatDay(b.day)} ${time(b.startMin)}–${time(b.startMin + b.durationMin)}${progressLabel(b)}`;
              return (
                <li key={b.key} className="flex flex-col gap-2 border-t border-black/[.07] py-3 first:border-t-0">
                  <div className="flex min-w-0 items-baseline gap-2">
                    <i aria-hidden="true" className="size-2 flex-none self-center rounded-[3px]" style={{ background: colorOf(b) }} />
                    <b className="font-medium whitespace-nowrap">{b.title}</b>
                    <span className="truncate font-mono text-xs text-muted-foreground tabular-nums">{meta}</span>
                  </div>
                  <div className="flex flex-wrap items-center gap-3">
                    <ToggleGroup
                      type="single"
                      variant="outline"
                      aria-label={`Status: ${b.title}`}
                      value={choice.s}
                      // A single ToggleGroup allows clearing the choice (""), but a status must stay
                      onValueChange={(s) => s && update(b, { s: s as Choice["s"] })}
                    >
                      <ToggleGroupItem value="done" className="h-8 px-3">
                        Zrobione
                      </ToggleGroupItem>
                      <ToggleGroupItem value="missed" className="h-8 px-3">
                        Niezrobione
                      </ToggleGroupItem>
                      {slots.length > 0 && (
                        <ToggleGroupItem value="move" className="h-8 px-3">
                          Przenieś
                        </ToggleGroupItem>
                      )}
                    </ToggleGroup>
                    <span className="text-[12.5px] text-muted-foreground">{`Sugestia: ${suggested.verdict} — ${suggested.detail}`}</span>
                  </div>
                  {choice.s === "missed" && (
                    <ToggleGroup
                      type="single"
                      aria-label={`Powód: ${b.title}`}
                      value={choice.reason ?? ""}
                      // A second click on the selected reason clears it ("" = no reason)
                      onValueChange={(r) => update(b, { reason: (r || null) as MissReason | null })}
                      spacing={1.5}
                      className="flex-wrap"
                    >
                      {(Object.keys(MISS_REASONS) as MissReason[]).map((r) => (
                        <ToggleGroupItem key={r} value={r} className={CHIP}>
                          {MISS_REASONS[r]}
                        </ToggleGroupItem>
                      ))}
                    </ToggleGroup>
                  )}
                  {choice.s === "move" && target && changingKey !== b.key && (
                    <div className="flex items-center gap-2 text-[13px]">
                      <span className="kk-12">Na</span>
                      <b className="font-medium whitespace-nowrap tabular-nums">{target.label}</b>
                      <Button type="button" variant="ghost" size="sm" className="h-8 px-3" onClick={() => setChangingKey(b.key)}>
                        Zmień termin
                      </Button>
                    </div>
                  )}
                  {choice.s === "move" && changingKey === b.key && (
                    <div role="group" aria-label={`Wolne terminy: ${b.title}`} className="grid grid-cols-3 gap-1.5">
                      {slots.map((p, i) => (
                        <button
                          key={`${p.date}:${p.startMin}`}
                          type="button"
                          aria-pressed={i === choice.slot}
                          onClick={() => {
                            update(b, { slot: i });
                            setChangingKey(null);
                          }}
                          className={cn(
                            "flex cursor-pointer flex-col items-start gap-0.5 rounded-md border border-black/[.07] bg-white px-2 py-1.5 text-left whitespace-nowrap transition-colors outline-none hover:bg-black/[.03] focus-visible:shadow-focus",
                            i === choice.slot && "border-[#18181b] shadow-[inset_0_0_0_1px_#18181b]",
                          )}
                        >
                          <b className="text-[12.5px] font-medium tabular-nums">{p.label}</b>
                          <small className="text-xs text-muted-foreground">{p.why}</small>
                        </button>
                      ))}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
        {meals.length > 0 && (
          <div className={cn("flex flex-col", n > 0 && "mt-1 border-t border-black/[.07] pt-3")}>
            <span className="kk-12">Posiłki do potwierdzenia</span>
            <ul className="m-0 mt-1 flex list-none flex-col p-0">
              {meals.map((m) => (
                <li key={m.id} className="flex items-center justify-between gap-3 border-t border-black/[.07] py-2 first:border-t-0">
                  <div className="flex min-w-0 items-baseline gap-2">
                    <b className="truncate font-medium">{m.name}</b>
                    <span className="flex-none font-mono text-xs text-muted-foreground tabular-nums">{`${m.meal} · ${m.kcal} kcal`}</span>
                  </div>
                  <ToggleGroup
                    type="single"
                    variant="outline"
                    aria-label={`Posiłek: ${m.name}`}
                    value={mealChoices[m.id] ?? ""}
                    // A second click clears it: the meal has no decision again
                    onValueChange={(s) => setMealChoices((p) => ({ ...p, [m.id]: (s || null) as MealChoice["status"] | null }))}
                    className="flex-none"
                  >
                    <ToggleGroupItem value="eaten" className="h-8 px-3">
                      Zjedzone
                    </ToggleGroupItem>
                    <ToggleGroupItem value="skipped" className="h-8 px-3">
                      Pominięte
                    </ToggleGroupItem>
                  </ToggleGroup>
                </li>
              ))}
            </ul>
          </div>
        )}
        <div className={cn(STICKY_FOOTER, "items-center")}>
          {n + meals.length > 0 && (
            <Button type="button" variant="ghost" onClick={markAllDone}>
              Resztę oznacz jako zrobione
            </Button>
          )}
          <span className="flex-1" />
          <Button type="button" variant="outline" onClick={onClose}>
            Później
          </Button>
          <Button type="button" onClick={save} disabled={submitting || saveCount === 0}>
            {`Zapisz (${saveCount < n + meals.length ? `${saveCount} z ` : ""}${n + meals.length})`}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
