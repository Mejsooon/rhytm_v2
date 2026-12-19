import type { BlockRow } from "@/features/calendar/occurrences";
import type { HabitsPageData } from "@/features/habits/load-habits";
import type { Habit, ScheduleVersion } from "@/features/habits/model";
import type { SleepLog } from "@/features/habits/sleep";
import { category } from "@/features/calendar/fixtures";
import type { BlockStatusRow, OccStatus, TodayBlock } from "@/features/today/status-model";
import type { CalendarInput } from "./calendar";
import type { SourceContext } from "./facts";

// Tuesday
export const TODAY = "2026-11-17";

export const texts = (c: SourceContext) => c.facts.map((f) => f.text);

type BlockInput = [id: string, start: string, durationMin: number, status?: "done" | "partial" | "missed", categoryId?: string, title?: string];

export function calendarInput(rows: BlockInput[], o: Partial<CalendarInput> = {}): CalendarInput {
  return {
    blocks: rows.map(([id, start, duration_min, , category_id = null, title = `Blok ${id}`]): BlockRow => ({
      id, title, duration_min, category_id, start_local: `${start}:00`, recurrence: null, note: "TAJNA-NOTATKA", remind: false, timezone: "Europe/Warsaw", user_id: "u1", created_at: null, updated_at: null,
    })),
    exceptions: [],
    tasks: [],
    statuses: rows.flatMap(([blockId, start, , status]): BlockStatusRow[] =>
      status ? [{ blockId, date: start.slice(0, 10), status, reason: null, moves: 0, movedAt: null, decidedAt: null }] : [],
    ),
    statusSince: "2026-11-01",
    categories: [category("work", "Praca", "#000000"), category("home", "Dom", "#000000")],
    sport: [],
    ...o,
  };
}

export const todayBlock = (day: string, startMin: number, durationMin: number, status: OccStatus, o: Partial<TodayBlock> = {}): TodayBlock => ({
  key: `${day}:${startMin}`, blockId: `${day}:${startMin}`, origDate: day, day, startMin, durationMin, title: "Blok", categoryId: null, tasksDone: 0, tasksTotal: 0,
  habitsDone: 0, habitsTotal: 0, status, reason: null, moves: 0, movedAt: null, decidedAt: null, ...o,
});

export const night = (date: string, sleptAt: string, wokeAt: string, note: string | null = null): SleepLog => ({ date, sleptAt, wokeAt, note, feeling: 1, tags: ["TAJNY-TAG"], wakeups: 3 });

export const habit = (id: string, name: string, schedule: Partial<ScheduleVersion> = {}): Habit => ({
  id, name, remindAt: null, showOnToday: true, createdAt: "", countsReading: false, icon: "book", color: "lupek", links: [],
  schedules: [{ validFrom: "2026-01-01", type: "daily", weekdays: [], timesPerWeek: null, ...schedule }],
});

export const habitsData = (o: Partial<HabitsPageData> = {}): HabitsPageData => ({
  today: TODAY, nowMin: 960, timezone: "Europe/Warsaw", weekStart: "mon", clock: "24", sleepGoalMin: 480, habits: [], checks: [], sleepLogs: [], progress: [], series: [], habitPushOn: false, todayCount: 0, ...o,
});
