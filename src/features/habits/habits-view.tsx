"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Moon, Plus } from "lucide-react";
import { toast } from "sonner";

import type { IsoDate } from "@/components/controls/calendar-math";
import { ModuleHeader } from "@/components/shell/module-header";
import { Button } from "@/components/ui/button";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { useDeferredDelete } from "@/features/calendar/use-deferred-delete";
import { useUndoToast } from "@/features/sport/sport-dialog";
import { SEG, SEG_ITEM } from "@/features/sport/sport-filters";
import { useSportClock } from "@/features/sport/use-sport-clock";
import { shortDay } from "@/features/sport/week-model";
import { formatClockTime } from "@/lib/time/timezones";
import { cn } from "@/lib/utils";
import { deleteHabit, setHabitArchived, setHabitPinned, setHabitReminder, undoHabitArchive } from "./actions";
import { dayState } from "./habit-day-toggle";
import { HabitDialog } from "./habit-dialog";
import { HabitHeatmap } from "./habit-heatmap";
import { formatQty } from "./habit-qty-popover";
import { HabitsDayAxis } from "./habits-day-axis";
import { READING, HabitsEmpty, type HabitPreset } from "./habits-empty";
import { HabitsReadouts } from "./habits-readouts";
import { InsightPanel, LastNight } from "./habits-side";
import { HabitsTable } from "./habits-table";
import { sleepInsight } from "./insight";
import type { HabitsPageData } from "./load-habits";
import { archivedSince, canCheck, isMinutes, type Habit } from "./model";
import { dayAxis, dayLead, dueToday, habitReadouts } from "./overview-model";
import { eveningReminder, nightLog, nightToLog, type HabitRange } from "./sleep";
import { SleepDialog } from "./sleep-dialog";
import { SleepPanel } from "./sleep-panel";
import { archivedChoices } from "./text";
import { useHabitsStore, type DayValue } from "./use-habits-store";

const SAVE_ERROR = "Nie udało się zapisać. Spróbuj ponownie.";
const RANGES: HabitRange[] = [7, 14, 30];
const ENTRANCE = "animate-[rh-rise_.6s_cubic-bezier(.16,1,.3,1)_both]";

