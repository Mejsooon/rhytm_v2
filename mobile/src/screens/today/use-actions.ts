import type { IsoDate } from "@/components/controls/calendar-math";
import type { PhoneFunctions } from "@/features/phone/contract";
import type { DaySuggestion } from "@/features/today/slots-model";
import type { TodayBlock } from "@/features/today/status-model";
import { bookingName, tripMoney, type TripTodo } from "@/features/travel/model";

import type { CallResult } from "~/api/call";
import { run } from "~/auth/session";
import { useToast } from "~/components/toast";
import { isSaved, type Reply, SAVE_ERROR } from "~/data/use-send";

import { busyWithout, type Day, type LoadedDay, previousStatus } from "./day";
import { type Call, type Draft, saveCall, savedText, undoCall } from "./draft";
import { type BlockStep, type Choices, itemsToSave, mealsToSave, type Step } from "./summary";
import { useBlockActions } from "./use-block-actions";
import { blocksText, spanText } from "./words";

// What the functions that add something answer with, next to `ok`
type Added = { ok: true; id?: string; before?: unknown; hiddenFromToday?: boolean } | { ok: false; message: string };
const runCall = (call: Call) => (run as (...args: Call) => Promise<CallResult<Added>>)(...call);

export function useActions(data: LoadedDay, day: Day, refresh: () => Promise<void>, closeSheet: () => void) {
  const toast = useToast();
  const { today } = day;
  const { clock } = data.profile;
  const blockActions = useBlockActions(data, day, refresh, closeSheet);
  const { send, undoing, afterCheckOffs, isSeries, checkOwnHabit, wayBack } = blockActions;

  return {
    ...blockActions,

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
        const back = { blockId: b.blockId, date, to: { date: b.day, startMin: b.startMin, durationMin: b.durationMin }, status: previousStatus(data, b) };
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

    // `expenseId` stays the same as long as the sheet is open, so a second try does not add the expense twice
    add(d: Draft, expenseId: string, onSaved: () => void) {
      const call = saveCall(d, data, day, expenseId, new Date());
      return send(
        () => runCall(call),
        (saved) => {
          onSaved();
          const undo = undoCall(d, data, day, saved, expenseId);
          toast(savedText(d, data, day, saved.hiddenFromToday ?? false), undo ? () => undoing(() => runCall(undo)) : undefined);
        },
        // These two do not repeat themselves
        { once: d.kind !== "sleep" && d.kind !== "expense" },
      );
    },

    // `onSaved` gets the way back. The server does nothing twice here, so both can be sent again after a lost answer.
    saveSummary(steps: Step[], choices: Choices, onSaved: (undo: (onUndone: () => void) => void) => void) {
      const blocks = steps.filter((step): step is BlockStep => "block" in step);
      const items = itemsToSave(steps, choices);
      const meals = mealsToSave(steps, choices);

      const ask = async (): Promise<CallResult<Reply>> => {
        if (items.length) {
          const answer = await afterCheckOffs(blocks.map(({ block }) => block), () => run("saveDaySummary", { items }));
          if (!isSaved(answer)) return answer;
        }
        return meals.length ? run("changeEntries", meals) : { ok: true, result: { ok: true } };
      };

      const askBack = async (): Promise<CallResult<Reply>> => {
        for (const { key, block: b, before, newId } of blocks) {
          const choice = choices[key];
          const occurrenceKey = { blockId: b.blockId, date: b.origDate };
          const answer: CallResult<Reply> =
            choice.answer !== "move"
              ? await run("undoFinishBlock", { ...occurrenceKey, undo: { status: before, movedIds: [], dueDate: b.day, deleted: [] } })
              : choice.scope === "rest"
                ? await run("undoMovedRest", { ...occurrenceKey, newId, dueDate: b.day, status: before })
                : await run("restoreOccurrence", { ...wayBack(b, choice.to.date), status: before });
          if (!isSaved(answer)) return answer;
        }
        return meals.length ? run("changeEntries", meals.map((meal) => ({ ...meal, status: "plan" as const }))) : { ok: true, result: { ok: true } };
      };

      return send(ask, () => {
        const undoHabits = blocks.map(({ key, block }) => (choices[key].answer === "done" ? checkOwnHabit(block) : null));
        onSaved((onUndone) =>
          undoing(askBack, () => {
            undoHabits.forEach((undo) => undo?.());
            onUndone();
          }),
        );
      });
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
