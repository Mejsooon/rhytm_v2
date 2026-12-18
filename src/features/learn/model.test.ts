import { describe, expect, it } from "vitest";

import {
  bookPct,
  booksReadout,
  challenge,
  coursesReadout,
  coverColor,
  deadlines,
  genreShare,
  hm,
  hmLong,
  inProgress,
  studyWeek,
  type Readout,
} from "./model";
import { TODAY, GENRES, BOOKS, makeBook, makeCourse, COURSES, learnData } from "./test-data";

// Non-breaking spaces as plain ones; a card as one text: result | description | caption
const t = (s: string) => s.replace(/ /g, " ");
const cards = (r: Readout[]) => r.map((x) => t(`${x.k}: ${[x.v, x.u].filter(Boolean).join(" ")} | ${x.d} | ${x.sub}`));
const rows = (r: Readout) => r.rows.map((x) => t(`${x.k}: ${x.v}`));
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

describe("book readout", () => {
  it("numbers and captions from the mockup", () => {
    const r = booksReadout(learnData());
    expect(cards(r)).toEqual([
      "Wyzwanie 2026: 6 / 12 | brakuje 5 do tempa | zostało 6 do końca roku",
      "Czytam teraz: 2 książki | 44% · 20% | Atomic Habits, Hacking",
      "Strony: 2 410 str. | w 2026, z bieżącymi | 2 172 z przeczytanych",
      "Średnia ocena: 4,1 / 5 | 7 ocen | także z 2025",
      "Do przeczytania: 2 | na półce czeka | 1 376 str. razem",
      "Nauka · tydzień: 3:20 / 5 h | kursy 2:00 | czytanie 1:20 · 11–17.11",
    ]);
    expect(r.map((x) => [x.bar, x.tone])).toEqual([[50, "dn"], [null, null], [null, null], [null, null], [null, null], [67, null]]);
    expect(rows(r[0])).toEqual(["Przeczytane w 2026: 6 z 12", "Tempo na dziś: 10,6 książki", "Ostatnia: Psychologia pieniędzy"]);
    expect(rows(r[1])).toEqual(["Atomic Habits: str. 142 z 320", "Hacking: str. 96 z 488"]);
    expect(rows(r[2])).toEqual(["Przeczytane w całości: 2 172 str.", "Z książek w trakcie: 238 str."]);
    expect(rows(r[3])).toEqual(["5★: 2", "4★: 4", "3★: 1"]);
    expect(rows(r[4])).toEqual(["Tytuły: The Web Application Hacker’s Handbook", ": Clean Code"]);
    expect(rows(r[5])).toEqual(["Tydzień: 11–17.11", "Kursy: 2 h 00 min", "Czytanie: 1 h 20 min", "Do celu 5 h brakuje: 1 h 40 min"]);
    expect(r[1].note).toBe("Książki liczą strony. Czas czytania dodaje nawyk „Czytanie 20 min”.");
    expect(r[5].note).toBe("Kursy: pn 1:30, dziś 0:30 (lekcje i bloki „Kursy” w Kalendarzu). Czytanie: nawyk „Czytanie 20 min”, pt–pn po 20 min.");
  });

  it("an empty module: no NaN, the average is \"—\"", () => {
    const r = booksReadout(empty);
    expect(cards(r)).toEqual([
      "Wyzwanie 2026: 0 / 12 | brakuje 11 do tempa | zostało 12 do końca roku",
      "Czytam teraz: 0 książek | nic w trakcie | ",
      "Strony: 0 str. | w 2026, z bieżącymi | 0 z przeczytanych",
      "Średnia ocena: — / 5 | 0 ocen | ",
      "Do przeczytania: 0 | na półce czeka | 0 str. razem",
      "Nauka · tydzień: 0:00 / 5 h | kursy 0:00 | czytanie 0:00 · 11–17.11",
    ]);
    expect(rows(r[0])[2]).toBe("Ostatnia: —");
    expect(JSON.stringify(r)).not.toMatch(/NaN|undefined|Infinity/);
  });

  it("a book with only a percentage: in \"Czytam teraz\", without a share in \"Stronach\"", () => {
    const r = booksReadout(learnData({ books: [makeBook({ title: "Stara", status: "now", pages: null, pct: 35 })] }));
    expect(cards(r)[1]).toBe("Czytam teraz: 1 książka | 35% | Stara");
    expect(rows(r[1])).toEqual(["Stara: 35%"]);
    expect(r[2].v).toBe("0");
  });

  it("the goal reached and a week above the goal", () => {
    const r = booksReadout(learnData({ books: readCount(13, "2026-03-01"), goalHours: 1 }));
    expect(cards(r)[0]).toBe("Wyzwanie 2026: 13 / 12 | cel osiągnięty | możesz podnieść cel");
    expect([r[0].bar, r[0].tone, r[5].bar]).toEqual([100, "up", 100]);
    expect(rows(r[5])[3]).toBe("Ponad cel 1 h: 2 h 20 min");
  });

  it("a rating of a book that is not read does not count; a long list is shortened", () => {
    const r = booksReadout(learnData({ books: [makeBook({ status: "now", rating: 5 }), ...Array.from({ length: 9 }, (_, i) => makeBook({ id: `w${i}`, title: `T${i}` }))] }));
    expect(r[3].v).toBe("—");
    expect(rows(r[4]).slice(-2)).toEqual([": T5", ": i 3 więcej"]);
  });
});

