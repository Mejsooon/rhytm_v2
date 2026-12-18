// save_learn_course carries out the whole result of courseChange
import type { IsoDate } from "@/components/controls/calendar-math";
import { normalizeSeriesStart } from "@/features/calendar/series-start";
import { addDays, weekdayOf } from "@/features/calendar/view-range";
import { WEEKDAYS_SHORT } from "@/features/calendar/pl";
import type { Busy } from "@/features/today/slots-model";
import { formatClockTime } from "@/lib/time/timezones";
import type { BlockPlan, Course, LearnData, Platform } from "./model";

// The lesson log, numbers from 1. map: old number → new, null = the entry stays without a lesson (the time does not
// change)
export type LogOp = { op: "add"; from: number; to: number } | { op: "cut"; above: number } | { op: "map"; map: Record<string, number | null> } | null;
export type CourseChange =
  | { kind: "progress"; to: number }
  | { kind: "status"; to: Course["status"] }
  | { kind: "lessons"; lessons: string[] }
  // index from 0, as in lessons and lessonName
  | { kind: "removeLesson"; index: number }
  | { kind: "details"; title: string; platform: Platform; lessonMin: number; due: IsoDate | null }
  | { kind: "plan"; plan: BlockPlan | null }
  | { kind: "delete" };
type Update = { course: Partial<Course> & { deleted?: true }; log: LogOp; blocks: "start" | "end" | "replace" | null };
export type BusySlot = Busy & { title: string };

// A line with a time alone drops out, "Lekcja 3" stays without a name
export function cleanLessons(text: string): string[] {
  return text
    .split("\n")
    .map((x) => x.trim().replace(/^[•*·–-]\s+/, ""))
    .map((x) =>
      x
        .replace(/[\s·|,–—-]*[([]?\b\d{1,2}(:\d{2}){1,2}[)\]]?$/, "")
        .replace(/\s*[([]\d+\s*min\.?[)\]]$/i, "")
        .trim(),
    )
    .filter((x) => x && !/^\d+\s*(min\.?|m)?$/i.test(x))
    .map((x) =>
      /^(lekcja|lesson)\s*\d+\.?$/i.test(x)
        ? ""
        : x
            .replace(/^(lekcja|lesson)\s*\d+\s*[.:)–—-]\s*/i, "")
            .replace(/^(\d+(\.\d+)*\s*[.):]|\d+\s*[–—-]|\d+\.\d+)\s+/, "")
            .trim()
            .slice(0, 200),
    );
}

export function lessonName(c: Pick<Course, "lessons">, i: number): string {
  return c.lessons[i] || `Lekcja ${i + 1}`;
}

// Ending remembers the block times, starting creates blocks from the remembered ones
function transition(c: Course, status: Course["status"], today: IsoDate): Pick<Update, "course" | "blocks"> {
  if (status === c.status) return { course: {}, blocks: null };
  const end = status === "fin" || c.status === "active";
  return {
    course: { status, finishedOn: status === "fin" ? today : null, ...(end && { plan: c.plan }) },
    blocks: end ? "end" : status === "active" && c.plan ? "start" : null,
  };
}

// A full list ends the course, one longer than the progress reopens a finished course
function withList(c: Course, lessons: string[], done: number, map: Record<string, number | null>, today: IsoDate): Update {
  const { course, blocks } = transition(c, done >= lessons.length ? "fin" : c.status === "fin" ? "active" : c.status, today);
  return { course: { lessons, done, ...course }, log: Object.keys(map).length > 0 ? { op: "map", map } : null, blocks };
}

