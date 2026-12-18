"use client";

// Dodawanie na Dziś: przycisk dzielony „Dodaj blok” z menu „Więcej sposobów dodawania” i okna dodawania
// (bieg, aktywność, sen, nowy blok, nowy nawyk). Stan okien trzyma today-view; „Szybko dodaj…” otwiera okno powłoki.
import { useState } from "react";
import { useRouter } from "next/navigation";
import { ChevronDown, Plus } from "lucide-react";

import { ActionPopover, Kbd, MENU_ITEM } from "@/components/controls";
import { Button } from "@/components/ui/button";
import { BlockDialog, type BlockDialogInitial } from "@/features/calendar/block-dialog";
import { addDays } from "@/features/calendar/view-range";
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

// .btn.p z makiety CMTodayFlow (36 px, promień 6)
const BTN_P = "h-9 rounded-md px-4 shadow-none hover:bg-primary/90 has-[>svg]:px-3.5";

export function AddButton({
  onBlock,
  onWindow,
  onHabit,
  onGym,
}: {
  onBlock: () => void;
  onWindow: (okno: AddWindow) => void;
  onHabit: () => void;
  onGym: () => void;
}) {
  const [menu, setMenu] = useState(false);
  const pozycje: [string, () => void][] = [
    // Jedno okno szybkiego dodawania: to z powłoki (QuickAddHost)
    ["Szybko dodaj…", () => window.dispatchEvent(new CustomEvent("rhytm:quick-add", { detail: {} }))],
    ["Zapisz bieg", () => onWindow("bieg")],
    ["Rozpocznij trening", onGym],
    ["Dodaj aktywność", () => onWindow("aktywnosc")],
    ["Zapisz sen", () => onWindow("sen")],
    ["Nowy nawyk", onHabit],
  ];
  return (
    // Przycisk dzielony „Dodaj blok” + strzałka z menu (makieta: .btn.p)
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
        trigger={
          <Button aria-label="Więcej sposobów dodawania" className={`${BTN_P} w-8 rounded-l-none border-l border-l-white/20 px-0 has-[>svg]:px-0`}>
            <ChevronDown size={16} aria-hidden="true" />
          </Button>
        }
      >
        {pozycje.map(([nazwa, akcja], i) => (
          <button
            key={nazwa}
            type="button"
            className={MENU_ITEM}
            onClick={() => {
              setMenu(false);
              akcja();
            }}
          >
            {nazwa}
            {i === 0 && <Kbd className="ml-auto">Ctrl⇧K</Kbd>}
          </button>
        ))}
      </ActionPopover>
    </div>
  );
}

export function AddDialogs({
  data,
  zegar,
  okno,
  setOkno,
  nowyBlok,
  setNowyBlok,
  nowyNawyk,
  setNowyNawyk,
}: {
  data: TodayData;
  zegar: string;
  okno: AddWindow;
  setOkno: (okno: AddWindow) => void;
  nowyBlok: BlockDialogInitial | null;
  setNowyBlok: (b: BlockDialogInitial | null) => void;
  nowyNawyk: boolean;
  setNowyNawyk: (o: boolean) => void;
}) {
  const router = useRouter();
  const { profile, today } = data;
  const profilSportu = {
    timezone: profile.timezone,
    weekStart: profile.weekStart,
    clock: profile.clock,
    weightKg: profile.weightKg,
    workoutsGoalOn: profile.workoutsGoalOn,
    weeklyWorkoutsGoal: profile.weeklyWorkoutsGoal,
    kmGoalOn: profile.kmGoalOn,
    weeklyKmGoal: profile.weeklyKmGoal,
  };
  const zamknij = () => {
    setOkno(null);
    router.refresh();
  };
  return (
    <>
      {okno === "bieg" && (
        <RunSteps
          date={today}
          start={zegar}
          today={today}
          profile={profilSportu}
          items={data.sportItems}
          {...runContext(data.sportItems, profilSportu, today)}
          // Szablony i plan tygodnia są w Sporcie, więc tam otwiera się okno planowania
          onPlan={({ runKind, distanceText }) => {
            setOkno(null);
            router.push(`/sport?${new URLSearchParams({ plan: addDays(today, 1), rodzaj: runKind ?? "easy", ...(distanceText && { km: distanceText }) })}`);
          }}
          onClose={zamknij}
        />
      )}
      {okno === "aktywnosc" && (
        <ActivitySteps date={today} start={zegar} today={today} profile={profilSportu} kinds={data.activityKinds} items={data.sportItems} onClose={zamknij} />
      )}
      {okno === "sen" && (
        <SleepDialog
          open
          onOpenChange={(otwarte) => !otwarte && zamknij()}
          date={nightToLog(data.sleepLogs, today)}
          logs={data.sleepLogs}
          goalMin={profile.sleepGoalMin}
          clock={profile.clock}
          today={today}
        />
      )}
      {nowyBlok && (
        <BlockDialog
          mode="create"
          initial={nowyBlok}
          categories={data.categories}
          projects={data.projects}
          projectCategoryId={data.projectCategoryId}
          clock={profile.clock}
          weekStart={profile.weekStart}
          today={today}
          onSaved={() => {
            setNowyBlok(null);
            // Akcje bloku odświeżają tylko /kalendarz, więc Dziś pobiera dane sam
            router.refresh();
          }}
          onCancel={() => setNowyBlok(null)}
          // „Cofnij” w toaście usunął blok: Dziś pobiera dane sam
          onUndone={() => router.refresh()}
        />
      )}
      {/* Okno nowego nawyku z modułu Nawyki; akcja odświeża /dzis, a refresh dociąga dane od razu */}
      {nowyNawyk && (
        <HabitDialog
          open
          onOpenChange={() => {
            setNowyNawyk(false);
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
