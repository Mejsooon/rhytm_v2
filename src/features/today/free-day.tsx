"use client";

// The mode banners above "Przebieg dnia": evening and free day. The free day saves its changes itself and shows toasts
// with "Cofnij".
import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

import type { IsoDate } from "@/components/controls/calendar-math";
import { LandscapeStrip } from "@/components/brand/landscape-strip";
import { Button } from "@/components/ui/button";
import { changeOccurrence, createBlock } from "@/features/calendar/actions";
import type { CategoryRow } from "@/features/calendar/load-calendar";
import type { Occurrence } from "@/features/calendar/occurrences";
import type { Checks, Habit } from "@/features/habits/model";
import type { ActionResult } from "@/lib/action-result";
import { formatClockTime } from "@/lib/time/timezones";
import { cn } from "@/lib/utils";
import { pendingLabel } from "./model";
import { todaySuggestions } from "./slots-model";
import { moveOccurrence, restoreOccurrence } from "./status-actions";
import type { TodayBlock } from "./status-model";
import { TemplateDialog } from "./template-dialog";
import { PASTEL } from "./today-stats";
import type { templateBlocks } from "./flow-model";

const SAVE_ERROR = "Nie udało się zapisać. Spróbuj ponownie.";
const BANNER = "mx-6 mb-2 overflow-hidden rounded-lg border px-4 py-3.5";
const STRIP = "-mx-4 -mt-3.5 mb-3.5";
const BTN = "h-9 rounded-md px-4";

export function EveningBanner({
  clock,
  pending,
  meals,
  tomorrow,
  onSummary,
}: {
  clock: string;
  pending: number;
  meals: number;
  tomorrow: { time: string; title: string } | null;
  onSummary: () => void;
}) {
  const settled = pending + meals === 0;
  const label = pendingLabel(pending, meals);
  const pendingText = `${label[0].toLocaleUpperCase("pl")}${label.slice(1)}. Zajmie to minutę.`;
  return (
    <div
      className={cn(
        BANNER,
        settled ? "border-[rgba(63,115,80,.3)] bg-[rgba(63,115,80,.06)]" : "border-[rgba(208,104,42,.3)] bg-[rgba(208,104,42,.05)]",
      )}
    >
      {settled && <LandscapeStrip time="night" className={STRIP} />}
      <div className="flex items-center justify-between gap-4">
        <div className="flex flex-col gap-0.5">
          <span className={cn("kk-12", settled ? "text-[#2f5239]" : "text-[#b45309]")}>Koniec dnia · {clock}</span>
          <b className="text-base font-semibold tracking-[-.01em]">{settled ? "Dzień podsumowany" : "Czas na podsumowanie"}</b>
          <p className="m-0 text-[13.5px] text-[#52525b]">
            {settled ? `Dobranoc.${tomorrow ? ` Jutro o ${tomorrow.time}: ${tomorrow.title}.` : ""}` : pendingText}
          </p>
        </div>
        {!settled && (
          <Button className={cn(BTN, "shadow-none")} onClick={onSummary}>
            Podsumuj dzień
          </Button>
        )}
      </div>
    </div>
  );
}