export function HabitsView({
  data,
  initialTab,
  openOnLoad,
}: {
  data: HabitsPageData;
  // The web shows everything at once, so the address only keeps this parameter
  initialTab: "sen" | null;
  // From the address: a new habit, the ready reading preset (from Learn) or a sleep entry
  openOnLoad: "nawyk" | "czytanie" | "sen" | null;
}) {
  const { today, weekStart, clock } = data;
  const bedtime = data.sleepBedtime ?? "23:00";
  // After midnight the clock refreshes the page data, so today always comes from the server
  const { nowMin } = useSportClock({ today, nowMin: data.nowMin, timezone: data.timezone });
  const { checks, progress, save } = useHabitsStore(data);
  const [range, setRange] = useState<HabitRange>(14);
  // The day changed by the user ("habit|date"); its checkbox and square bounce once
  const [bounceId, setBounceId] = useState<string | null>(null);
  const undoToast = useUndoToast();
  const table = useRef<HTMLDivElement>(null);

  // A habit being deleted leaves the whole screen at once; the server gets the delete after 5 s or on leaving
  const deferred = useDeferredDelete<{ id: string }>({ commit: (j) => deleteHabit(j.id) });
  const habits = data.habits.filter((h) => !deferred.hidden.some((j) => j.id === h.id));
  // Archived habits leave the lists, but their history stays in the heatmap
  const active = habits.filter((h) => archivedSince(h, today) === null);
  const archivedCount = habits.length - active.length;
  const shownOnToday = active.filter((h) => h.showOnToday).length;
  const isEmpty = habits.length === 0 && data.sleepLogs.length === 0;

  const [dialog, setDialog] = useState<
    { kind: "habit"; habit?: Habit; preset?: HabitPreset } | { kind: "sleep"; date: IsoDate } | null
  >(null);
  const { push, replace } = useRouter();

  const { flush } = deferred;
  const onNewHabit = useCallback(
    (preset?: HabitPreset) => {
      // A habit being deleted must not take a place in the limit of the new one
      void flush();
      setDialog({ kind: "habit", preset });
    },
    [flush],
  );
  const onNight = useCallback((date: IsoDate) => setDialog({ kind: "sleep", date }), []);
  const newNight = nightToLog(data.sleepLogs, today);

  // Open the dialog (also in a running view), then clear the address, so that neither a refresh nor going back opens it
  // again; the other parameter (tab) stays.
  useEffect(() => {
    if (!openOnLoad) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- opening the dialog reacts to an address parameter
    if (openOnLoad === "sen") onNight(newNight);
    else onNewHabit(openOnLoad === "czytanie" ? READING : undefined);
    replace(initialTab ? `/nawyki?tab=${initialTab}` : "/nawyki");
  }, [openOnLoad, initialTab, newNight, onNewHabit, onNight, replace]);
  const closeDialog = (open: boolean) => {
    if (open) return;
    setDialog(null);
    // A dialog opened from a row menu has nowhere to return the focus, because the menu item is already gone
    if (dialog?.kind === "habit" && dialog.habit) window.setTimeout(() => table.current?.focus({ preventScroll: true }));
  };

  // The undo returns exactly the previous state (also a partial amount). One message per habit day; today's square
  // (`quiet`) shows none.
  function changeDay(h: Habit, date: IsoDate, value: DayValue, quiet: boolean) {
    const before = dayState(h, checks, progress, date, today);
    // A checked day may have more minutes than the goal, so entering the goal is a change too
    if (before.done === value.done && before.qty === value.qty && !(value.done && isMinutes(h.goalUnit ?? null))) return;
    const id = `${h.id}|${date}`;
    const saveValue = (v: DayValue) => {
      setBounceId(id);
      const saving = save(h.id, date, v);
      void saving.then(({ ok }) => {
        if (ok) return;
        toast.dismiss(id);
        // Going back to the previous state is not a check, so it does not bounce
        setBounceId((previous) => (previous === id ? null : previous));
      });
      return saving;
    };
    const undoes = saveValue(value);
    if (quiet) {
      // An older undo of this day would restore an outdated state
      toast.dismiss(id);
      return;
    }
    const partial = !value.done && value.qty ? `${formatQty(value.qty)} z ${formatQty(h.goalQty ?? 0)} ${h.goalUnit}` : null;
    toast(
      date === today
        ? partial
          ? `„${h.name}”: ${partial}`
          : `${value.done ? "Odhaczono" : "Cofnięto"} „${h.name}”`
        : `„${h.name}”, ${shortDay(date)}: ${partial ?? (value.done ? "odhaczone" : "cofnięte")}`,
      {
        id,
        // The server will not take back checks outside the current plan
        action: canCheck(h, date, today)
          ? { label: "Cofnij", onClick: () => void saveValue(before.done ? { done: true, qty: null, undoes } : { done: false, qty: before.qty }) }
          : undefined,
      },
    );
  }

  async function archive(h: Habit) {
    const result = await setHabitArchived(h.id, true).catch(() => null);
    if (!result?.ok) return void toast.error(result?.message ?? SAVE_ERROR);
    // The row is about to disappear together with the menu button that has the focus
    if (table.current?.contains(document.activeElement)) table.current.focus({ preventScroll: true });
    const { undo } = result;
    undoToast(`Zarchiwizowano „${h.name}”`, undo && (() => undoHabitArchive(h.id, undo)));
  }

  async function togglePin(h: Habit) {
    const result = await setHabitPinned(h.id, !h.pinned).catch(() => null);
    if (!result?.ok) return void toast.error(result?.message ?? SAVE_ERROR);
    undoToast(`${h.pinned ? "Odpięto" : "Przypięto"} „${h.name}”`, () => setHabitPinned(h.id, h.pinned ?? false));
  }

  const remindAt = eveningReminder(bedtime);
  async function remind(h: Habit) {
    const result = await setHabitReminder(h.id, remindAt).catch(() => null);
    if (!result?.ok) {
      toast.error(result?.message ?? SAVE_ERROR);
      return false;
    }
    const time = formatClockTime(Number(remindAt.slice(0, 2)), Number(remindAt.slice(3)), clock);
    const undo = () => setHabitReminder(h.id, h.remindAt);
    if (data.habitPushOn) undoToast(`Przypomnienie o ${time}: „${h.name}”`, undo);
    // Without the habit name: next to two buttons a long one does not fit in the toast
    else
      undoToast(`Zapisano na ${time}, ale powiadomienia o nawykach są wyłączone.`, undo, {
        label: "Ustawienia",
        onClick: () => push("/ustawienia/powiadomienia"),
      });
    return true;
  }

  const lastNight = nightLog(data.sleepLogs, today);
  const axis = dayAxis({ habits: active, checks, sleep: lastNight, bedtime, today, nowMin, weekStart });
  const lead = dayLead({ due: [...axis.allDay, ...axis.timed], nowMin, clock, bedtime });
  const readouts = habitReadouts({
    habits,
    checks,
    sleepLogs: data.sleepLogs,
    today,
    nowMin,
    weekStart,
    clock,
    range,
    goalMin: data.sleepGoalMin,
  });
  const insight = sleepInsight(habits, checks, data.sleepLogs, today);

  return (
    <>
      <div data-testid="web-habits" className="flex min-w-0 flex-col">
        <ModuleHeader
          ask
          title="Nawyki i sen"
          webAction={
            <>
              <Button asChild variant="ghost" className="gap-0">
                <Link href="/nawyki/archiwum">
                  Archiwum
                  <span className="ml-3 grid h-5 min-w-5 place-items-center rounded-md bg-[#f4f4f5] px-1.5 font-mono text-xs text-[#52525b]">
                    {archivedCount}
                  </span>
                </Link>
              </Button>
              <Button
                variant="outline"
                className="gap-1.5 border-black/10 bg-white hover:bg-[#f6f6f6] hover:text-foreground has-[>svg]:px-4"
                onClick={() => onNight(newNight)}
              >
                <Moon aria-hidden="true" className="size-[15px]" />
                Wpis snu
              </Button>
              <Button className="gap-1.5 shadow-none has-[>svg]:px-4" onClick={() => onNewHabit()}>
                <Plus aria-hidden="true" className="size-[15px]" />
                Dodaj nawyk
              </Button>
            </>
          }
        />

        <div className="box-border flex w-full flex-col gap-4 px-7 pt-6 pb-10">
          <div className={cn("flex flex-wrap items-end justify-between gap-4", ENTRANCE)}>
            <div>
              <span className="kk">
                {`:: 01 · Nawyki i sen · ${shortDay(today)} · teraz ${formatClockTime(Math.floor(nowMin / 60), nowMin % 60, clock)}`}
              </span>
              <h2 className="m-0 mt-1.5 font-[family-name:var(--font-dm-sans)] text-[44px] leading-[46px] font-medium tracking-[-.04em]">
                Nawyki<span className="text-[#8a8a86]"> / i sen</span>
              </h2>
              <p className="m-0 mt-1.5 text-sm leading-5 text-[#52525b]">
                {isEmpty
                  ? "Nowe konto · dodaj pierwszy nawyk albo zapisz sen"
                  : [lead.left, lead.next].filter(Boolean).join(" · ")}
              </p>
            </div>
            {!isEmpty && (
              <ToggleGroup
                type="single"
                aria-label="Zakres"
                value={String(range)}
                onValueChange={(v) => v && setRange(Number(v) as HabitRange)}
                className={SEG}
              >
                {RANGES.map((n) => (
                  <ToggleGroupItem key={n} value={String(n)} className={cn(SEG_ITEM, "text-sm")}>
                    {`${n} dni`}
                  </ToggleGroupItem>
                ))}
              </ToggleGroup>
            )}
          </div>

          {isEmpty ? (
            <HabitsEmpty goalMin={data.sleepGoalMin} clock={clock} onNewHabit={onNewHabit} onNewSleep={() => onNight(newNight)} />
          ) : (
            <>
              <div className={cn("[animation-delay:40ms]", ENTRANCE)}>
                <HabitsReadouts items={readouts} />
              </div>
              <div className={cn("[animation-delay:80ms]", ENTRANCE)}>
                <HabitsDayAxis
                  axis={axis}
                  left={lead.left}
                  checks={checks}
                  progress={progress}
                  sleep={lastNight}
                  bedtime={bedtime}
                  today={today}
                  nowMin={nowMin}
                  clock={clock}
                  onChange={(h, v) => changeDay(h, today, v, false)}
                />
              </div>
              <div className="grid grid-cols-[minmax(0,1fr)_340px] items-start gap-4 max-[1100px]:grid-cols-1">
                <div className="flex min-w-0 flex-col gap-4">
                  <div ref={table} tabIndex={-1} className={cn("outline-none [animation-delay:120ms]", ENTRANCE)}>
                    <HabitsTable
                      habits={active}
                      checks={checks}
                      progress={progress}
                      series={data.series}
                      today={today}
                      weekStart={weekStart}
                      clock={clock}
                      pop={bounceId}
                      onPopEnd={() => setBounceId(null)}
                      onChange={(h, date, v, quiet) => {
                        changeDay(h, date, v, quiet);
                        // A checked row leaves the left tab together with the focus
                        window.setTimeout(() => document.activeElement === document.body && table.current?.focus({ preventScroll: true }));
                      }}
                      onNew={() => onNewHabit()}
                      onEdit={(habit) => setDialog({ kind: "habit", habit })}
                      onArchive={(h) => void archive(h)}
                      onDelete={(h) => {
                        deferred.schedule({ id: h.id }, `Usunięto „${h.name}”`);
                        // The menu button disappears together with the row
                        table.current?.focus({ preventScroll: true });
                      }}
                      onPin={(h) => void togglePin(h)}
                    />
                  </div>
                  <div className={cn("[animation-delay:160ms]", ENTRANCE)}>
                    <HabitHeatmap habits={habits} checks={checks} today={today} weekStart={weekStart} />
                  </div>
                </div>
                <aside className="flex min-w-0 flex-col gap-4">
                  <div className={cn("[animation-delay:100ms]", ENTRANCE)}>
                    <LastNight log={lastNight} today={today} bedtime={bedtime} clock={clock} onEdit={() => onNight(today)} onNew={() => onNight(newNight)} />
                  </div>
                  <div className={cn("[animation-delay:140ms]", ENTRANCE)}>
                    <InsightPanel
                      insight={insight}
                      goalMin={data.sleepGoalMin}
                      remindAt={remindAt}
                      clock={clock}
                      pending={insight.state === "ready" && dueToday(insight.habit, checks, today, weekStart) && !checks.get(insight.habit.id)?.has(today)}
                      onRemind={remind}
                    />
                  </div>
                  <div className={cn("[animation-delay:180ms]", ENTRANCE)}>
                    <SleepPanel logs={data.sleepLogs} today={today} range={range} goalMin={data.sleepGoalMin} bedtime={bedtime} clock={clock} onNight={onNight} />
                  </div>
                </aside>
              </div>
            </>
          )}
        </div>
      </div>

      {dialog?.kind === "habit" && (
        <HabitDialog
          open
          onOpenChange={closeDialog}
          habit={dialog.habit}
          preset={dialog.preset}
          weekStart={weekStart}
          clock={clock}
          today={today}
          series={data.series}
          archived={dialog.habit ? [] : archivedChoices(habits, checks, today, weekStart)}
          othersOnToday={shownOnToday - (dialog.habit?.showOnToday ? 1 : 0)}
        />
      )}
      {dialog?.kind === "sleep" && (
        <SleepDialog
          // The key forces a fresh form on every opening for another date
          key={dialog.date}
          open
          onOpenChange={closeDialog}
          date={dialog.date}
          logs={data.sleepLogs}
          goalMin={data.sleepGoalMin}
          clock={clock}
          today={today}
        />
      )}
    </>
  );
}
