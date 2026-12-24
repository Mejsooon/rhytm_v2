import { type BlockRow, type ExceptionRow, expandOccurrences, type Occurrence } from "@/features/calendar/occurrences";

const block: BlockRow = {
  id: "sample",
  user_id: "sample",
  title: "Nauka",
  category_id: null,
  note: null,
  remind: false,
  recurrence: { freq: "weekdays" },
  start_local: "2026-11-16T09:00:00",
  duration_min: 90,
  timezone: "Europe/Warsaw",
  created_at: null,
  updated_at: null,
};

const cancelledWednesday: ExceptionRow = {
  block_id: "sample",
  user_id: "sample",
  occurrence_date: "2026-11-18",
  kind: "cancelled",
  new_start_local: null,
  new_duration_min: null,
  new_title: null,
  trip_id: null,
};

// Shows that the phone repeats blocks with the same code as the web
export const sampleWeek = (): Occurrence[] => expandOccurrences([block], [cancelledWednesday], "2026-11-16", "2026-11-22");
