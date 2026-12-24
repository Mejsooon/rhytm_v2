import { usePathname, useRouter } from "expo-router";
import { createContext, useContext, useEffect, useMemo, useState } from "react";
import { StyleSheet } from "react-native";

import type { IsoDate } from "@/components/controls/calendar-math";
import type { HabitPreset } from "@/features/habits/presets";
import type { Habit } from "@/features/habits/model";
import { nightLog, type SleepLog } from "@/features/habits/sleep";

import { run } from "~/auth/session";
import { Button } from "~/components/button";
import { Card } from "~/components/card";
import { Place } from "~/components/place";
import { Sheet, type SheetParts } from "~/components/sheet";
import { Txt } from "~/components/text";
import { useToast } from "~/components/toast";
import { useEntries } from "~/data/changes";
import { useScreen } from "~/data/screens";
import { useDeferred } from "~/data/use-deferred";
import { withChanges } from "~/screens/today/day";
import { colors } from "~/theme";
import { useNow } from "~/utils/use-now";

import { amountParts } from "./amount-sheet";
import { deleteParts, limitParts } from "./delete-sheet";
import { draftOf, newDraft } from "./form-model";
import { formParts } from "./habit-form";
import { type Habits, type LoadedHabits, readHabits } from "./model";
import type { Night } from "./night-model";
import { nightParts } from "./night-sheet";
import { afterCheckOffs, type HabitActions, useHabitActions } from "./use-habit-actions";

type NewSheet = { name: "form"; habit: Habit | null; preset?: HabitPreset } | { name: "amount"; habit: Habit; day: IsoDate } | { name: "delete"; habit: Habit; isForever: boolean } | { name: "night"; date: IsoDate; first: IsoDate; log: SleepLog | null; drafts: Partial<Record<IsoDate, Night>> } | { name: "limit" };

type Value = {
  data: LoadedHabits;
  habits: Habits;
  actions: HabitActions;
  addHabit: (preset?: HabitPreset) => void;
  editHabit: (habit: Habit) => void;
  askAmount: (habit: Habit, day: IsoDate) => void;
  askDelete: (habit: Habit, isForever: boolean) => void;
  openNight: (date: IsoDate) => void;
  archive: (habit: Habit) => void;
  restore: (habit: Habit) => void;
  goToList: () => void;
  // null: the last loading has not failed
  retry: (() => void) | null;
  // Deleted or archived here: its details are closing
  leavingId: string | null;
};
const HabitsContext = createContext<Value | null>(null);
export function useHabits(): Value {
  const value = useContext(HabitsContext);
  if (!value) throw new Error("Outside of HabitsProvider");
  return value;
}

const send = (id: string) => afterCheckOffs(id, () => run("deleteHabit", id));
const keyOf = (id: string) => id;
let nextId = 1;
// For answers that come after the user has moved on
let openPath = "";

// One copy of the data for the list, the details and the archive: a change made on one is seen on the others at once
export function HabitsProvider({ children }: { children: React.ReactNode }) {
  const now = useNow();
  const { data: loaded, loadedAt, hasFailed, refresh } = useScreen("habits");
  const entries = useEntries();
  const deletes = useDeferred(send, keyOf, refresh);
  const hidden = deletes.hiding(loadedAt).join();
  const data = useMemo<LoadedHabits | null>(() => {
    if (!loaded) return null;
    const deleted = new Set(hidden.split(","));
    return withChanges({ ...loaded, habits: loaded.habits.filter(({ id }) => !deleted.has(id)), tasks: [], statuses: [] }, entries.values(), loadedAt);
  }, [loaded, loadedAt, entries, hidden]);

  if (!data) {
    return (
      <Place title="Nawyki">
        {hasFailed ? (
          <Failed what="nawyków" onRetry={() => void refresh()} />
        ) : (
          <Txt color={colors.secondary}>Wczytuję nawyki.</Txt>
        )}
      </Place>
    );
  }
  return (
    <Content data={data} now={now} hasFailed={hasFailed} refresh={refresh} flushDeletes={deletes.flush} onDelete={(habit) => deletes.remove(habit.id, `Przeniesiono do Kosza: ${habit.name}`)}>
      {children}
    </Content>
  );
}

export function Failed({ what, onRetry }: { what: string; onRetry: () => void }) {
  return (
    <Card style={styles.failed}>
      <Txt color={colors.secondary}>Nie udało się wczytać {what}. Sprawdź internet i spróbuj ponownie.</Txt>
      <Button label="Spróbuj ponownie" onPress={onRetry} />
    </Card>
  );
}

