import type { PhoneFunctions } from "@/features/phone/contract";
import type { TaskRow } from "@/features/tasks/model";
import { tripDays, type TripEvent } from "@/features/travel/model";

import { run } from "~/auth/session";
import { useToast } from "~/components/toast";
import { useBlockActions } from "~/screens/today/use-block-actions";
import { clockText, tasksText } from "~/screens/today/words";

import type { Calendar, LoadedCalendar, Skip } from "./model";

export function useCalendarActions(data: LoadedCalendar, calendar: Calendar, refresh: () => Promise<void>, closeSheet: () => void) {
  const toast = useToast();
  const blockActions = useBlockActions(data, calendar, refresh, closeSheet);
  const { send, undoing } = blockActions;
  const { clock } = data.profile;

  const undoTrip = (undo?: Parameters<PhoneFunctions["undoTrip"]>[0]) => (undo === undefined ? undefined : () => undoing(() => run("undoTrip", undo)));

  return {
    ...blockActions,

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

export type CalendarActions = ReturnType<typeof useCalendarActions>;
