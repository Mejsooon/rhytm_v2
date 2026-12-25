import { makeBook, makeCourse } from "@/features/learn/test-data";

import { atNow, booksOf, clashText, coursesOf, courseText, deadlineRows, lessonRows, progressText, weekChart, yearOf } from "./model";
import { learn, NOW } from "./sample-learn";

const { courses, books } = learn;

it("moves an old copy to today", () => {
  const data = atNow(learn, new Date("2026-11-19T21:00:00+01:00"));
  expect(data.week.map(({ date }) => date)).toEqual(["2026-11-13", "2026-11-14", "2026-11-15", "2026-11-16", "2026-11-17", "2026-11-18", "2026-11-19"]);
  expect(data.week[6]).toEqual({ date: "2026-11-19", courses: 0, reading: 0 });
  // The Wednesday block has passed
  expect(data.courses[0].nextBlock).toEqual({ date: "2026-11-25", startMin: 1200 });
  expect(atNow(learn, NOW).courses[0].nextBlock).toEqual({ date: "2026-11-18", startMin: 1200 });
});

it("counts the week and what is left to the goal", () => {
  expect(weekChart(learn, null).head).toMatchObject({ value: "3 h 20 min", note: "zostało 1 h 40 min do celu 5 h" });
  expect(weekChart(learn, 5).head).toMatchObject({ label: "Wczoraj", note: "kursy 1 h 30 min, czytanie 20 min" });
  expect(weekChart({ ...learn, goalHours: 3 }, null).head.note).toBe("cel 3 h zrobiony");
});

it("says what is next in a course", () => {
  expect(courseText(courses[0], learn)).toMatchObject({ next: "Burp Suite — podstawy", step: "Lekcja 15, ok. 45 min", progress: "14 z 32" });
  expect(courseText({ ...courses[0], plan: null, nextBlock: null }, learn).when).toBe("bez bloku w Kalendarzu");
});

it("shows seven lessons around the next one, also at the end", () => {
  expect(lessonRows(courses[0], false).map(({ index }) => index)).toEqual([13, 14, 15, 16, 17, 18, 19]);
  expect(lessonRows(courses[0], false).filter(({ isNext }) => isNext)).toMatchObject([{ index: 14 }]);
  expect(lessonRows(makeCourse({ done: 10, status: "fin" }), false)).toHaveLength(6);
  expect(lessonRows(courses[0], true)).toHaveLength(32);
});

it("orders deadlines and marks the close ones", () => {
  const rows = deadlineRows(learn);
  expect(rows.map(({ date }) => date)).toEqual([...rows.map(({ date }) => date)].sort());
  expect(rows[0]).toMatchObject({ id: "m7", when: "za 2 dni", isSoon: true });
});

it("tells what changed in the progress", () => {
  const course = courses[0];
  expect(progressText(course, 15)).toBe("Ukończono: Burp Suite — podstawy");
  expect(progressText(course, 17, 135)).toBe("Ukończono 3 lekcje, +2 h 15 min dziś");
  expect(progressText(course, 10)).toBe("Cofnięto do lekcji 11");
  expect(progressText(course, 32)).toContain("Kurs ukończony");
});

it("names what already stands at the hour of a block", () => {
  const plan = { days: [3], startMin: 1200, durationMin: 45 };
  const busy = [{ day: "2026-11-18", startMin: 1170, endMin: 1230, title: "Siłownia" }];
  expect(clashText(plan, busy, learn)).toContain("zajmuje „Siłownia”");
  expect(clashText({ ...plan, startMin: 600 }, busy, learn)).toBeNull();
});

it("searches courses in every status and books without accents", () => {
  expect(coursesOf(learn, "active", "github").map(({ id }) => id)).toEqual(["git"]);
  expect(coursesOf(learn, "plan", "").map(({ id }) => id)).toEqual(["fr", "mat"]);
  expect(booksOf(learn, "all", "zyczenie", "recent").map(({ title }) => title)).toEqual(["Ostatnie życzenie"]);
  expect(booksOf(learn, "read", "", "rating").map(({ rating }) => rating)).toEqual([5, 5, 4, 4, 4, 4, 3]);
});

it("puts the books of the year on the shelf", () => {
  const year = yearOf(learn);
  expect(year).toMatchObject({ count: "6 z 12", pace: { text: "Brakuje 5 do tempa na dziś" } });
  expect(year.shelf.filter(Boolean)).toHaveLength(6);
  expect(yearOf(learn, 0).head).toMatchObject({ title: "Ostatnie życzenie", isBook: true });
  expect(yearOf(learn, 11).head.note).toBe("Miejsce 12 jeszcze czeka.");
  expect(yearOf({ ...learn, bookGoal: 3 }).shelf).toHaveLength(6);
});

it("keeps an empty year readable", () => {
  expect(yearOf({ ...learn, books: [makeBook()] })).toMatchObject({ about: "Półka 2026 jest pusta", genres: [], monthsAbout: "Skończone w miesiącach: jeszcze żadna" });
  expect(books).toHaveLength(12);
});
