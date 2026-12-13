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
import { DZIS, GATUNKI, KSIAZKI, ksiazka, kurs, KURSY, learnData } from "./test-data";

// Twarde spacje jako zwykłe; karta jako jeden tekst: wynik | opis | podpis
const t = (s: string) => s.replace(/ /g, " ");
const karty = (r: Readout[]) => r.map((x) => t(`${x.k}: ${[x.v, x.u].filter(Boolean).join(" ")} | ${x.d} | ${x.sub}`));
const wiersze = (r: Readout) => r.rows.map((x) => t(`${x.k}: ${x.v}`));
const pusty = learnData({ books: [], courses: [], week: studyWeek({ today: DZIS, log: [], blocks: [], reading: [] }), weekLessons: [], readingHabits: [] });
const przeczytane = (n: number, finishedOn: string) => Array.from({ length: n }, (_, i) => ksiazka({ id: `p${i}`, status: "read", finishedOn }));

describe("wyzwanie", () => {
  it("liczby z makiety: 6 z 12, brakuje 5, jedna książka w listopadzie", () => {
    const c = challenge(learnData());
    expect(c.read.map((b) => b.title)).toEqual(["Ostatnie życzenie", "The Pragmatic Programmer", "Diuna", "Zero to One", "Deep Work", "Psychologia pieniędzy"]);
    expect([c.goal, c.missing, c.perMonth]).toEqual([12, 5, 4]);
    expect(c.expected).toBeCloseTo((12 * 321) / 365);
    expect(c.months.map((m) => m.length)).toEqual([0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 1, 0]);
  });

  it("1 stycznia: tempo powyżej zera, nic nie brakuje, zeszłoroczna książka się nie liczy", () => {
    const c = challenge(learnData({ today: "2026-01-01", books: [ksiazka({ status: "read", finishedOn: "2025-12-31" })] }));
    expect(c.expected).toBeCloseTo(12 / 365);
    expect([c.read.length, c.missing, c.perMonth]).toEqual([0, 0, 1]);
  });

  it("rok przestępny ma 366 dni", () => {
    expect(challenge(learnData({ today: "2028-12-31" })).expected).toBe(12);
    expect(challenge(learnData({ today: "2028-07-01" })).expected).toBeCloseTo(6);
  });

  it("brakuje od pół książki w dół", () => {
    expect(challenge(learnData({ today: "2028-07-01", books: [], bookGoal: 1 })).missing).toBe(1);
    expect(challenge(learnData({ today: "2028-06-30", books: [], bookGoal: 1 })).missing).toBe(0);
  });

  it("po osiągnięciu celu nic nie brakuje; ostatniego dnia roku tempo miesięczne to po prostu reszta", () => {
    expect(challenge(learnData({ books: przeczytane(12, "2026-03-01") }))).toMatchObject({ missing: 0, perMonth: null });
    expect(challenge(learnData({ today: "2026-12-31", books: przeczytane(9, "2026-03-01") }))).toMatchObject({ missing: 3, perMonth: 3 });
  });

  it("książka z datą, ale z innym statusem, wypada z wyzwania", () => {
    expect(challenge(learnData({ books: [ksiazka({ status: "now", finishedOn: "2026-05-01" })] })).read).toEqual([]);
  });
});

