"use client";

// Dodawanie na Dziś: przycisk dzielony „Dodaj blok” z menu „Więcej sposobów dodawania” i okna dodawania
// (szybkie dodawanie, bieg, aktywność, sen, nowy blok, nowy nawyk). Stan okien trzyma today-view.
import { useState } from "react";
import { useRouter } from "next/navigation";
import { ChevronDown, Plus } from "lucide-react";

import { ActionPopover, Kbd, MENU_ITEM } from "@/components/controls";
import { Button } from "@/components/ui/button";
import { BlockDialog, type BlockDialogInitial } from "@/features/calendar/block-dialog";
import { HabitDialog } from "@/features/habits/habit-dialog";
import { SleepDialog } from "@/features/habits/sleep-dialog";
import { activityKinds } from "@/features/sport/activities";
import { ActivityDialog } from "@/features/sport/activity-dialog";
import { RunDialog } from "@/features/sport/run-dialog";
import type { TodayData } from "./load-today";
import { QuickAddDialog } from "./quick-add-dialog";

export type AddWindow = "szybko" | "bieg" | "aktywnosc" | "sen" | null;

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
    ["Szybko dodaj…", () => onWindow("szybko")],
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
  teraz,
  okno,
  setOkno,
  tekstSzybki,
  setTekstSzybki,
  nowyBlok,
  setNowyBlok,
  nowyNawyk,
  setNowyNawyk,
  otworzNowyBlok,
  rozpocznijTrening,
}: {
  data: TodayData;
  zegar: string;
  teraz: number;
  okno: AddWindow;
  setOkno: (okno: AddWindow) => void;
  tekstSzybki: string;
  setTekstSzybki: (t: string) => void;
  nowyBlok: BlockDialogInitial | null;
  setNowyBlok: (b: BlockDialogInitial | null) => void;
  nowyNawyk: boolean;
  setNowyNawyk: (o: boolean) => void;
  otworzNowyBlok: () => void;
  rozpocznijTrening: () => Promise<void>;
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
      {okno === "szybko" && (
        <QuickAddDialog
          today={today}
          nowMin={teraz}
          templates={data.templates}
          kinds={activityKinds(data.activityKinds)}
          sleepLogs={data.sleepLogs}
          initialText={tekstSzybki}
          onClose={() => {
            setOkno(null);
            setTekstSzybki("");
          }}
          onFullForm={(typ) => {
            setOkno(typ === "run" ? "bieg" : typ === "other" ? "aktywnosc" : typ === "sleep" ? "sen" : null);
            if (typ === "block") otworzNowyBlok();
            if (typ === "habit") setNowyNawyk(true);
            if (typ === "gym") void rozpocznijTrening();
          }}
        />
      )}
      {okno === "bieg" && <RunDialog item={null} date={today} start={zegar} profile={profilSportu} onClose={zamknij} />}
      {okno === "aktywnosc" && (
        <ActivityDialog item={null} date={today} start={zegar} profile={profilSportu} kinds={data.activityKinds} onClose={zamknij} onDelete={zamknij} />
      )}
      {okno === "sen" && (
        <SleepDialog
          open
          onOpenChange={(otwarte) => !otwarte && zamknij()}
          date={today}
          logs={data.sleepLogs}
          goalMin={profile.sleepGoalMin}
          clock={profile.clock}
          weekStart={profile.weekStart}
          today={today}
        />
      )}
      {nowyBlok && (
        <BlockDialog
          mode="create"
          initial={nowyBlok}
          categories={data.categories}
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
      <HabitDialog
        open={nowyNawyk}
        onOpenChange={(otwarte) => {
          if (otwarte) return;
          setNowyNawyk(false);
          router.refresh();
        }}
        weekStart={profile.weekStart}
        clock={profile.clock}
        today={today}
      />
    </>
  );
}
