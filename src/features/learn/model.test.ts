import { describe, expect, it } from "vitest";

import type { Kpi } from "@/components/kpi-row";
import {
  bookPct,
  booksKpis,
  challenge,
  coursesKpis,
  coverColor,
  deadlines,
  genreShare,
  hm,
  hmLong,
  inProgress,
  studyWeek,
} from "./model";
import { TODAY, GENRES, BOOKS, makeBook, makeCourse, COURSES, learnData } from "./test-data";

// Non-breaking spaces as plain ones; a card as one text: result | description | caption
const t = (s: string) => s.replace(/ /g, " ");
const cards = (r: Kpi[]) => r.map((x) => t(`${x.name}: ${x.value} | ${x.text}`));
const rows = (r: Kpi) => (r.tip?.rows ?? []).map(([k, v]) => t(`${k}: ${v}`));
const empty = learnData({ books: [], courses: [], week: studyWeek({ today: TODAY, log: [], blocks: [], reading: [] }), weekLessons: [], readingHabits: [] });
const readCount = (n: number, finishedOn: string) => Array.from({ length: n }, (_, i) => makeBook({ id: `p${i}`, status: "read", finishedOn }));

describe("challenge", () => {
  it("numbers from the mockup: 6 of 12, 5 missing, one book in November", () => {
    const c = challenge(learnData());
    expect(c.read.map((b) => b.title)).toEqual(["Ostatnie życzenie", "The Pragmatic Programmer", "Diuna", "Zero to One", "Deep Work", "Psychologia pieniędzy"]);
    expect([c.goal, c.missing, c.perMonth]).toEqual([12, 5, 4]);
    expect(c.expected).toBeCloseTo((12 * 321) / 365);
    expect(c.months.map((m) => m.length)).toEqual([0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 1, 0]);
  });

  it("1 January: the pace is above zero, nothing is missing, last year's book does not count", () => {
    const c = challenge(learnData({ today: "2026-01-01", books: [makeBook({ status: "read", finishedOn: "2025-12-31" })] }));
    expect(c.expected).toBeCloseTo(12 / 365);
    expect([c.read.length, c.missing, c.perMonth]).toEqual([0, 0, 1]);
  });

  it("a leap year has 366 days", () => {
    expect(challenge(learnData({ today: "2028-12-31" })).expected).toBe(12);
    expect(challenge(learnData({ today: "2028-07-01" })).expected).toBeCloseTo(6);
  });

  it("missing counts from half a book down", () => {
    expect(challenge(learnData({ today: "2028-07-01", books: [], bookGoal: 1 })).missing).toBe(1);
    expect(challenge(learnData({ today: "2028-06-30", books: [], bookGoal: 1 })).missing).toBe(0);
  });

  it("nothing is missing after reaching the goal; on the last day of the year the monthly pace is simply the rest", () => {
    expect(challenge(learnData({ books: readCount(12, "2026-03-01") }))).toMatchObject({ missing: 0, perMonth: null });
    expect(challenge(learnData({ today: "2026-12-31", books: readCount(9, "2026-03-01") }))).toMatchObject({ missing: 3, perMonth: 3 });
  });

  it("a book with a date but another status drops out of the challenge", () => {
    expect(challenge(learnData({ books: [makeBook({ status: "now", finishedOn: "2026-05-01" })] })).read).toEqual([]);
  });
});