describe("książki", () => {
  it("bookPct: ze stron, z procentu i bez danych", () => {
    expect(bookPct(KSIAZKI[0])).toBe(44);
    expect(bookPct(ksiazka({ pages: null, pct: 35 }))).toBe(35);
    expect(bookPct(ksiazka({ pages: null }))).toBeNull();
  });

  it("genreShare: po jednej książce, brak gatunku na końcu, usunięty gatunek jak brak", () => {
    const g = genreShare(learnData());
    expect(g.map((x) => [x.genre?.name ?? null, x.n, x.pct])).toEqual([
      ["Rozwój", 1, 17],
      ["Finanse", 1, 17],
      ["Biznes", 1, 17],
      ["Fantastyka", 1, 17],
      ["Programowanie", 1, 17],
      [null, 1, 17],
    ]);
    const bezDiuny = genreShare(learnData({ genres: GATUNKI.filter((x) => x.id !== "Fantastyka") }));
    expect(bezDiuny.at(-1)).toEqual({ genre: null, n: 2, pct: 33 });
    expect(genreShare(pusty)).toEqual([]);
  });

  it("coverColor: stały dla id, różny dla różnych", () => {
    expect(coverColor("b1")).toBe(coverColor("b1"));
    expect(new Set(KSIAZKI.map((b) => coverColor(b.id))).size).toBeGreaterThan(5);
    expect(coverColor("3f6c1f0e-7f1b-4a53-9d0c-2f6b8f7f9a11")).toMatch(/^#[0-9a-f]{6}$/);
  });
});

describe("tydzień nauki", () => {
  const tydzien = (o: Partial<Parameters<typeof studyWeek>[0]>) => studyWeek({ today: DZIS, log: [], blocks: [], reading: [], ...o });
  const dzis = (o: Partial<Parameters<typeof studyWeek>[0]>) => tydzien(o)[6];

  it("liczby z makiety: kursy 2:00, czytanie 1:20, razem 3:20", () => {
    const w = tydzien({
      log: [...Array.from({ length: 3 }, () => ({ courseId: "jpt", date: "2026-11-16", minutes: 30 })), { courseId: "py", date: DZIS, minutes: 30 }],
      reading: ["2026-11-13", "2026-11-14", "2026-11-15", "2026-11-16"].map((date) => ({ date, minutes: 20 })),
    });
    expect(w).toEqual(learnData().week);
    expect(hm(w.reduce((a, d) => a + d.courses + d.reading, 0))).toBe("3:20");
  });

  it("ten sam kurs i dzień: większa z dwóch liczb", () => {
    const lekcje = [30, 30].map((minutes) => ({ courseId: "a", date: DZIS, minutes }));
    expect(dzis({ log: lekcje, blocks: [{ courseId: "a", date: DZIS, minutes: 45 }] }).courses).toBe(60);
    expect(dzis({ log: lekcje, blocks: [{ courseId: "a", date: DZIS, minutes: 60 }] }).courses).toBe(60);
    expect(dzis({ log: lekcje, blocks: [{ courseId: "a", date: DZIS, minutes: 90 }] }).courses).toBe(90);
    // inny dzień to osobny rachunek
    expect(tydzien({ log: lekcje, blocks: [{ courseId: "a", date: "2026-11-16", minutes: 45 }] }).map((d) => d.courses)).toEqual([0, 0, 0, 0, 0, 45, 60]);
  });

  it("dwa kursy się sumują; bez kursu zawsze się dodaje", () => {
    expect(dzis({ log: [{ courseId: "a", date: DZIS, minutes: 30 }], blocks: [{ courseId: "b", date: DZIS, minutes: 45 }] }).courses).toBe(75);
    expect(
      dzis({
        log: [{ courseId: "a", date: DZIS, minutes: 30 }, { courseId: null, date: DZIS, minutes: 20 }],
        blocks: [{ courseId: null, date: DZIS, minutes: 60 }, { courseId: null, date: DZIS, minutes: 15 }],
      }).courses,
    ).toBe(125);
  });

  it("siedem dni do dziś rosnąco; starsze i przyszłe nie wchodzą, ułamki minut zaokrąglone", () => {
    const w = tydzien({
      log: ["2026-11-09", "2026-11-10", "2026-11-11", "2026-11-18"].map((date) => ({ courseId: "a", date, minutes: 30 })),
      reading: [{ date: DZIS, minutes: 12.5 }, { date: DZIS, minutes: 7.1 }],
    });
    expect(w.map((d) => d.date)).toEqual(["2026-11-11", "2026-11-12", "2026-11-13", "2026-11-14", "2026-11-15", "2026-11-16", "2026-11-17"]);
    expect(w.map((d) => d.courses)).toEqual([30, 0, 0, 0, 0, 0, 0]);
    expect(w[6].reading).toBe(20);
  });

  it("hm i hmLong", () => {
    expect([0, 5, 200].map(hm)).toEqual(["0:00", "0:05", "3:20"]);
    expect([45, 120, 200].map(hmLong)).toEqual(["45 min", "2 h 00 min", "3 h 20 min"]);
  });
});

describe("terminy i licznik", () => {
  it("kolejność, „Ukończ do” bez terminu własnego, odhaczone i ukończone pominięte", () => {
    const d = deadlines([...KURSY, kurs({ id: "f", status: "fin", due: "2026-11-18" })], DZIS);
    expect(d.map((x) => [x.term?.name ?? null, x.course.id, x.date, x.startMin, x.days])).toEqual([
      ["Test modułu 7", "net", "2026-11-19", 1020, 2],
      [null, "mat", "2026-11-23", null, 6],
      ["Test modułu 8", "net", "2026-12-09", null, 22],
      [null, "net", "2026-12-20", null, 33],
      [null, "jpt", "2027-01-31", null, 75],
    ]);
  });

  it("po terminie na początku; tego samego dnia najpierw z godziną", () => {
    const termin = (id: string, date: string, startMin: number | null) => ({ id, courseId: "k", name: id, date, startMin, done: false });
    const d = deadlines([kurs({ due: "2026-11-20", terms: [termin("b", "2026-11-20", 900), termin("a", "2026-11-20", 0), termin("z", "2026-11-10", null)] })], DZIS);
    expect(d.map((x) => [x.term?.id ?? null, x.days])).toEqual([["z", -7], ["a", 3], ["b", 3], [null, 3]]);
  });

  it("inProgress: książki Czytam i kursy W trakcie", () => {
    expect(inProgress(learnData())).toBe(5);
  });
});

describe("odczyt książek", () => {
  it("liczby i podpisy z makiety", () => {
    const r = booksReadout(learnData());
    expect(karty(r)).toEqual([
      "Wyzwanie 2026: 6 / 12 | brakuje 5 do tempa | zostało 6 do końca roku",
      "Czytam teraz: 2 książki | 44% · 20% | Atomic Habits, Hacking",
      "Strony: 2 410 str. | w 2026, z bieżącymi | 2 172 z przeczytanych",
      "Średnia ocena: 4,1 / 5 | 7 ocen | także z 2025",
      "Do przeczytania: 2 | na półce czeka | 1 376 str. razem",
      "Nauka · tydzień: 3:20 / 5 h | kursy 2:00 | czytanie 1:20 · 11–17.11",
    ]);
    expect(r.map((x) => [x.bar, x.tone])).toEqual([[50, "dn"], [null, null], [null, null], [null, null], [null, null], [67, null]]);
    expect(wiersze(r[0])).toEqual(["Przeczytane w 2026: 6 z 12", "Tempo na dziś: 10,6 książki", "Ostatnia: Psychologia pieniędzy"]);
    expect(wiersze(r[1])).toEqual(["Atomic Habits: str. 142 z 320", "Hacking: str. 96 z 488"]);
    expect(wiersze(r[2])).toEqual(["Przeczytane w całości: 2 172 str.", "Z książek w trakcie: 238 str."]);
    expect(wiersze(r[3])).toEqual(["5★: 2", "4★: 4", "3★: 1"]);
    expect(wiersze(r[4])).toEqual(["Tytuły: The Web Application Hacker’s Handbook", ": Clean Code"]);
    expect(wiersze(r[5])).toEqual(["Tydzień: 11–17.11", "Kursy: 2 h 00 min", "Czytanie: 1 h 20 min", "Do celu 5 h brakuje: 1 h 40 min"]);
    expect(r[1].note).toBe("Książki liczą strony. Czas czytania dodaje nawyk „Czytanie 20 min”.");
    expect(r[5].note).toBe("Kursy: pn 1:30, dziś 0:30 (lekcje i bloki „Kursy” w Kalendarzu). Czytanie: nawyk „Czytanie 20 min”, pt–pn po 20 min.");
  });

  it("pusty moduł: bez NaN, średnia „—”", () => {
    const r = booksReadout(pusty);
    expect(karty(r)).toEqual([
      "Wyzwanie 2026: 0 / 12 | brakuje 11 do tempa | zostało 12 do końca roku",
      "Czytam teraz: 0 książek | nic w trakcie | ",
      "Strony: 0 str. | w 2026, z bieżącymi | 0 z przeczytanych",
      "Średnia ocena: — / 5 | 0 ocen | ",
      "Do przeczytania: 0 | na półce czeka | 0 str. razem",
      "Nauka · tydzień: 0:00 / 5 h | kursy 0:00 | czytanie 0:00 · 11–17.11",
    ]);
    expect(wiersze(r[0])[2]).toBe("Ostatnia: —");
    expect(JSON.stringify(r)).not.toMatch(/NaN|undefined|Infinity/);
  });

  it("książka z samym procentem: w „Czytam teraz”, bez udziału w „Stronach”", () => {
    const r = booksReadout(learnData({ books: [ksiazka({ title: "Stara", status: "now", pages: null, pct: 35 })] }));
    expect(karty(r)[1]).toBe("Czytam teraz: 1 książka | 35% | Stara");
    expect(wiersze(r[1])).toEqual(["Stara: 35%"]);
    expect(r[2].v).toBe("0");
  });

  it("cel osiągnięty i tydzień ponad cel", () => {
    const r = booksReadout(learnData({ books: przeczytane(13, "2026-03-01"), goalHours: 1 }));
    expect(karty(r)[0]).toBe("Wyzwanie 2026: 13 / 12 | cel osiągnięty | możesz podnieść cel");
    expect([r[0].bar, r[0].tone, r[5].bar]).toEqual([100, "up", 100]);
    expect(wiersze(r[5])[3]).toBe("Ponad cel 1 h: 2 h 20 min");
  });

  it("ocena książki spoza przeczytanych się nie liczy; długa lista ma skrót", () => {
    const r = booksReadout(learnData({ books: [ksiazka({ status: "now", rating: 5 }), ...Array.from({ length: 9 }, (_, i) => ksiazka({ id: `w${i}`, title: `T${i}` }))] }));
    expect(r[3].v).toBe("—");
    expect(wiersze(r[4]).slice(-2)).toEqual([": T5", ": i 3 więcej"]);
  });
});

describe("odczyt kursów", () => {
  it("liczby i podpisy z makiety", () => {
    const r = coursesReadout(learnData());
    expect(karty(r)).toEqual([
      "W trakcie: 3 z 7 | 2 planowane | + 2 książki = 5 w toku",
      "Następna lekcja: Burp Suite | podstawy · śr. 20:00 | lekcja 15 z 32 · 45 min",
      "Lekcje w tygodniu: 4 lekcje | 2 h 00 min kursów | pn 3 · dziś 1",
      "Najbliższy termin: 2 dni | Test modułu 7 | 19.11, 17:00 · Sieci komputerowe — CCNA 1",
      "Certyfikaty: 2 | ostatni 03.11 | Linux Fundamentals",
      "Nauka · tydzień: 3:20 / 5 h | 67% · zostało 1:40 | ",
    ]);
    expect(r.map((x) => [x.bar, x.tone])).toEqual([[null, null], [null, "up"], [null, "up"], [null, null], [null, null], [67, null]]);
    expect(wiersze(r[0])).toEqual(["Kursy W trakcie: 3", "Ukończone: 2", "Czytane książki: 2", "Licznik „Nauka”: 5"]);
    expect(wiersze(r[1])).toEqual(["Najbliższy blok: środa 20:00", "Kategoria: Kursy"]);
    expect(wiersze(r[2])).toEqual(["Ukończone lekcje: 4", "Okres: 7 dni do dziś", "Jedna lekcja: 20–60 min"]);
    expect(wiersze(r[3])).toEqual(["Kurs: Sieci komputerowe — CCNA 1", "Termin: 19.11.2026, 17:00", "Wszystkich terminów: 5"]);
    expect(wiersze(r[5])).toEqual(["Kursy: 2 h 00 min", "Czytanie: 1 h 20 min"]);
    expect(r[5].note).toBe("Kursy to lekcje i bloki Kursy w Kalendarzu, czytanie to minuty z nawyku „Czytanie 20 min”, 4 × 20 min. Ta sama liczba na planszy Książki.");
    // decyzja 8: blok się nie przesuwa
    expect(JSON.stringify(r)).not.toContain("przesuwa");
  });

  it("„Następna lekcja” idzie za wybranym kursem, a po jego ukończeniu wraca do pierwszego aktywnego", () => {
    expect(karty(coursesReadout(learnData(), "py"))[1]).toBe("Następna lekcja: Słowniki i zbiory | pt. 19:00 | lekcja 42 z 64 · 20 min");
    expect(karty(coursesReadout(learnData(), "lin"))[1]).toContain("Burp Suite");
  });

  it("pusty moduł: bez NaN, „—” zamiast liczb, których nie ma", () => {
    const r = coursesReadout(pusty);
    expect(karty(r)).toEqual([
      "W trakcie: 0 z 0 | 0 planowanych | + 0 książek = 0 w toku",
      "Następna lekcja: — | brak kursu w trakcie | ",
      "Lekcje w tygodniu: 0 lekcji | 0 min kursów | ",
      "Najbliższy termin: — | brak terminów | ",
      "Certyfikaty: 0 | jeszcze żaden | ",
      "Nauka · tydzień: 0:00 / 5 h | 0% · zostało 5:00 | ",
    ]);
    expect(wiersze(r[5])[1]).toBe("Czytanie: brak nawyku");
    expect(JSON.stringify(r)).not.toMatch(/NaN|undefined|Infinity/);
  });

  it("lekcja bez nazwy i bez bloku; zegar 12-godzinny; blok za ponad tydzień z datą", () => {
    const lekcja = (o: Parameters<typeof kurs>[0], clock: "24" | "12" = "24") => karty(coursesReadout(learnData({ courses: [kurs(o)], clock })))[1];
    expect(lekcja({ done: 3 })).toBe("Następna lekcja: Lekcja 4 | bez bloku | z 10 · 30 min");
    expect(lekcja({ nextBlock: { date: "2026-11-18", startMin: 1200 } }, "12")).toContain("śr. 8:00 PM");
    expect(lekcja({ nextBlock: { date: "2026-11-25", startMin: 1200 } })).toContain("25.11, 20:00");
  });

  it("same terminy po czasie nie udają braku terminów; dzisiejszy to 0 dni", () => {
    const r = (due: string) => coursesReadout(learnData({ courses: [kurs({ due })] }))[3];
    expect([r("2026-11-10").v, r("2026-11-10").d, r("2026-11-10").tone]).toEqual(["—", "1 po terminie", "dn"]);
    expect(karty([r(DZIS)])[0]).toBe("Najbliższy termin: 0 dni | Kurs | 17.11 · zostało 10 lekcji");
  });
});
