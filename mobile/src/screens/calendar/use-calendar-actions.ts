import { useRef } from "react";

import { normalizeSeriesStart } from "@/features/calendar/series-start";
import type { BlockPatch, Scope } from "@/features/calendar/scope";
import type { PhoneFunctions } from "@/features/phone/contract";
import type { TaskRow } from "@/features/tasks/model";
import { dm, tripDays, type TripEvent } from "@/features/travel/model";

import { run } from "~/auth/session";
import { useToast } from "~/components/toast";
import { isSaved, useBlockActions } from "~/screens/today/use-block-actions";
import { clockText, dayRange, dayText, tasksText } from "~/screens/today/words";

import { canUndo, type Draft, type Original, type Project, recurrenceOf, undoPatchOf } from "./form-model";
import type { Calendar, Item, LoadedCalendar, Skip } from "./model";

type Slot = { date: string; startMin: number };
type TasksUndo = Parameters<PhoneFunctions["undoBlockTasks"]>[0];
const TASKS_FAILED = "Blok zapisany, ale zadania z projektu nie.";

export function useCalendarActions(data: LoadedCalendar, calendar: Calendar, refresh: () => Promise<void>, closeSheet: () => void) {
  const toast = useToast();
  const blockActions = useBlockActions(data, calendar, refresh, closeSheet);
  const { send, undoing, afterCheckOffs } = blockActions;
  const { clock } = data.profile;

  const undoTrip = (undo?: Parameters<PhoneFunctions["undoTrip"]>[0]) => (undo === undefined ? undefined : () => undoing(() => run("undoTrip", undo)));

  const isSubmitting = useRef(false);
  // A second tap on the same button is dropped, and any other change waits for the one being saved
  const submit: typeof send = async (ask, onSaved, how) => {
    if (isSubmitting.current) return;
    isSubmitting.current = true;
    const free = () => {
      isSubmitting.current = false;
    };
    await send(() => ask().finally(free), onSaved, { ...how, waits: true }).finally(free);
  };

  // `undo`: null when the list did not change
  async function saveTasks(blockId: string, date: string, taskIds: string[] | null): Promise<{ hasFailed: boolean; undo: TasksUndo | null }> {
    if (!taskIds) return { hasFailed: false, undo: null };
    const answer = await run("setBlockTasks", { blockId, date, taskIds, mode: "set" });
    const undo = answer.ok && "result" in answer && answer.result.ok ? answer.result.undo : null;
    return { hasFailed: undo === null, undo };
  }

  // null: nothing to undo or done. Rows that came back would clash with a second try.
  async function undoTasks(pins: { undo: TasksUndo | null }) {
    if (!pins.undo) return null;
    const answer = await run("undoBlockTasks", pins.undo);
    if (!isSaved(answer)) return answer;
    pins.undo = null;
    return null;
  }

  return {
    ...blockActions,

    addCategory: (name: string, color: string, onSaved: (id: string) => void) => submit(() => run("createCategory", { name, color }), ({ id }) => id && onSaved(id), { once: true }),

    addBlock(draft: Draft, project: Project | null, taskIds: string[] | null, onSaved: (at: Slot) => void) {
      const { title, categoryId, date, startMin, endMin, note, remind } = draft;
      const recurrence = recurrenceOf(draft);
      // A series starts on the first day that belongs to it
      const start = normalizeSeriesStart(date, recurrence);
      let pins: Awaited<ReturnType<typeof saveTasks>>;
      return submit(
        async () => {
          const answer = await run("createBlock", { title: title.trim(), categoryId, date, startMin, durationMin: endMin - startMin, recurrence, note, remind, project: project && { id: project.id, origin: "calendar" } });
          if (answer.ok && "result" in answer && answer.result.ok && answer.result.id) pins = await saveTasks(answer.result.id, start, taskIds);
          return answer;
        },
        ({ id }) => {
          closeSheet();
          onSaved({ date: start, startMin });
          const undo = async () => {
            // Moved tasks go back to their blocks before this one disappears with its list
            return (await undoTasks(pins)) ?? run("changeOccurrence", { blockId: id!, date: start, scope: "all", delete: true, discard: true });
          };
          toast(pins?.hasFailed ? TASKS_FAILED : `Dodano: ${title.trim()}, ${dayText(start, calendar.today)} ${clockText(startMin, clock)}`, id ? () => undoing(undo) : undefined);
        },
        { once: true },
      );
    },

    // An edited or dragged block. `taskIds`: the new list of its project's tasks.
    changeBlock(original: Original, patch: BlockPatch, scope: Scope, { taskIds = null, isDropped, message, onSaved }: { taskIds?: string[] | null; isDropped?: boolean; message: string; onSaved?: () => void }) {
      const { occurrence, date } = original;
      const { blockId, recurring } = occurrence;
      const isChanged = Object.keys(patch).length > 0;
      const block = calendar.blocks.find(({ key }) => key === occurrence.key);
      let pins: Awaited<ReturnType<typeof saveTasks>>;
      const save = async () => {
        const answer = isChanged ? await run("changeOccurrence", { blockId, date, scope, patch }) : null;
        if (answer && !isSaved(answer)) return answer;
        // "Following" is a new series, and another day or repetition changes the date
        const now = answer?.ok && "result" in answer && answer.result.ok ? (answer.result as { id?: string; date?: string }) : {};
        pins = await saveTasks(now.id ?? blockId, now.date ?? date, taskIds);
        return answer ?? ({ ok: true, result: { ok: !pins.hasFailed, message: TASKS_FAILED } } as { ok: true; result: { ok: true } | { ok: false; message: string } });
      };
      return (isDropped ? send : submit)(
        () => (block ? afterCheckOffs([block], save) : save()),
        () => {
          closeSheet();
          onSaved?.();
          const undo = async () => {
            // Tasks first: their rows remember the date the block is on now
            const failure = await undoTasks(pins);
            if (failure || !isChanged) return failure ?? { ok: true as const, result: { ok: true as const } };
            return run("changeOccurrence", { blockId, date: recurring ? date : (patch.date ?? occurrence.date), scope: recurring ? "this" : "all", patch: undoPatchOf(original, patch), undo: true });
          };
          toast(pins.hasFailed ? TASKS_FAILED : message, canUndo(original, patch, scope) && (isChanged || pins.undo) ? () => undoing(undo) : undefined);
        },
        // Done twice, it would split the series again or move its days once more
        { once: scope === "following" || (recurring && scope === "all" && "date" in patch), waits: true },
      );
    },

    moveWorkout(item: Item, to: Slot, isDropped = false) {
      if (item.source.kind !== "sport") return;
      const { sessionId, templateId, key } = item.source.sport;
      const target = sessionId ? { sessionId } : { templateId: templateId ?? "", date: key.slice(-10) };
      return (isDropped ? send : submit)(
        () => run("moveSession", target, to.date, timeOf(to.startMin)),
        ({ id, before }) => {
          closeSheet();
          toast(`${item.title}: ${dayText(to.date, calendar.today)}, ${clockText(to.startMin, clock)}`, () => undoing(() => run("undoSession", id, before)));
        },
        { waits: true },
      );
    },

    movePoint(event: TripEvent, to: Slot) {
      const trip = data.trips?.trips.find((other) => other.trip.id === event.tripId)?.trip;
      if (!trip || !event.pointId || event.startMin === null || event.endMin === null) return;
      const day = tripDays(trip).find(({ date }) => date === to.date)?.day;
      if (!day) return toast(`Punkt planu musi zostać w dniach wyjazdu, ${dayRange(trip.start, trip.end)}.`);
      const { tripId, pointId } = event;
      // An end that was only guessed stays open
      const endMin = event.guessedEnd ? null : to.startMin + event.endMin - event.startMin;
      return send(
        () => run("movePoint", tripId, pointId, { day, startMin: to.startMin, endMin }),
        ({ undo }) => toast(`${event.title}: ${dayText(to.date, calendar.today)}, ${clockText(to.startMin, clock)}`, undoTrip(undo)),
        { waits: true },
      );
    },

    addTask: (block: { blockId: string; origDate: string }, title: string, onSaved: () => void) => send(() => run("addTask", { blockId: block.blockId, date: block.origDate, title }), onSaved, { once: true }),

    // A task of a project stays in the project
    removeTask(task: TaskRow) {
      const { id, title, position, project_task_id, due_date, done, done_at } = task;
      if (task.block_id === null || task.occurrence_date === null) return;
      const back = { inserted: [], moved: [], deleted: [{ id, title, position, project_task_id, due_date, done, done_at, block_id: task.block_id, occurrence_date: task.occurrence_date }] };
      return send(
        () => run("deleteTask", { id }),
        () => toast(`${title}: ${project_task_id ? "odpięte, zadanie zostaje w projekcie" : "usunięte"}`, () => undoing(() => run("undoBlockTasks", back))),
      );
    },

    pinTasks: (block: { blockId: string; origDate: string }, taskIds: string[], onSaved: () => void) =>
      send(
        () => run("setBlockTasks", { blockId: block.blockId, date: block.origDate, taskIds, mode: "add" }),
        ({ undo, added }) => {
          onSaved();
          toast(`Dodano ${tasksText(added)}`, () => undoing(() => run("undoBlockTasks", undo)));
        },
      ),

    resizePoint(event: TripEvent, endMin: number) {
      const trip = data.trips?.trips.find((item) => item.trip.id === event.tripId);
      const day = trip && tripDays(trip.trip).find(({ date }) => date === event.date)?.day;
      if (!day || !event.pointId || event.startMin === null) return;
      const to = { day, startMin: event.startMin, endMin };
      const { tripId, pointId } = event;
      return send(
        () => run("movePoint", tripId, pointId, to),
        ({ undo }) => toast(`${event.title}: do ${clockText(endMin, clock)}, w planie wyjazdu też`, undoTrip(undo)),
      );
    },

    removeTripEntry(event: TripEvent) {
      const { tripId, pointId, bookingId } = event;
      const stays = event.kind === "flight" ? "Lot zostaje w rezerwacjach." : event.kind === "point" ? "Punkt zostaje w planie wyjazdu." : "Rezerwacja zostaje w wyjeździe.";
      return send(
        () => (pointId ? run("setPointCalendar", tripId, pointId, false) : run("setBookingCalendar", tripId, bookingId!, false)),
        ({ undo }) => {
          closeSheet();
          toast(`Usunięto z Kalendarza. ${stays}`, undoTrip(undo));
        },
      );
    },

    restoreSkip: (skip: Skip) =>
      send(
        () => run("restoreSkipped", skip.tripId, skip.key),
        ({ undo }) => {
          closeSheet();
          toast(`${skip.title} wraca do planu`, undoTrip(undo));
        },
      ),
  };
}

const timeOf = (min: number) => `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;

// "tylko dziś", "od 17.11", "wszystkie"
export const scopeText = (scope: Scope, date: string, today: string) => ({ this: `tylko ${dayText(date, today)}`, following: `od ${dm(date)}`, all: "wszystkie" })[scope];

export type CalendarActions = ReturnType<typeof useCalendarActions>;