describe("books", () => {
  it("bookPct: from pages, from the percentage and without data", () => {
    expect(bookPct(BOOKS[0])).toBe(44);
    expect(bookPct(makeBook({ pages: null, pct: 35 }))).toBe(35);
    expect(bookPct(makeBook({ pages: null }))).toBeNull();
  });

  it("genreShare: one book each, no genre goes last, a deleted genre counts as none", () => {
    const g = genreShare(learnData());
    expect(g.map((x) => [x.genre?.name ?? null, x.n, x.pct])).toEqual([
      ["Rozwój", 1, 17],
      ["Finanse", 1, 17],
      ["Biznes", 1, 17],
      ["Fantastyka", 1, 17],
      ["Programowanie", 1, 17],
      [null, 1, 17],
    ]);
    const withoutFantasy = genreShare(learnData({ genres: GENRES.filter((x) => x.id !== "Fantastyka") }));
    expect(withoutFantasy.at(-1)).toEqual({ genre: null, n: 2, pct: 33 });
    expect(genreShare(empty)).toEqual([]);
  });

  it("coverColor: constant for an id, different for different ones", () => {
    expect(coverColor("b1")).toBe(coverColor("b1"));
    expect(new Set(BOOKS.map((b) => coverColor(b.id))).size).toBeGreaterThan(5);
    expect(coverColor("3f6c1f0e-7f1b-4a53-9d0c-2f6b8f7f9a11")).toMatch(/^#[0-9a-f]{6}$/);
  });
});

describe("study week", () => {
  const week = (o: Partial<Parameters<typeof studyWeek>[0]>) => studyWeek({ today: TODAY, log: [], blocks: [], reading: [], ...o });
  const today = (o: Partial<Parameters<typeof studyWeek>[0]>) => week(o)[6];

  it("numbers from the mockup: courses 2:00, reading 1:20, together 3:20", () => {
    const studied = week({
      log: [...Array.from({ length: 3 }, () => ({ courseId: "jpt", date: "2026-11-16", minutes: 30 })), { courseId: "py", date: TODAY, minutes: 30 }],
      reading: ["2026-11-13", "2026-11-14", "2026-11-15", "2026-11-16"].map((date) => ({ date, minutes: 20 })),
    });
    expect(studied).toEqual(learnData().week);
    expect(hm(studied.reduce((a, d) => a + d.courses + d.reading, 0))).toBe("3:20");
  });

  it("the same course and day: the larger of two numbers", () => {
    const lessons = [30, 30].map((minutes) => ({ courseId: "a", date: TODAY, minutes }));
    expect(today({ log: lessons, blocks: [{ courseId: "a", date: TODAY, minutes: 45 }] }).courses).toBe(60);
    expect(today({ log: lessons, blocks: [{ courseId: "a", date: TODAY, minutes: 60 }] }).courses).toBe(60);
    expect(today({ log: lessons, blocks: [{ courseId: "a", date: TODAY, minutes: 90 }] }).courses).toBe(90);
    // Another day is counted separately
    expect(week({ log: lessons, blocks: [{ courseId: "a", date: "2026-11-16", minutes: 45 }] }).map((d) => d.courses)).toEqual([0, 0, 0, 0, 0, 45, 60]);
  });

  it("two courses add up; without a course it is always added", () => {
    expect(today({ log: [{ courseId: "a", date: TODAY, minutes: 30 }], blocks: [{ courseId: "b", date: TODAY, minutes: 45 }] }).courses).toBe(75);
    expect(
      today({
        log: [{ courseId: "a", date: TODAY, minutes: 30 }, { courseId: null, date: TODAY, minutes: 20 }],
        blocks: [{ courseId: null, date: TODAY, minutes: 60 }, { courseId: null, date: TODAY, minutes: 15 }],
      }).courses,
    ).toBe(125);
  });

  it("seven days up to today ascending; older and future ones are left out, fractions of minutes are rounded", () => {
    const studied = week({
      log: ["2026-11-09", "2026-11-10", "2026-11-11", "2026-11-18"].map((date) => ({ courseId: "a", date, minutes: 30 })),
      reading: [{ date: TODAY, minutes: 12.5 }, { date: TODAY, minutes: 7.1 }],
    });
    expect(studied.map((d) => d.date)).toEqual(["2026-11-11", "2026-11-12", "2026-11-13", "2026-11-14", "2026-11-15", "2026-11-16", "2026-11-17"]);
    expect(studied.map((d) => d.courses)).toEqual([30, 0, 0, 0, 0, 0, 0]);
    expect(studied[6].reading).toBe(20);
  });

  it("hm and hmLong", () => {
    expect([0, 5, 200].map(hm)).toEqual(["0:00", "0:05", "3:20"]);
    expect([45, 120, 200].map(hmLong)).toEqual(["45 min", "2 h 00 min", "3 h 20 min"]);
  });
});

describe("terms and the counter", () => {
  it("the order, \"Ukończ do\" without a term of its own, checked-off and finished ones skipped", () => {
    const d = deadlines([...COURSES, makeCourse({ id: "f", status: "fin", due: "2026-11-18" })], TODAY);
    expect(d.map((x) => [x.term?.name ?? null, x.course.id, x.date, x.startMin, x.days])).toEqual([
      ["Test modułu 7", "net", "2026-11-19", 1020, 2],
      [null, "mat", "2026-11-23", null, 6],
      ["Test modułu 8", "net", "2026-12-09", null, 22],
      [null, "net", "2026-12-20", null, 33],
      [null, "jpt", "2027-01-31", null, 75],
    ]);
  });

  it("overdue ones first; on the same day those with a time go first", () => {
    const term = (id: string, date: string, startMin: number | null) => ({ id, courseId: "k", name: id, date, startMin, done: false });
    const d = deadlines([makeCourse({ due: "2026-11-20", terms: [term("b", "2026-11-20", 900), term("a", "2026-11-20", 0), term("z", "2026-11-10", null)] })], TODAY);
    expect(d.map((x) => [x.term?.id ?? null, x.days])).toEqual([["z", -7], ["a", 3], ["b", 3], [null, 3]]);
  });

  it("inProgress: books \"Czytam\" and courses \"W trakcie\"", () => {
    expect(inProgress(learnData())).toBe(5);
  });
});

describe("book tiles", () => {
  it("numbers and captions from the mockup", () => {
    const r = booksKpis(learnData());
    expect(cards(r)).toEqual([
      "Przeczytane w 2026: 6 z 12 | o 5 mniej, niż zakłada plan",
      "Czytam teraz: 2 książki | Atomic Habits, Hacking",
      "Przeczytane strony: 2 410 | w 2026 roku",
      "Nauka w ostatnich 7 dniach: 3:20 h | cel 5 h tygodniowo",
    ]);
    expect(rows(r[0])).toEqual(["Plan na dziś: 10,6 książki", "Ostatnia: Psychologia pieniędzy"]);
    expect(rows(r[1])).toEqual(["Atomic Habits: str. 142 z 320", "Hacking: str. 96 z 488"]);
    expect(rows(r[2])).toEqual(["Przeczytane w całości: 2 172 str.", "Z książek w trakcie: 238 str."]);
    expect(rows(r[3])).toEqual(["Kursy: 2 h 00 min", "Czytanie: 1 h 20 min", "Do celu brakuje: 1 h 40 min"]);
    expect(r[1].tip?.note).toBe("Książki liczą strony. Czas czytania dodaje nawyk „Czytanie 20 min”.");
    expect(r[3].tip?.note).toBe(
      "Kursy: pn 1:30, dziś 0:30 (lekcje i bloki „Kursy” w Kalendarzu). Czytanie: nawyk „Czytanie 20 min”, pt–pn po 20 min. Ta sama liczba jest w Kursach.",
    );
  });

  it("an empty module: no NaN", () => {
    const r = booksKpis(empty);
    expect(cards(r)).toEqual([
      "Przeczytane w 2026: 0 z 12 | o 11 mniej, niż zakłada plan",
      "Czytam teraz: 0 książek | nic w trakcie",
      "Przeczytane strony: 0 | w 2026 roku",
      "Nauka w ostatnich 7 dniach: 0:00 h | cel 5 h tygodniowo",
    ]);
    expect(rows(r[0])[1]).toBe("Ostatnia: —");
    expect(JSON.stringify(r)).not.toMatch(/NaN|undefined|Infinity/);
  });

  it("a book with only a percentage: in \"Czytam teraz\", without a share in the pages", () => {
    const r = booksKpis(learnData({ books: [makeBook({ title: "Stara", status: "now", pages: null, pct: 35 })] }));
    expect(cards(r)[1]).toBe("Czytam teraz: 1 książka | Stara");
    expect(rows(r[1])).toEqual(["Stara: 35%"]);
    expect(r[2].value).toBe("0");
  });

  it("the goal reached and a week above the goal", () => {
    const r = booksKpis(learnData({ books: readCount(13, "2026-03-01"), goalHours: 1 }));
    expect(cards(r)[0]).toBe("Przeczytane w 2026: 13 z 12 | cel osiągnięty");
    expect(cards(r)[3]).toBe("Nauka w ostatnich 7 dniach: 3:20 h | cel 1 h osiągnięty");
    expect(rows(r[3])[2]).toBe("Ponad cel: 2 h 20 min");
  });
});

describe("course tiles", () => {
  it("numbers and captions from the mockup", () => {
    const r = coursesKpis(learnData());
    expect(cards(r)).toEqual([
      "Kursy w trakcie: 3 | 2 planowane",
      "Następna lekcja: Burp Suite | środa 20:00, 45 min",
      "Najbliższy termin: 2 dni | Test modułu 7, 19.11",
      "Nauka w ostatnich 7 dniach: 3:20 h | cel 5 h tygodniowo",
    ]);
    expect(rows(r[0])).toEqual(["Ukończone: 2", "Czytane książki: 2", "Licznik „Nauka”: 5"]);
    expect(rows(r[1])).toEqual(["Kurs: Jr Penetration Tester", "Lekcja: 15 z 32", "Temat: Burp Suite — podstawy"]);
    expect(rows(r[2])).toEqual(["Kurs: Sieci komputerowe — CCNA 1", "Termin: 19.11.2026, 17:00", "Wszystkich terminów: 5"]);
    expect(rows(r[3])).toEqual(["Kursy: 2 h 00 min", "Czytanie: 1 h 20 min", "Ukończone lekcje: 4"]);
    expect(r[3].tip?.note).toBe(
      "Kursy to lekcje i bloki „Kursy” w Kalendarzu, czytanie to minuty z nawyku „Czytanie 20 min”, 4 × 20 min. Ta sama liczba jest w Książkach.",
    );
    // A missed block does not move
    expect(JSON.stringify(r)).not.toContain("przesuwa");
  });

  it("\"Następna lekcja\" follows the chosen course, and once it is finished returns to the first active one", () => {
    expect(cards(coursesKpis(learnData(), "py"))[1]).toBe("Następna lekcja: Słowniki i zbiory | piątek 19:00, 20 min");
    expect(cards(coursesKpis(learnData(), "lin"))[1]).toContain("Burp Suite");
  });

  it("an empty module: no NaN, \"—\" instead of numbers that do not exist", () => {
    const r = coursesKpis(empty);
    expect(cards(r)).toEqual([
      "Kursy w trakcie: 0 | żaden nie czeka",
      "Następna lekcja: — | brak kursu w trakcie",
      "Najbliższy termin: — | brak terminów",
      "Nauka w ostatnich 7 dniach: 0:00 h | cel 5 h tygodniowo",
    ]);
    expect(rows(r[3])[1]).toBe("Czytanie: brak nawyku");
    expect(JSON.stringify(r)).not.toMatch(/NaN|undefined|Infinity/);
  });

  it("a lesson without a name and without a block; a 12-hour clock; a block more than a week ahead with a date", () => {
    const lesson = (o: Parameters<typeof makeCourse>[0], clock: "24" | "12" = "24") => cards(coursesKpis(learnData({ courses: [makeCourse(o)], clock })))[1];
    expect(lesson({ done: 3 })).toBe("Następna lekcja: Lekcja 4 | bez bloku, 30 min");
    expect(lesson({ nextBlock: { date: "2026-11-18", startMin: 1200 } }, "12")).toContain("środa 8:00 PM");
    expect(lesson({ nextBlock: { date: "2026-11-25", startMin: 1200 } })).toContain("25.11, 20:00");
  });

  it("overdue terms alone do not pretend there are none; today's says \"dziś\"", () => {
    const r = (due: string) => coursesKpis(learnData({ courses: [makeCourse({ due })] }))[2];
    expect([r("2026-11-10").value, r("2026-11-10").text]).toEqual(["—", "1 po terminie"]);
    expect(cards([r(TODAY)])[0]).toBe("Najbliższy termin: dziś | ukończ „Kurs”, 17.11");
  });
});
