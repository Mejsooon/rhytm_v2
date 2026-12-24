import { randomUUID } from "expo-crypto";
import { useEffect, useRef } from "react";

import type { IsoDate } from "@/components/controls/calendar-math";
import type { HabitBlockItem } from "@/features/habits/block-items";
import type { PhoneFunctions } from "@/features/phone/contract";
import type { DaySuggestion } from "@/features/today/slots-model";
import type { MovedRest } from "@/features/today/status-actions";
import type { EntriesUndo } from "@/features/food/schemas";
import { finishTargets } from "@/features/today/flow-model";
import { MISS_REASONS, type MissReason } from "@/features/today/miss-reasons";
import { isHabitBlock, type TodayBlock } from "@/features/today/status-model";
import { bookingName, tripMoney, type TripTodo } from "@/features/travel/model";

import type { CallResult } from "~/api/call";
import { run } from "~/auth/session";
import { useToast } from "~/components/toast";
import { areSent, record } from "~/data/changes";
import { isOnline } from "~/data/network";

import { busyWithout, type Day, type LoadedDay } from "./day";
import { type Call, type Draft, saveCall, savedText, undoCall } from "./draft";
import { type Choices, itemsToSave, mealsToSave, type Slot, type Step } from "./summary";
import { blocksText, clockText, dayText, spanText, tasksText } from "./words";

const SAVE_ERROR = "Nie udało się zapisać. Spróbuj ponownie.";
const LOST_ANSWER = "Nie wiemy, czy się zapisało. Sprawdź plan dnia.";
// `once`: saving it twice would do it twice, so a lost answer gives no "Ponów"
// `waits`: goes after the running save; the others are dropped then, as a second tap on the same button
type Sending = { once?: boolean; waits?: boolean };
type Status = "done" | "partial" | "missed" | null;
export type RestChoice = "tomorrow" | "next" | "drop";
type Reply = { ok: true } | { ok: false; message: string };
// What the functions that add something answer with, next to `ok`
type Added = { ok: true; id?: string; before?: unknown; hidden?: boolean } | { ok: false; message: string };
const runCall = (call: Call) => (run as (...args: Call) => Promise<CallResult<Added>>)(...call);
const isSaved = (answer: CallResult<Reply>) => answer.ok && "result" in answer && answer.result.ok;

