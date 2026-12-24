import type { IsoDate } from "@/components/controls/calendar-math";
import { addDays } from "@/features/calendar/view-range";
import { canCheck, type Habit } from "@/features/habits/model";
import { eveningReminder, sleepMinutes, type SleepLog } from "@/features/habits/sleep";
import { formatDuration, restoredNote } from "@/features/habits/text";
import type { HabitNoteRow } from "@/features/habits/load-habits";
import type { HabitState } from "@/features/phone/changes";
import { dm } from "@/features/travel/model";

import type { CallResult } from "~/api/call";
import { run } from "~/auth/session";
import { useToast } from "~/components/toast";
import { isHabitSent, record } from "~/data/changes";
import { type Reply, useSend } from "~/data/use-send";
import { clockText, dayText, joined } from "~/screens/today/words";

import { blockOf, type Draft, inputOf } from "./form-model";
import { type Night, nightInput, timeMin } from "./night-model";
import { type Amount, amountText, dayName, isDone, type LoadedHabits, savedAmount, stateFor } from "./model";

// A check-off that comes after archiving or deleting would be refused
export const afterCheckOffs = async <Result>(habitId: string, ask: () => Promise<CallResult<Result>>): Promise<CallResult<Result>> => ((await isHabitSent(habitId)) ? ask() : { ok: false, code: "server" });

export function useHabitActions(data: LoadedHabits, today: IsoDate, refresh: () => Promise<void>, flushDeletes: () => Promise<void>, onLimit: () => boolean) {
  const toast = useToast();
  const { send, submit, undoing } = useSend(refresh, "Nie wiemy, czy się zapisało. Sprawdź listę nawyków.", (result) => {
    if (!("limit" in result) || result.limit !== "habits") return false;
    return onLimit();
  });
  // A deleted habit still takes its place until the server hears about it
  const withRoom = async <Result>(ask: () => Promise<Result>) => {
    await flushDeletes();
    return ask();
  };
  const undoOf = (habit: Habit, day: IsoDate, undo: () => void) => (canCheck(habit, day, today) ? undo : undefined);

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
      toast(joined(`${done ? "Odhaczono" : "Cofnięto odhaczenie"}: ${habit.name}`, day !== today && (day === addDays(today, -1) ? "wczoraj" : dayText(day, today))), undoOf(habit, day, undo));
    },
    setDone(habit: Habit, day: IsoDate, done: boolean) {
      if (done === isDone(data, habit, day)) return;
      const undo = setDay(habit, day, { done, amount: null });
      toast(`${dayName(day, today)} ${dm(day)}: ${done ? "zrobione" : "niezrobione"}`, undoOf(habit, day, undo));
    },
    setAmount(habit: Habit, day: IsoDate, amount: Amount) {
      const to = stateFor(habit, amount.qty);
      const undo = setDay(habit, day, to);
      toast(joined(`${to.done ? "Odhaczono" : "Zapisano"}: ${habit.name}`, amountText(amount)), undo);
    },
    addHabit: (draft: Draft, onSaved: () => void) =>
      submit(
        () => withRoom(() => run("createHabit", inputOf(draft, null, null), {})),
        ({ id }) => {
          onSaved();
          toast(`Dodano: ${draft.name.trim()}`, id ? () => undoing(() => run("discardHabit", id)) : undefined);
        },
        { once: true },
      ),
    // Closes after the new copy is here: a form opened earlier would start from the old one and bring it back
    async changeHabit(habit: Habit, draft: Draft, onSaved: () => void) {
      let isSaved = false;
      await submit(
        () => withRoom(() => afterCheckOffs(habit.id, () => run("updateHabit", habit.id, inputOf(draft, habit, blockOf(habit, data.series, today))))),
        ({ undo }) => {
          isSaved = true;
          toast(`Zapisano: ${draft.name.trim()}`, undo ? () => undoing(() => run("undoHabitEdit", habit.id, undo)) : undefined);
        },
      );
      if (isSaved) onSaved();
    },
    archive: (habit: Habit, onSaved: () => void) =>
      submit(
        () => afterCheckOffs(habit.id, () => run("setHabitArchived", habit.id, true, {})),
        ({ undo }) => {
          onSaved();
          toast(`Zarchiwizowano: ${habit.name}`, undo ? () => undoing(() => run("undoHabitArchive", habit.id, undo)) : undefined);
        },
      ),
    restore: (habit: Habit, onSaved?: () => void) =>
      submit(
        () => withRoom(() => run("setHabitArchived", habit.id, false, { fitToday: true })),
        ({ undo, hiddenFromToday }) => {
          onSaved?.();
          // None: a second tap, already restored
          if (undo) toast(`Przywrócono: ${habit.name}${restoredNote(hiddenFromToday) || ". Seria liczy się dalej."}`, () => undoing(() => run("undoHabitArchive", habit.id, undo)));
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
    // Closes after the new copy is here, as in changeHabit
    async saveNight(night: Night, before: SleepLog | null, onSaved: () => void) {
      let isSaved = false;
      await submit(
        () => run("saveSleepLog", nightInput(night)),
        () => {
          isSaved = true;
          toast(`Zapisano noc: ${formatDuration(sleepMinutes(night.sleptAt, night.wokeAt) ?? 0)} h`, () => undoing<Reply>(() => (before ? run("saveSleepLog", nightInput(before)) : run("deleteSleepLog", night.date))));
        },
      );
      if (isSaved) onSaved();
    },
    remind(habit: Habit, { bedtime, isPushOn }: { bedtime: string; isPushOn: boolean }) {
      const remindAt = habit.remindAt === eveningReminder(bedtime) ? null : eveningReminder(bedtime);
      const time = remindAt && clockText(timeMin(remindAt), data.profile.clock);
      return submit(
        () => run("setHabitReminder", habit.id, remindAt),
        () => toast(!time ? "Wyłączono przypomnienie" : isPushOn ? `Przypomnę o ${time}: ${habit.name}` : `Zapisano na ${time}, ale powiadomienia o nawykach są wyłączone.`, () => undoing(() => run("setHabitReminder", habit.id, habit.remindAt))),
      );
    },
    allowHealth: () => submit(() => run("setHealthConsent", true), () => toast("Dane o zdrowiu włączone")),
    deleteNote: ({ id, habitId, date, text }: HabitNoteRow) => send(() => run("deleteHabitNote", id), () => toast("Usunięto notatkę", () => void send(() => addNote(habitId, date, text), undefined, { waits: true, once: true }))),
  };
}
export type HabitActions = ReturnType<typeof useHabitActions>;
