// Kurs: przejścia postępu, statusu i listy lekcji, czyszczenie wklejonej listy, termin bloków — czyste funkcje.
// Wynik courseChange wykonuje w całości save_learn_course.
import type { IsoDate } from "@/components/controls/calendar-math";
import { normalizeSeriesStart } from "@/features/calendar/series-start";
import { addDays, weekdayOf } from "@/features/calendar/view-range";
import { DNI_SKROT } from "@/features/calendar/pl";
import type { Busy } from "@/features/today/slots-model";
import { formatClockTime } from "@/lib/time/timezones";
import type { BlockPlan, Course, LearnData, Platform } from "./model";

// Dziennik lekcji, numery od 1. map: stary numer → nowy, null = wpis zostaje bez lekcji (czas się nie zmienia)
export type LogOp = { op: "add"; from: number; to: number } | { op: "cut"; above: number } | { op: "map"; map: Record<string, number | null> } | null;
export type CourseChange =
  | { kind: "progress"; to: number }
  | { kind: "status"; to: Course["status"] }
  | { kind: "lessons"; lessons: string[] }
  // index od 0, jak w lessons i lessonName
  | { kind: "removeLesson"; index: number }
  | { kind: "details"; title: string; platform: Platform; lessonMin: number; due: IsoDate | null }
  | { kind: "plan"; plan: BlockPlan | null }
  | { kind: "delete" };
type Zmiana = { course: Partial<Course> & { deleted?: true }; log: LogOp; blocks: "start" | "end" | "replace" | null };
export type BusySlot = Busy & { title: string };

// Wklejony spis → nazwy (`clean` z makiety): bez punktorów, numerów i czasów. Linia z samym czasem wypada, „Lekcja 3” zostaje bez nazwy.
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

// Zmiana statusu z jej skutkiem dla bloków: koniec zapamiętuje ich termin, start zakłada je z zapamiętanego
function przejscie(c: Course, status: Course["status"], today: IsoDate): Pick<Zmiana, "course" | "blocks"> {
  if (status === c.status) return { course: {}, blocks: null };
  const koniec = status === "fin" || c.status === "active";
  return {
    course: { status, finishedOn: status === "fin" ? today : null, ...(koniec && { plan: c.plan }) },
    blocks: koniec ? "end" : status === "active" && c.plan ? "start" : null,
  };
}

// Nowa lista z nowym postępem: pełna kończy kurs, dłuższa od postępu otwiera ukończony na nowo
function zLista(c: Course, lessons: string[], done: number, map: Record<string, number | null>, today: IsoDate): Zmiana {
  const { course, blocks } = przejscie(c, done >= lessons.length ? "fin" : c.status === "fin" ? "active" : c.status, today);
  return { course: { lessons, done, ...course }, log: Object.keys(map).length > 0 ? { op: "map", map } : null, blocks };
}