export function courseChange(c: Course, ch: CourseChange, today: IsoDate): Update {
  const n = c.lessons.length;
  const unchanged: Update = { course: {}, log: null, blocks: null };
  switch (ch.kind) {
    case "progress": {
      const done = Math.max(0, Math.min(n, ch.to));
      if (done === c.done) return unchanged;
      const { course, blocks } = transition(c, done === n ? "fin" : c.status === "plan" && done === 0 ? "plan" : "active", today);
      return { course: { done, ...course }, log: done > c.done ? { op: "add", from: c.done + 1, to: done } : { op: "cut", above: done }, blocks };
    }
    case "status": {
      if (ch.to === c.status) return unchanged;
      const { course, blocks } = transition(c, ch.to, today);
      if (ch.to === "fin") return { course: { done: n, ...course }, log: null, blocks };
      if (c.status !== "fin") return { course: { done: c.done, ...course }, log: null, blocks };
      // The entry of the last lesson must go: finishing again skips a lesson that already has one
      if (ch.to === "active") return { course: { done: n - 1, ...course }, log: { op: "cut", above: n - 1 }, blocks };
      return { course: { done: 0, ...course }, log: { op: "map", map: Object.fromEntries(c.lessons.map((_, i) => [i + 1, null])) }, blocks };
    }
    case "lessons": {
      const len = ch.lessons.length;
      const map: Record<string, number | null> = {};
      for (let number = len + 1; number <= c.done; number++) map[number] = null;
      return withList(c, ch.lessons, Math.min(c.done, len), map, today);
    }
    case "removeLesson": {
      if (n <= 1 || ch.index < 0 || ch.index >= n) return unchanged;
      const map: Record<string, number | null> = {};
      for (let number = ch.index + 1; number <= c.done; number++) map[number] = number === ch.index + 1 ? null : number - 1;
      return withList(c, c.lessons.filter((_, i) => i !== ch.index), ch.index < c.done ? c.done - 1 : c.done, map, today);
    }
    case "details":
      return { ...unchanged, course: { title: ch.title, platform: ch.platform, lessonMin: ch.lessonMin, due: ch.due } };
    case "plan": {
      // The same block times do not create a new series. No times are not the same as no blocks, so null goes on.
      const days = (p: BlockPlan) => [...p.days].sort().join();
      if (ch.plan && c.plan && days(ch.plan) === days(c.plan) && ch.plan.startMin === c.plan.startMin && ch.plan.durationMin === c.plan.durationMin) return unchanged;
      // Deleted blocks leave no times behind, otherwise they would come back at the next start of the course
      return { ...unchanged, course: { plan: ch.plan }, blocks: c.status !== "active" ? null : ch.plan ? "replace" : "end" };
    }
    case "delete":
      return { ...unchanged, course: { deleted: true }, blocks: "end" };
  }
}

// Busy slots that the blocks would hit in the 14 days from today; one title once per weekday
export function planHits(plan: BlockPlan, busy: BusySlot[], today: IsoDate): { day: number; title: string }[] {
  const result: { day: number; title: string }[] = [];
  for (let i = 0; i < 14; i++) {
    const date = addDays(today, i);
    const day = weekdayOf(date);
    if (!plan.days.includes(day)) continue;
    const yesterday = addDays(date, -1);
    for (const b of busy) {
      // A block from the previous day may cross midnight
      const start = b.day === date ? plan.startMin : b.day === yesterday ? plan.startMin + 1440 : null;
      if (start === null || b.startMin >= start + plan.durationMin || b.endMin <= start) continue;
      if (!result.some((h) => h.day === day && h.title === b.title)) result.push({ day, title: b.title });
    }
  }
  return result.sort((a, b) => a.day - b.day);
}

// The first pair of days free at the same time, starting from the evening
export function suggestPlan(busy: BusySlot[], today: IsoDate): BlockPlan {
  for (const h of [19, 20, 18, 17, 16]) {
    for (const days of [[2, 4], [1, 3], [3, 5], [1, 4], [2, 5], [6, 7]]) {
      const plan = { days, startMin: h * 60, durationMin: 45 };
      if (planHits(plan, busy, today).length === 0) return plan;
    }
  }
  return { days: [2, 4], startMin: 1140, durationMin: 45 };
}

export function firstPlanDay(plan: BlockPlan, today: IsoDate, nowMin: number): IsoDate {
  return normalizeSeriesStart(plan.startMin > nowMin ? today : addDays(today, 1), { freq: "custom", byWeekday: plan.days });
}

export function planLabel(plan: BlockPlan, clock: LearnData["clock"]): string {
  const days = [...plan.days].sort((a, b) => a - b).map((d) => WEEKDAYS_SHORT[d]);
  return `${[days.slice(0, -1).join(", "), days.at(-1)].filter(Boolean).join(" i ")}, ${formatClockTime(Math.floor(plan.startMin / 60), plan.startMin % 60, clock)}`;
}
