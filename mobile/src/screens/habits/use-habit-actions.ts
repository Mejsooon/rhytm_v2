import type { IsoDate } from "@/components/controls/calendar-math";
import { addDays } from "@/features/calendar/view-range";
import type { Habit } from "@/features/habits/model";
import { restoredNote } from "@/features/habits/text";
import type { HabitNoteRow } from "@/features/habits/load-habits";
import type { HabitState } from "@/features/phone/changes";
import { dm } from "@/features/travel/model";

import { run } from "~/auth/session";
import { useToast } from "~/components/toast";
import { record } from "~/data/changes";
import { useSend } from "~/data/use-send";
import { dayText, joined } from "~/screens/today/words";

import { blockOf, type Draft, inputOf } from "./form-model";
import { type Amount, amountText, dayName, isDone, type LoadedHabits, savedAmount, stateFor } from "./model";

export function useHabitActions(data: LoadedHabits, today: IsoDate, refresh: () => Promise<void>, onLimit: () => void) {
  const toast = useToast();
  const { send, submit, undoing } = useSend(refresh, "Nie wiemy, czy się zapisało. Sprawdź listę nawyków.", (result) => {
    if (!("limit" in result) || result.limit !== "habits") return false;
    onLimit();
    return true;
  });

  // Goes through the queue, so it works without the internet
  function setDay(habit: Habit, day: IsoDate, to: HabitState): () => void {
    const from = { done: isDone(data, habit, day), amount: savedAmount(data, habit, day) };
    return record({ kind: "habit", habitId: habit.id, date: day, title: habit.name, unit: habit.goalUnit ?? undefined, from, to });
  }
  const addNote = (habitId: string, day: IsoDate, text: string) => run("addHabitNote", habitId, day, text);

  return {
    toggle(habit: Habit, day: IsoDate) {
      const done = !isDone(data, habit, day);
      const undo = setDay(habit, day, { done, amount: null });
      toast(joined(`${done ? "Odhaczono" : "Cofnięto odhaczenie"}: ${habit.name}`, day !== today && (day === addDays(today, -1) ? "wczoraj" : dayText(day, today))), undo);
    },
    setDone(habit: Habit, day: IsoDate, done: boolean) {
      if (done === isDone(data, habit, day)) return;
      const undo = setDay(habit, day, { done, amount: null });
      toast(`${dayName(day, today)} ${dm(day)}: ${done ? "zrobione" : "niezrobione"}`, undo);
    },
    setAmount(habit: Habit, day: IsoDate, amount: Amount) {
      const to = stateFor(habit, amount.qty);
      const undo = setDay(habit, day, to);
      toast(joined(`${to.done ? "Odhaczono" : "Zapisano"}: ${habit.name}`, amountText(amount)), undo);
    },
    addHabit: (draft: Draft, onSaved: () => void) =>
      submit(
        () => run("createHabit", inputOf(draft, null, null), {}),
        ({ id }) => {
          onSaved();
          toast(`Dodano: ${draft.name.trim()}`, id ? () => undoing(() => run("discardHabit", id)) : undefined);
        },
        { once: true },
      ),
    changeHabit: (habit: Habit, draft: Draft, onSaved: () => void) =>
      submit(
        () => run("updateHabit", habit.id, inputOf(draft, habit, blockOf(habit, data.series, today))),
        ({ undo }) => {
          onSaved();
          toast(`Zapisano: ${draft.name.trim()}`, undo ? () => undoing(() => run("undoHabitEdit", habit.id, undo)) : undefined);
        },
      ),
    archive: (habit: Habit, onSaved: () => void) =>
      submit(
        () => run("setHabitArchived", habit.id, true, {}),
        ({ undo }) => {
          onSaved();
          toast(`Zarchiwizowano: ${habit.name}`, undo ? () => undoing(() => run("undoHabitArchive", habit.id, undo)) : undefined);
        },
      ),
    restore: (habit: Habit, onSaved?: () => void) =>
      submit(
        () => run("setHabitArchived", habit.id, false, { fitToday: true }),
        ({ undo, hiddenFromToday }) => {
          onSaved?.();
          toast(`Przywrócono: ${habit.name}${restoredNote(hiddenFromToday) || ". Seria liczy się dalej."}`, undo ? () => undoing(() => run("undoHabitArchive", habit.id, undo)) : undefined);
        },
      ),
    // From the archive, together with the history: no way back
    wipe: (habit: Habit, onSaved: () => void) =>
      submit(
        () => run("discardHabit", habit.id),
        () => {
          onSaved();
          toast(`Usunięto: ${habit.name}`);
        },
      ),
    addNote: (habit: Habit, day: IsoDate, text: string, onSaved: () => void) =>
      submit(
        () => addNote(habit.id, day, text),
        ({ id }) => {
          onSaved();
          toast(`Dodano notatkę: ${dm(day)}`, id ? () => undoing(() => run("deleteHabitNote", id)) : undefined);
        },
        { once: true },
      ),
    deleteNote: ({ id, habitId, date, text }: HabitNoteRow) => send(() => run("deleteHabitNote", id), () => toast("Usunięto notatkę", () => undoing(() => addNote(habitId, date, text)))),
  };
}
export type HabitActions = ReturnType<typeof useHabitActions>;