export function FreeDayBanner({
  today,
  nowMin,
  clock,
  blocks,
  occurrences,
  habits,
  checks,
  weekStart,
  categories,
  templates,
  weekdayName,
  onAdd,
}: {
  today: IsoDate;
  nowMin: number;
  clock: "24" | "12";
  blocks: TodayBlock[];
  occurrences: Occurrence[];
  habits: Habit[];
  checks: Checks;
  weekStart: "mon" | "sun";
  categories: CategoryRow[];
  templates: ReturnType<typeof templateBlocks>;
  weekdayName: string;
  onAdd: () => void;
}) {
  const router = useRouter();
  // Suggestions are computed once: after "Na dziś" the block is already on today and the model would not suggest it,
  // but the row has to stay with "Dodane"
  const [suggestions] = useState(() =>
    todaySuggestions({ blocks, habits, checks, weekStart, today, nowMin }).map((s) => ({
      s,
      b: blocks.find((b) => b.key === s.key) ?? null,
      isSeries: occurrences.find((o) => o.key === s.key)?.recurring ?? false,
    })),
  );
  // Added in this session: the undo of each suggestion
  const [added, setAdded] = useState<Record<string, () => Promise<ActionResult>>>({});
  const [templateOpen, setTemplateOpen] = useState(false);
  const [busyKey, setBusyKey] = useState<string | null>(null);

  const time = (min: number) => formatClockTime(Math.floor(min / 60) % 24, min % 60, clock);
  const minutesLeft = Math.max(0, 1380 - nowMin);
  const timeLeft = `${Math.floor(minutesLeft / 60) ? `${Math.floor(minutesLeft / 60)} h ` : ""}${minutesLeft % 60} min`;
  const colorOf = (categoryId: string | null, isHabit: boolean) => {
    if (isHabit) return "#3f7350";
    const category = categories.find((c) => c.id === categoryId);
    return category ? (PASTEL[category.color.toLowerCase()] ?? "#c4c4cc") : "#c4c4cc";
  };

  // The toast passes the undo directly: its closure holds the state from before adding, and the banner may be gone
  async function undo(key: string, title: string, revert = added[key]) {
    if (!revert) return;
    setBusyKey(key);
    const result = await revert().catch(() => null);
    setBusyKey(null);
    if (!result?.ok) {
      toast.error(result?.message ?? SAVE_ERROR);
      return;
    }
    setAdded((d) => {
      const rest = { ...d };
      delete rest[key];
      return rest;
    });
    toast(`„${title}” usunięte z dziś`, { duration: 6000 });
    router.refresh();
  }

  async function moveToToday(p: (typeof suggestions)[number]) {
    const { s, b, isSeries } = p;
    setBusyKey(s.key);
    let revert: (() => Promise<ActionResult>) | null = null;
    if (s.block && b) {
      const result = await moveOccurrence({ ...s.block, to: { date: today, startMin: s.startMin }, scope: "all" }).catch(() => null);
      if (result?.ok) {
        const block = s.block;
        const previous = {
          status: b.status === "done" || b.status === "partial" || b.status === "missed" ? b.status : null,
          reason: b.reason,
          decidedAt: b.decidedAt,
          moves: b.moves,
          movedAt: b.movedAt,
        };
        // A series occurrence keeps its key, a one-off block gets today's date
        revert = () =>
          restoreOccurrence({
            blockId: block.blockId,
            date: isSeries ? block.date : today,
            to: { date: b.day, startMin: b.startMin, durationMin: b.durationMin },
            status: previous,
          });
      } else toast.error(result?.message ?? SAVE_ERROR);
    } else {
      const result = await createBlock({
        title: s.title,
        categoryId: null,
        date: today,
        startMin: s.startMin,
        durationMin: s.durationMin,
        recurrence: null,
        note: "",
        remind: true,
      }).catch(() => null);
      if (result?.ok && result.id) {
        const id = result.id;
        revert = () => changeOccurrence({ blockId: id, date: today, scope: "this", delete: true, discard: true });
      } else toast.error((result && !result.ok && result.message) || SAVE_ERROR);
    }
    setBusyKey(null);
    if (!revert) return;
    const revertAdded = revert;
    setAdded((d) => ({ ...d, [s.key]: revertAdded }));
    toast(`„${s.title}” na dziś, ${time(s.startMin)}–${time(s.startMin + s.durationMin)}`, {
      duration: 6000,
      action: { label: "Cofnij", onClick: () => void undo(s.key, s.title, revertAdded) },
    });
    router.refresh();
  }

  return (
    <div className={cn(BANNER, "border-black/[.07] bg-black/[.02]")}>
      <LandscapeStrip time="day" className={STRIP} />
      <div className="flex items-center justify-between gap-4">
        <div className="flex flex-col gap-0.5">
          <span className="kk-12">Dziś bez bloków · {time(nowMin)}</span>
          <b className="text-base font-semibold tracking-[-.01em]">Wolny dzień</b>
          <p className="m-0 text-[13.5px] text-[#52525b]">
            {minutesLeft > 0
              ? `Nic nie zaplanowane. Odpocznij albo wstaw coś w wolny czas — od teraz do 23:00 masz ${timeLeft}.`
              : "Nic nie zaplanowane. Odpocznij."}
          </p>
        </div>
        <div className="flex flex-none gap-2">
          <Button className={cn(BTN, "shadow-none")} onClick={onAdd}>
            Dodaj blok
          </Button>
          <Button variant="outline" className={BTN} disabled={templates.length === 0} onClick={() => setTemplateOpen(true)}>
            Z szablonu dnia
          </Button>
        </div>
      </div>
      {suggestions.length > 0 && (
        <>
          <span className="kk-12 mt-3.5 mb-1.5 block">Podpowiedzi na dziś</span>
          <ul className="m-0 flex list-none flex-col border-t border-black/[.07] p-0">
            {suggestions.map((p) => {
              const on = p.s.key in added;
              return (
                <li
                  key={p.s.key}
                  className="grid min-h-11 grid-cols-[8px_minmax(0,180px)_minmax(0,1fr)_auto] items-center gap-3 border-b border-black/[.07] text-sm last:border-b-0"
                >
                  <i aria-hidden="true" className="size-2 rounded-[3px]" style={{ background: colorOf(p.s.categoryId, p.s.habitId !== null) }} />
                  <b className="truncate font-medium">{p.s.title}</b>
                  <span className={cn("font-mono text-xs text-muted-foreground", on && "text-[#2f5239]")}>
                    {on ? `dodane na dziś · ${time(p.s.startMin)}–${time(p.s.startMin + p.s.durationMin)}` : p.s.meta}
                  </span>
                  <Button
                    variant="outline"
                    size="sm"
                    aria-pressed={on}
                    disabled={busyKey === p.s.key}
                    className="h-8 px-3 aria-pressed:border-[rgba(63,115,80,.35)] aria-pressed:bg-[rgba(63,115,80,.08)] aria-pressed:text-[#2f5239]"
                    onClick={() => void (on ? undo(p.s.key, p.s.title) : moveToToday(p))}
                  >
                    {on ? "Dodane" : "Na dziś"}
                  </Button>
                </li>
              );
            })}
          </ul>
        </>
      )}
      {templateOpen && (
        <TemplateDialog
          items={templates}
          categories={categories}
          clock={clock}
          today={today}
          weekdayName={weekdayName}
          onClose={() => setTemplateOpen(false)}
        />
      )}
    </div>
  );
}
