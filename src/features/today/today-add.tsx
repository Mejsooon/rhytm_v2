"use client";

// Adding on Today: the split button with its menu and the dialogs. today-view holds the dialogs' state; "Szybko dodaj…"
// opens the shell's dialog.
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ChevronDown, Plus } from "lucide-react";

import { ActionPopover, Kbd, MENU_ITEM } from "@/components/controls";
import { Button } from "@/components/ui/button";
import { BlockDialog, type BlockDialogInitial } from "@/features/calendar/block-dialog";
import { addDays } from "@/features/calendar/view-range";
import { useHealthConsent } from "@/features/health/health-gate";
import { HabitDialog } from "@/features/habits/habit-dialog";
import { activeSeries } from "@/features/habits/block-items";
import { archivedSince } from "@/features/habits/model";
import { nightToLog } from "@/features/habits/sleep";
import { SleepDialog } from "@/features/habits/sleep-dialog";
import { archivedChoices } from "@/features/habits/text";
import { ActivitySteps } from "@/features/sport/activity-steps";
import { runContext } from "@/features/sport/overview-model";
import { RunSteps } from "@/features/sport/run-steps";
import type { TodayData } from "./load-today";

export type AddWindow = "bieg" | "aktywnosc" | "sen" | null;

const BTN_P = "h-9 rounded-md px-4 shadow-none hover:bg-primary/90 has-[>svg]:px-3.5";

export function AddButton({
  onBlock,
  onWindow,
  onHabit,
  onGym,
}: {
  onBlock: () => void;
  onWindow: (dialog: AddWindow) => void;
  onHabit: () => void;
  onGym: () => void;
}) {
  const health = useHealthConsent();
  const [menu, setMenu] = useState(false);
  const menuButton = useRef<HTMLButtonElement>(null);
  const items: [string, () => void][] = [
    ["Szybko dodaj…", () => window.dispatchEvent(new CustomEvent("rhytm:quick-add", { detail: {} }))],
    ...(health
      ? ([
          ["Zapisz bieg", () => onWindow("bieg")],
          ["Rozpocznij trening", onGym],
          ["Dodaj aktywność", () => onWindow("aktywnosc")],
          ["Zapisz sen", () => onWindow("sen")],
        ] as [string, () => void][])
      : []),
    ["Nowy nawyk", onHabit],
  ];
  return (
    <div className="flex">
      <Button onClick={onBlock} className={`${BTN_P} rounded-r-none`}>
        <Plus size={15} aria-hidden="true" />
        Dodaj blok
      </Button>
      <ActionPopover
        open={menu}
        onOpenChange={setMenu}
        align="end"
        width={240}
        className="p-1"
        ariaLabel="Więcej sposobów dodawania"
        trigger={
          <Button ref={menuButton} aria-label="Więcej sposobów dodawania" className={`${BTN_P} w-8 rounded-l-none border-l border-l-white/20 px-0 has-[>svg]:px-0`}>
            <ChevronDown size={16} aria-hidden="true" />
          </Button>
        }
      >
        {items.map(([name, action], i) => (
          <button
            key={name}
            type="button"
            className={MENU_ITEM}
            onClick={() => {
              // The item disappears with the menu, so the dialog returns focus to this button
              menuButton.current?.focus();
              setMenu(false);
              action();
            }}
          >
            {name}
            {i === 0 && <Kbd className="ml-auto">Ctrl⇧K</Kbd>}
          </button>
        ))}
      </ActionPopover>
    </div>
  );
}

export function AddDialogs({
  data,
  clockText,
  dialog,
  setDialog,
  newBlock,
  setNewBlock,
  newHabit,
  setNewHabit,
}: {
  data: TodayData;
  clockText: string;
  dialog: AddWindow;
  setDialog: (dialog: AddWindow) => void;
  newBlock: BlockDialogInitial | null;
  setNewBlock: (b: BlockDialogInitial | null) => void;
  newHabit: boolean;
  setNewHabit: (o: boolean) => void;
}) {
  const router = useRouter();
  const { profile, today } = data;
  const sportProfile = {
    timezone: profile.timezone,
    weekStart: profile.weekStart,
    clock: profile.clock,
    weightKg: profile.weightKg,
    workoutsGoalOn: profile.workoutsGoalOn,
    weeklyWorkoutsGoal: profile.weeklyWorkoutsGoal,
    kmGoalOn: profile.kmGoalOn,
    weeklyKmGoal: profile.weeklyKmGoal,
  };
  const close = () => {
    setDialog(null);
    router.refresh();
  };
  return (
    <>
      {dialog === "bieg" && (
        <RunSteps
          date={today}
          start={clockText}
          today={today}
          profile={sportProfile}
          items={data.sportItems}
          {...runContext(data.sportItems, sportProfile, today)}
          // Templates and the week plan are in Sport, so the planning dialog opens there
          onPlan={({ runKind, distanceText }) => {
            setDialog(null);
            router.push(`/sport?${new URLSearchParams({ plan: addDays(today, 1), rodzaj: runKind ?? "easy", ...(distanceText && { km: distanceText }) })}`);
          }}
          onClose={close}
        />
      )}
      {dialog === "aktywnosc" && (
        <ActivitySteps date={today} start={clockText} today={today} profile={sportProfile} kinds={data.activityKinds} items={data.sportItems} onClose={close} />
      )}
      {dialog === "sen" && (
        <SleepDialog
          open
          onOpenChange={(open) => !open && close()}
          date={nightToLog(data.sleepLogs, today)}
          logs={data.sleepLogs}
          goalMin={profile.sleepGoalMin}
          clock={profile.clock}
          today={today}
        />
      )}
      {newBlock && (
        <BlockDialog
          mode="create"
          initial={newBlock}
          categories={data.categories}
          projects={data.projects}
          projectCategoryId={data.projectCategoryId}
          clock={profile.clock}
          weekStart={profile.weekStart}
          today={today}
          onSaved={() => {
            setNewBlock(null);
            // Block actions refresh only /kalendarz, so Today loads the data itself
            router.refresh();
          }}
          onCancel={() => setNewBlock(null)}
          // "Cofnij" in the toast deleted the block: Today loads the data itself
          onUndone={() => router.refresh()}
        />
      )}
      {newHabit && (
        <HabitDialog
          open
          onOpenChange={() => {
            setNewHabit(false);
            router.refresh();
          }}
          weekStart={profile.weekStart}
          clock={profile.clock}
          today={today}
          series={activeSeries(data.blocks, data.categories, today)}
          archived={archivedChoices(data.habits, data.checks, today, profile.weekStart)}
          othersOnToday={data.habits.filter((h) => h.showOnToday && archivedSince(h, today) === null).length}
        />
      )}
    </>
  );
}