describe("course readout", () => {
  it("numbers and captions from the mockup", () => {
    const r = coursesReadout(learnData());
    expect(cards(r)).toEqual([
      "W trakcie: 3 z 7 | 2 planowane | + 2 książki = 5 w toku",
      "Następna lekcja: Burp Suite | podstawy · śr. 20:00 | lekcja 15 z 32 · 45 min",
      "Lekcje w tygodniu: 4 lekcje | 2 h 00 min kursów | pn 3 · dziś 1",
      "Najbliższy termin: 2 dni | Test modułu 7 | 19.11, 17:00 · Sieci komputerowe — CCNA 1",
      "Certyfikaty: 2 | ostatni 03.11 | Linux Fundamentals",
      "Nauka · tydzień: 3:20 / 5 h | 67% · zostało 1:40 | ",
    ]);
    expect(r.map((x) => [x.bar, x.tone])).toEqual([[null, null], [null, "up"], [null, "up"], [null, null], [null, null], [67, null]]);
    expect(rows(r[0])).toEqual(["Kursy W trakcie: 3", "Ukończone: 2", "Czytane książki: 2", "Licznik „Nauka”: 5"]);
    expect(rows(r[1])).toEqual(["Najbliższy blok: środa 20:00", "Kategoria: Kursy"]);
    expect(rows(r[2])).toEqual(["Ukończone lekcje: 4", "Okres: 7 dni do dziś", "Jedna lekcja: 20–60 min"]);
    expect(rows(r[3])).toEqual(["Kurs: Sieci komputerowe — CCNA 1", "Termin: 19.11.2026, 17:00", "Wszystkich terminów: 5"]);
    expect(rows(r[5])).toEqual(["Kursy: 2 h 00 min", "Czytanie: 1 h 20 min"]);
    expect(r[5].note).toBe("Kursy to lekcje i bloki Kursy w Kalendarzu, czytanie to minuty z nawyku „Czytanie 20 min”, 4 × 20 min. Ta sama liczba na planszy Książki.");
    // A missed block does not move
    expect(JSON.stringify(r)).not.toContain("przesuwa");
  });

  it("\"Następna lekcja\" follows the chosen course, and once it is finished returns to the first active one", () => {
    expect(cards(coursesReadout(learnData(), "py"))[1]).toBe("Następna lekcja: Słowniki i zbiory | pt. 19:00 | lekcja 42 z 64 · 20 min");
    expect(cards(coursesReadout(learnData(), "lin"))[1]).toContain("Burp Suite");
  });

  it("an empty module: no NaN, \"—\" instead of numbers that do not exist", () => {
    const r = coursesReadout(empty);
    expect(cards(r)).toEqual([
      "W trakcie: 0 z 0 | 0 planowanych | + 0 książek = 0 w toku",
      "Następna lekcja: — | brak kursu w trakcie | ",
      "Lekcje w tygodniu: 0 lekcji | 0 min kursów | ",
      "Najbliższy termin: — | brak terminów | ",
      "Certyfikaty: 0 | jeszcze żaden | ",
      "Nauka · tydzień: 0:00 / 5 h | 0% · zostało 5:00 | ",
    ]);
    expect(rows(r[5])[1]).toBe("Czytanie: brak nawyku");
    expect(JSON.stringify(r)).not.toMatch(/NaN|undefined|Infinity/);
  });

  it("a lesson without a name and without a block; a 12-hour clock; a block more than a week ahead with a date", () => {
    const lesson = (o: Parameters<typeof makeCourse>[0], clock: "24" | "12" = "24") => cards(coursesReadout(learnData({ courses: [makeCourse(o)], clock })))[1];
    expect(lesson({ done: 3 })).toBe("Następna lekcja: Lekcja 4 | bez bloku | z 10 · 30 min");
    expect(lesson({ nextBlock: { date: "2026-11-18", startMin: 1200 } }, "12")).toContain("śr. 8:00 PM");
    expect(lesson({ nextBlock: { date: "2026-11-25", startMin: 1200 } })).toContain("25.11, 20:00");
  });

  it("overdue terms alone do not pretend there are none; today's is 0 days", () => {
    const r = (due: string) => coursesReadout(learnData({ courses: [makeCourse({ due })] }))[3];
    expect([r("2026-11-10").v, r("2026-11-10").d, r("2026-11-10").tone]).toEqual(["—", "1 po terminie", "dn"]);
    expect(cards([r(TODAY)])[0]).toBe("Najbliższy termin: 0 dni | Kurs | 17.11 · zostało 10 lekcji");
  });
});