// Check-offs go through the queue and work without the internet; everything else is saved at once or not at all.
export function useActions(data: LoadedDay, day: Day, refresh: () => Promise<void>, closeSheet: () => void) {
  const toast = useToast();
  const { today, nowMin, blockHabits } = day;
  const { clock } = data.profile;
  const saving = useRef<Promise<unknown> | null>(null);
  // Routines marked by themselves in this session: unchecking an item takes the mark back
  const autoMarked = useRef(new Set<string>());

  // A second try has to know what the first one managed to save
  const latest = useRef(day);
  useEffect(() => {
    latest.current = day;
  }, [day]);

  // Calls the server now. A failure changes nothing and leaves "Ponów".
  async function send<Result extends Reply>(ask: () => Promise<CallResult<Result>>, onSaved?: (result: Extract<Result, { ok: true }>) => void, how: Sending = {}) {
    const before = saving.current;
    if (before && !how.waits) return;
    if (!isOnline()) return toast("Do tego potrzebujesz internetu.");
    const own = before ? before.catch(() => {}).then(ask) : ask();
    saving.current = own;
    const answer = await own.finally(() => {
      if (saving.current === own) saving.current = null;
    });
    const result = answer.ok && "result" in answer ? answer.result : null;
    if (result?.ok) onSaved?.(result as Extract<Result, { ok: true }>);
    else if (how.once && !answer.ok && answer.code === "offline") toast(LOST_ANSWER);
    else toast(result && !result.ok ? result.message : SAVE_ERROR, () => void send(ask, onSaved, how), "Ponów");
    // Also after a failure: a lost answer may have been saved
    void refresh();
  }

  const undoing = <Result extends Reply>(ask: () => Promise<CallResult<Result>>, onUndone?: () => void) => void send(ask, onUndone, { waits: true });

  const tasksOf = (b: TodayBlock) => data.tasks.filter((t) => t.block_id === b.blockId && t.occurrence_date === b.origDate);
  // The server takes the open tasks from the database: a check-off still in the queue would be moved or deleted
  async function afterCheckOffs<Result>(blocks: TodayBlock[], ask: () => Promise<CallResult<Result>>): Promise<CallResult<Result>> {
    const things = blocks.flatMap((b) => [{ kind: "block", blockId: b.blockId, date: b.origDate } as const, ...tasksOf(b).map(({ id }) => ({ kind: "task", id }) as const)]);
    const isReady = await areSent(things);
    return isReady ? ask() : { ok: false, code: "server" };
  }

  const statusRow = (b: TodayBlock) => data.statuses.find((row) => row.blockId === b.blockId && row.date === b.origDate);
  function previousStatus(b: TodayBlock) {
    const row = statusRow(b);
    return row ? { status: row.status, reason: row.reason, decidedAt: row.decidedAt, moves: row.moves, movedAt: row.movedAt } : null;
  }
  const isSeries = (b: TodayBlock) => data.occurrences.find((o) => o.key === b.key)?.recurring ?? false;

  function setStatus(b: TodayBlock, status: Status, reason: MissReason | null = null): () => void {
    const row = statusRow(b);
    return record({ kind: "block", blockId: b.blockId, date: b.origDate, title: b.title, from: { status: row?.status ?? null, reason: row?.reason ?? null }, to: { status, reason } });
  }

  const amountOf = (habitId: string, date: IsoDate) => data.progress.find((row) => row.habitId === habitId && row.date === date)?.qty ?? null;
  function setHabit(habitId: string, date: IsoDate, done: boolean): () => void {
    const habit = data.habits.find((h) => h.id === habitId);
    const from = { done: data.checks.get(habitId)?.has(date) ?? false, amount: amountOf(habitId, date) };
    return record({ kind: "habit", habitId, date, title: habit?.name ?? "Nawyk", unit: habit?.goalUnit ?? undefined, from, to: { done, amount: null } });
  }

  // "4 z 10 stron": a done block does not make up the rest, so the habit stays as it is
  const isBelowGoal = ({ habit, date }: HabitBlockItem) => habit.goalQty != null && (amountOf(habit.id, date) ?? 0) < habit.goalQty;
  // A done block of one habit checks that habit too
  function checkOwnHabit(b: TodayBlock): (() => void) | null {
    const item = isHabitBlock(b) ? blockHabits.get(b.key)?.[0] : undefined;
    return item && !item.done && item.canToggle && !isBelowGoal(item) ? setHabit(item.habit.id, item.date, true) : null;
  }

  function markDone(b: TodayBlock) {
    const undoStatus = setStatus(b, "done");
    const undoHabit = checkOwnHabit(b);
    toast(`${b.title}: zrobione${undoHabit ? ", nawyk też" : ""}`, () => {
      undoStatus();
      undoHabit?.();
    });
  }

  // The setting "Rutyny oznaczaj automatycznie": a recurring block with nothing left open is done, and unchecking an
  // item takes that back
  function followRoutine(b: TodayBlock | undefined, change: 1 | -1) {
    if (!b) return;
    const left = b.tasksTotal - b.tasksDone + b.habitsTotal - b.habitsDone - change;
    const isAuto = autoMarked.current.has(b.key);
    if (left > 0 && isAuto) {
      autoMarked.current.delete(b.key);
      if (b.status === "done") setStatus(b, null);
    } else if (left === 0 && change === 1 && data.profile.autoRoutines && (b.status === "running" || b.status === "pending") && isSeries(b)) {
      autoMarked.current.add(b.key);
      const undo = setStatus(b, "done");
      toast(`${b.title}: zrobione automatycznie`, () => {
        autoMarked.current.delete(b.key);
        undo();
      });
    }
  }

  function checkTask(id: string) {
    const task = data.tasks.find((t) => t.id === id);
    if (!task) return;
    record({ kind: "task", id, title: task.title, from: { done: task.done }, to: { done: !task.done } });
    followRoutine(day.blocks.find((b) => b.key === `${task.block_id}:${task.occurrence_date}`), task.done ? -1 : 1);
  }

  function checkHabit(habitId: string, date: IsoDate) {
    const isDone = data.checks.get(habitId)?.has(date) ?? false;
    setHabit(habitId, date, !isDone);
    const key = [...blockHabits].find(([, items]) => items.some((item) => item.habit.id === habitId && item.date === date))?.[0];
    followRoutine(day.blocks.find((b) => b.key === key), isDone ? -1 : 1);
  }

  // A series occurrence keeps its key, a one-off block gets the new date
  const wayBack = (b: TodayBlock, movedTo: IsoDate) => ({ blockId: b.blockId, date: isSeries(b) ? b.origDate : movedTo, to: { date: b.day, startMin: b.startMin, durationMin: b.durationMin }, status: previousStatus(b) });
  function restore(b: TodayBlock, movedTo: IsoDate) {
    const input = wayBack(b, movedTo);
    return () => undoing(() => run("restoreOccurrence", input));
  }

  return {
    setHabit,
    checkTask,
    checkHabit,
    markDone,

    leave(b: TodayBlock, reason: MissReason | null) {
      const undo = setStatus(b, "missed", reason);
      closeSheet();
      toast(`Zapisane jako niezrobione${reason ? `: ${MISS_REASONS[reason].toLowerCase()}` : ""}`, undo);
    },

    skip(b: TodayBlock) {
      const undo = setStatus(b, "missed");
      closeSheet();
      toast(`${b.title}: pominięte`, undo);
    },

    finish(b: TodayBlock, status: "done" | "partial" | "missed", choice: RestChoice) {
      const target = choice === "drop" ? null : finishTargets({ occurrences: data.occurrences, current: b, today, nowMin })[choice];
      if (choice !== "drop" && !target) return;
      // Without open tasks on the screen nothing may go: the server can know a newer one
      const rest = b.tasksTotal === b.tasksDone ? null : target ? ({ kind: "move", to: { blockId: target.blockId, date: target.date } } as const) : ({ kind: "delete" } as const);
      const key = { blockId: b.blockId, date: b.origDate };
      const name = { partial: "częściowo", done: "zrobione", missed: "niezrobione" }[status];
      return send(
        () => afterCheckOffs([b], () => run("finishBlock", { ...key, status, rest })),
        ({ undo, moved }) => {
          closeSheet();
          toast(`${b.title}: ${name}${target && moved ? `. ${tasksText(moved)} na ${dayText(target.day, today)}` : ""}`, () => undoing(() => run("undoFinishBlock", { ...key, undo })));
        },
        { once: true },
      );
    },

    extend(b: TodayBlock) {
      const key = { blockId: b.blockId, date: b.origDate };
      return send(
        () => run("extendOccurrence", key),
        ({ undo }) => {
          closeSheet();
          toast(`${b.title} do ${clockText(b.startMin + b.durationMin + 15, clock)}`, () => undoing(() => run("restoreOccurrence", { ...key, to: undo })));
        },
        { once: true },
      );
    },

    move(b: TodayBlock, to: Slot, scope: "all" | "rest") {
      const openCount = b.tasksTotal - b.tasksDone;
      return send(
        () => afterCheckOffs([b], () => run("moveOccurrence", { blockId: b.blockId, date: b.origDate, to, scope })),
        () => {
          closeSheet();
          const text = `Przeniesione na ${dayText(to.date, today)}, ${clockText(to.startMin, clock)}`;
          // Moving only the tasks has no reverse action
          if (scope === "rest") toast(`${text}: ${tasksText(openCount)}`);
          else toast(text, restore(b, to.date));
        },
      );
    },

    // Puts a suggestion of a free day on today. `onAdded` gets the way back.
    addSuggestion(s: DaySuggestion, onAdded: (undo: () => void) => void, onUndone: () => void) {
      const text = `${s.title} na dziś, ${spanText(s.startMin, s.durationMin, clock)}`;
      const added = (undo: () => void) => {
        onAdded(undo);
        toast(text, undo);
      };
      const b = day.blocks.find((block) => block.key === s.key);
      if (s.block && b) {
        const date = isSeries(b) ? s.block.date : today;
        const back = { blockId: b.blockId, date, to: { date: b.day, startMin: b.startMin, durationMin: b.durationMin }, status: previousStatus(b) };
        const { block } = s;
        return send(
          () => run("moveOccurrence", { ...block, to: { date: today, startMin: s.startMin }, scope: "all" }),
          () => added(() => undoing(() => run("restoreOccurrence", back), onUndone)),
        );
      }
      // Its block changed place in the meantime. A new one would be a copy without its tasks.
      if (s.block) {
        toast(SAVE_ERROR);
        return refresh();
      }
      return send(
        () => run("createBlock", { title: s.title, categoryId: null, date: today, startMin: s.startMin, durationMin: s.durationMin, recurrence: null, note: "", remind: true }),
        ({ id }) => id && added(() => undoing(() => run("changeOccurrence", { blockId: id, date: today, scope: "this", delete: true, discard: true }), onUndone)),
        { once: true },
      );
    },

    insertTemplate(items: { blockId: string; date: IsoDate }[], name: string) {
      return send(
        () => run("insertFromTemplate", { items }),
        ({ ids }) => {
          closeSheet();
          const remove = (blockId: string) => () => run("changeOccurrence", { blockId, date: today, scope: "this", delete: true, discard: true });
          toast(`Wstawiono ${blocksText(ids.length)} z szablonu „${name}”`, () => {
            void (async () => {
              const failed: string[] = [];
              for (const id of ids) {
                const answer = await remove(id)();
                if (!answer.ok || !("result" in answer) || !answer.result.ok) failed.push(id);
              }
              if (failed.length) toast(SAVE_ERROR);
              void refresh();
            })();
          });
        },
        { once: true },
      );
    },

    add(d: Draft) {
      const expenseId = randomUUID();
      const call = saveCall(d, data, day, expenseId, new Date());
      return send(
        () => runCall(call),
        (saved) => {
          closeSheet();
          const undo = undoCall(d, data, day, saved, expenseId);
          toast(savedText(d, data, day, saved.hidden ?? false), undo ? () => undoing(() => runCall(undo)) : undefined);
        },
        // These two do not repeat themselves
        { once: d.kind !== "sleep" && d.kind !== "expense" },
      );
    },

    // `onSaved` gets the way back
    saveSummary(steps: Step[], choices: Choices, onSaved: (undo: (onUndone: () => void) => void) => void) {
      const blocks = steps.flatMap((step) => ("block" in step ? [step.block] : []));
      const ways = blocks.map((b) => ({ b, choice: choices[b.key], status: previousStatus(b), openIds: tasksOf(b).flatMap((task) => (task.done ? [] : [task.id])) }));
      const meals = mealsToSave(steps, choices);
      const moved: MovedRest[] = [];
      let mealsUndo: EntriesUndo | null = null;

      const ask = async (): Promise<CallResult<Reply>> => {
        const isLeft = (step: Step) => "block" in step && latest.current.blocks.find((b) => b.key === step.key)?.status === "pending";
        const items = itemsToSave(steps.filter(isLeft), choices);
        if (items.length) {
          const answer = await afterCheckOffs(blocks, () => run("saveDaySummary", { items }));
          if (answer.ok && "result" in answer) moved.push(...(answer.result.moved ?? []));
          if (!isSaved(answer)) return answer;
        }
        if (meals.length && !mealsUndo) {
          const answer = await run("changeEntries", meals);
          if (!answer.ok || !("result" in answer) || !answer.result.ok) return answer;
          mealsUndo = answer.result.undo;
        }
        return { ok: true, result: { ok: true } };
      };

      const undone = new Set<string>();
      const askBack = async (): Promise<CallResult<Reply>> => {
        for (const { b, choice, status, openIds } of ways) {
          if (undone.has(b.key) || !choice) continue;
          const key = { blockId: b.blockId, date: b.origDate };
          const isMove = choice.answer === "move";
          const rest = moved.find((row) => row.blockId === b.blockId && row.date === b.origDate);
          const answer: CallResult<Reply> = isMove && !rest
            ? await run("restoreOccurrence", { ...wayBack(b, choice.to.date), status })
            : await run("undoFinishBlock", { ...key, undo: { status, movedIds: rest ? openIds : [], dueDate: b.day, deleted: [] } });
          if (!isSaved(answer)) return answer;
          if (isMove && rest) {
            const discarded = await run("changeOccurrence", { blockId: rest.newId, date: choice.to.date, scope: "this", delete: true, discard: true });
            if (!isSaved(discarded)) return discarded;
          }
          undone.add(b.key);
        }
        if (mealsUndo) return run("undoEntries", mealsUndo);
        return { ok: true, result: { ok: true } };
      };

      return send(
        ask,
        () => {
          const undoHabits = ways.map(({ b, choice }) => (choice?.answer === "done" ? checkOwnHabit(b) : null));
          onSaved((onUndone) =>
            undoing(askBack, () => {
              undoHabits.forEach((undo) => undo?.());
              onUndone();
            }),
          );
        },
        { once: true },
      );
    },

    hideSteps: (hidden: boolean, onSaved: () => void) => send(() => run("setFirstStepsHidden", hidden), onSaved),

    settleTrip(todo: Extract<TripTodo, { kind: "pay" | "item" }>) {
      const trip = data.trip!;
      const tripId = trip.trip.data.trip.id;
      const [ask, text]: [() => Promise<CallResult<ReturnType<PhoneFunctions["payBooking"]>>>, string] =
        todo.kind === "pay"
          ? [() => run("payBooking", tripId, todo.booking.id), `Opłacone: ${bookingName(todo.booking.title)}, ${tripMoney(todo.left, trip.context.currency)}`]
          : [() => run("toggleItem", tripId, todo.item.id, true), `Spakowane: ${todo.item.title}`];
      return send(ask, ({ undo }) => toast(text, undo === undefined ? undefined : () => undoing(() => run("undoTrip", undo))), { waits: true });
    },

    busyWithout: (b: TodayBlock) => busyWithout(day.busy, b),
  };
}

export type Actions = ReturnType<typeof useActions>;