function Content({ data, now, hasFailed, refresh, flushDeletes, onDelete, children }: { data: LoadedHabits; now: Date; hasFailed: boolean; refresh: () => Promise<void>; flushDeletes: () => Promise<void>; onDelete: (habit: Habit) => boolean; children: React.ReactNode }) {
  const router = useRouter();
  const toast = useToast();
  const habits = useMemo(() => readHabits(data, now), [data, now]);
  const { today } = habits;

  const [sheet, setSheet] = useState<(NewSheet & { id: number }) | null>(null);
  const [openId, setOpenId] = useState(0);
  const show = (next: NewSheet) => {
    const id = nextId++;
    setSheet({ ...next, id });
    setOpenId(id);
  };
  // The one that was open when this was made: a late answer must not close a form opened since
  const close = () => setOpenId((id) => (id === sheet?.id ? 0 : id));

  // The entry as it was: after saving the sheet still shows it while it slides away
  const nightOf = (date: IsoDate) => nightLog(data.sleep?.logs ?? [], date);

  const actions = useHabitActions(data, today, refresh, flushDeletes, () => {
    // The form keeps what was typed: there the message is enough
    if (sheet?.name === "form" && openId === sheet.id) return false;
    show({ name: "limit" });
    return true;
  });
  const goToList = () => router.dismissTo("/nawyki");
  // Free ends at 10 active habits. The server guards it too, but the form should not be filled in for nothing.
  const withRoom = (act: () => void) => (habits.isFull ? show({ name: "limit" }) : act());
  const path = usePathname();
  useEffect(() => {
    openPath = path;
  }, [path]);
  const [leavingId, setLeavingId] = useState<string | null>(null);
  // A late answer must not take the user away from where they are now
  const leave = (id: string) => {
    close();
    setLeavingId(id);
    if (openPath === `/nawyki/${id}`) goToList();
  };

  const value: Value = {
    data,
    habits,
    actions,
    goToList,
    retry: hasFailed ? () => void refresh() : null,
    leavingId,
    addHabit: (preset) => withRoom(() => show({ name: "form", habit: null, preset })),
    editHabit: (habit) => show({ name: "form", habit }),
    askAmount: (habit, day) => show({ name: "amount", habit, day }),
    askDelete: (habit, isForever) => show({ name: "delete", habit, isForever }),
    openNight: (date) => show({ name: "night", date, first: date, log: nightOf(date), drafts: {} }),
    archive: (habit) => void actions.archive(habit, () => leave(habit.id)),
    restore: (habit) => withRoom(() => void actions.restore(habit)),
  };

  const partsOf = (current: NewSheet & { id: number }): SheetParts => {
    if (current.name === "limit")
      return limitParts(() => {
        close();
        toast("Plany: jeszcze nie działają w tej wersji aplikacji.");
      }, close);
    if (current.name === "night") {
      const { date, first, log, drafts } = current;
      return nightParts(current.id, {
        date,
        first,
        log,
        draft: drafts[date],
        today,
        goalMin: data.sleep?.goalMin ?? 480,
        clock: data.profile.clock,
        // As on the web: a night entered under the wrong date moves along, unless the other one has something of its own
        onDate: (next, entered) => {
          const kept = entered ? { ...drafts, [date]: entered } : drafts;
          const isMoved = kept[date] && !kept[next] && !nightOf(date) && !nightOf(next);
          show({ name: "night", date: next, first, log: nightOf(next), drafts: isMoved ? { ...kept, [next]: { ...kept[date]!, date: next } } : kept });
        },
        // The newest known entry, not the one from when the sheet was opened
        onSave: (night) => void actions.saveNight(night, nightOf(date), close),
      });
    }
    const { habit } = current;
    if (current.name === "form") {
      const others = habits.active.filter((other) => other.showOnToday && other.id !== habit?.id).length;
      return formParts(current.id, {
        habit,
        draft: habit ? draftOf(habit, data.series, today) : newDraft(others, current.preset),
        othersOnToday: others,
        data,
        habits,
        onRestore: (archived) => withRoom(() => void actions.restore(archived, close)),
        onSave: (draft) => void (habit ? actions.changeHabit(habit, draft, close) : actions.addHabit(draft, close)),
      });
    }
    if (current.name === "amount") {
      return amountParts(current.id, {
        habit: current.habit,
        day: current.day,
        data,
        today,
        onSave: (amount) => {
          close();
          actions.setAmount(current.habit, current.day, amount);
        },
      });
    }
    const { isForever } = current;
    return deleteParts(current.id, {
      habit: current.habit,
      isForever,
      data,
      today,
      onArchive: () => void actions.archive(current.habit, () => leave(current.habit.id)),
      onDelete: () => {
        if (isForever) void actions.wipe(current.habit, close);
        else if (onDelete(current.habit)) leave(current.habit.id);
      },
    });
  };
  const parts = sheet && partsOf(sheet);

  return (
    <HabitsContext value={value}>
      {children}
      {parts && (
        <Sheet open={sheet !== null && openId === sheet.id} onClose={close} title={parts.title} subtitle={parts.subtitle} isTall={parts.isTall}>
          {parts.body}
        </Sheet>
      )}
    </HabitsContext>
  );
}

const styles = StyleSheet.create({ failed: { padding: 20, gap: 14 } });