export function courseChange(c: Course, ch: CourseChange, today: IsoDate): Zmiana {
  const n = c.lessons.length;
  const nic: Zmiana = { course: {}, log: null, blocks: null };
  switch (ch.kind) {
    case "progress": {
      const done = Math.max(0, Math.min(n, ch.to));
      if (done === c.done) return nic;
      const { course, blocks } = przejscie(c, done === n ? "fin" : c.status === "plan" && done === 0 ? "plan" : "active", today);
      return { course: { done, ...course }, log: done > c.done ? { op: "add", from: c.done + 1, to: done } : { op: "cut", above: done }, blocks };
    }
    case "status": {
      if (ch.to === c.status) return nic;
      const { course, blocks } = przejscie(c, ch.to, today);
      if (ch.to === "fin") return { course: { done: n, ...course }, log: null, blocks };
      if (c.status !== "fin") return { course: { done: c.done, ...course }, log: null, blocks };
      // Wpis ostatniej lekcji musi zniknąć: ponowne ukończenie pomija lekcję, która ma już wpis
      if (ch.to === "active") return { course: { done: n - 1, ...course }, log: { op: "cut", above: n - 1 }, blocks };
      return { course: { done: 0, ...course }, log: { op: "map", map: Object.fromEntries(c.lessons.map((_, i) => [i + 1, null])) }, blocks };
    }
    case "lessons": {
      const len = ch.lessons.length;
      const map: Record<string, number | null> = {};
      for (let nr = len + 1; nr <= c.done; nr++) map[nr] = null;
      return zLista(c, ch.lessons, Math.min(c.done, len), map, today);
    }
    case "removeLesson": {
      if (n <= 1 || ch.index < 0 || ch.index >= n) return nic;
      const map: Record<string, number | null> = {};
      for (let nr = ch.index + 1; nr <= c.done; nr++) map[nr] = nr === ch.index + 1 ? null : nr - 1;
      return zLista(c, c.lessons.filter((_, i) => i !== ch.index), ch.index < c.done ? c.done - 1 : c.done, map, today);
    }
    case "details":
      return { ...nic, course: { title: ch.title, platform: ch.platform, lessonMin: ch.lessonMin, due: ch.due } };
    case "plan": {
      // Ten sam termin nie zakłada serii od nowa. Brak terminu to nie to samo co brak bloków, więc null idzie dalej.
      const dni = (p: BlockPlan) => [...p.days].sort().join();
      if (ch.plan && c.plan && dni(ch.plan) === dni(c.plan) && ch.plan.startMin === c.plan.startMin && ch.plan.durationMin === c.plan.durationMin) return nic;
      // Usunięte bloki nie zostawiają terminu, inaczej wróciłyby przy następnym starcie kursu
      return { ...nic, course: { plan: ch.plan }, blocks: c.status !== "active" ? null : ch.plan ? "replace" : "end" };
    }
    case "delete":
      return { ...nic, course: { deleted: true }, blocks: "end" };
  }
}

// Zajęte terminy, na które wpadłyby bloki w 14 dniach od dziś; ten sam tytuł w danym dniu tygodnia raz
export function planHits(plan: BlockPlan, busy: BusySlot[], today: IsoDate): { day: number; title: string }[] {
  const wynik: { day: number; title: string }[] = [];
  for (let i = 0; i < 14; i++) {
    const date = addDays(today, i);
    const day = weekdayOf(date);
    if (!plan.days.includes(day)) continue;
    const wczoraj = addDays(date, -1);
    for (const b of busy) {
      // Blok z poprzedniego dnia może przechodzić przez północ
      const start = b.day === date ? plan.startMin : b.day === wczoraj ? plan.startMin + 1440 : null;
      if (start === null || b.startMin >= start + plan.durationMin || b.endMin <= start) continue;
      if (!wynik.some((h) => h.day === day && h.title === b.title)) wynik.push({ day, title: b.title });
    }
  }
  return wynik.sort((a, b) => a.day - b.day);
}

// Pierwsza para dni wolna o tej samej godzinie, od wieczora (kolejność z makiety)
export function suggestPlan(busy: BusySlot[], today: IsoDate): BlockPlan {
  for (const h of [19, 20, 18, 17, 16]) {
    for (const days of [[2, 4], [1, 3], [3, 5], [1, 4], [2, 5], [6, 7]]) {
      const plan = { days, startMin: h * 60, durationMin: 45 };
      if (planHits(plan, busy, today).length === 0) return plan;
    }
  }
  return { days: [2, 4], startMin: 1140, durationMin: 45 };
}

// Pierwszy dzień bloków; dziś tylko, gdy godzina jest jeszcze przed nami
export function firstPlanDay(plan: BlockPlan, today: IsoDate, nowMin: number): IsoDate {
  return normalizeSeriesStart(plan.startMin > nowMin ? today : addDays(today, 1), { freq: "custom", byWeekday: plan.days });
}

// „wt i cz, 19:00” (blT z makiety)
export function planLabel(plan: BlockPlan, clock: LearnData["clock"]): string {
  const dni = [...plan.days].sort((a, b) => a - b).map((d) => DNI_SKROT[d]);
  return `${[dni.slice(0, -1).join(", "), dni.at(-1)].filter(Boolean).join(" i ")}, ${formatClockTime(Math.floor(plan.startMin / 60), plan.startMin % 60, clock)}`;
}
