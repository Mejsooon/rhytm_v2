import { describe, expect, it } from "vitest";

import {
  canContinue,
  categoriesForGoals,
  firstFree,
  habitIdeas,
  modulesForGoals,
  nearestFree,
  parseOwnBlock,
  resizedEnd,
  resumeStep,
  suggestions,
  whenOptions,
  type DraftBlock,
} from "./model";

const blok = (id: string, start: number, end: number): DraftBlock => ({ id, title: id, category: "Praca", start, end });
const g = (h: number, m = 0) => h * 60 + m;

describe("cele", () => {
  it("włączają moduły i kategorie; trening, sen i hasła nie zajmują miejsca w planie Free", () => {
    expect(modulesForGoals(["train", "sleep", "pass"])).toEqual([]);
    expect(modulesForGoals(["learn", "travel"])).toEqual(["nauka", "podroze"]);
    expect(categoriesForGoals(["train"])).toEqual(["Praca", "Sport", "Dom", "Zdrowie"]);
    expect(categoriesForGoals([])).toEqual(["Praca", "Dom", "Zdrowie"]);
  });

  it("stary, dłuższy kreator wznawia najdalej od kroku 3, a bez nowych celów od początku", () => {
    expect([0, 1, 2, 5, 7].map((n) => resumeStep(n, ["sleep"]))).toEqual([1, 1, 2, 3, 3]);
    expect(resumeStep(5, ["student"])).toBe(1);
    expect(resumeStep(3, null)).toBe(1);
  });

  it("podpowiedzi idą z celów, a to, co leży na osi, znika z listy", () => {
    expect(suggestions(["train"], ["Joga", "Rower", "Siłownia"], []).map((s) => s.title)).toEqual(["Praca albo zajęcia", "Joga", "Rower", "Spacer"]);
    expect(suggestions(["train"], [], [{ ...blok("a", 540, 600), title: "Trening" }]).map((s) => s.title)).toEqual(["Praca albo zajęcia", "Spacer"]);
  });
});

describe("oś dnia", () => {
  it("wstawia w najbliższe wolne miejsce, nie w minioną część dnia i nie na inny blok", () => {
    const bloki = [blok("a", g(9), g(13))];
    expect(nearestFree(bloki, g(10), 60, g(7))).toBe(g(8));
    expect(nearestFree(bloki, g(10), 60, g(8, 15))).toBe(g(13));
    expect(nearestFree([], g(22, 45), 60, g(7))).toBe(g(22));
    expect(nearestFree([blok("a", g(7), g(23))], g(10), 15, g(7))).toBeNull();
    // Przesuwany blok nie blokuje sam siebie
    expect(nearestFree(bloki, g(9, 15), 240, g(7), "a")).toBe(g(9, 15));
  });

  it("miniona część dnia kończy się na następnym kwadransie; jutro jest całe wolne", () => {
    expect(firstFree(g(8, 12))).toBe(g(8, 15));
    expect(firstFree(g(5))).toBe(g(7));
    expect(firstFree(null)).toBe(g(7));
  });

  it("wydłużanie zatrzymuje się na następnym bloku, a skracanie na kwadransie", () => {
    const a = blok("a", g(9), g(10));
    const bloki = [a, blok("b", g(11), g(12))];
    expect(resizedEnd(bloki, a, g(15))).toBe(g(11));
    expect(resizedEnd(bloki, a, g(8))).toBe(g(9, 15));
    expect(resizedEnd([a], a, g(24))).toBe(g(23));
  });

  it("własny blok: godzina i nazwa, najwyżej godzina albo do następnego bloku", () => {
    const bloki = [blok("a", g(18, 30), g(19))];
    expect(parseOwnBlock("18 kolacja", bloki, g(7))).toEqual({ ok: true, title: "Kolacja", start: g(18), end: g(18, 30) });
    expect(parseOwnBlock("20.15 Film", bloki, g(7))).toEqual({ ok: true, title: "Film", start: g(20, 15), end: g(21, 15) });
    for (const [tekst, fragment] of [["", "Wpisz"], ["Kolacja", "Zacznij"], ["25:00 X", "Zacznij"], ["6:00 Bieg", "zaczyna"], ["8:00 Bieg", "minęła"], ["23:00 Film", "kończy"], ["18:45 Film", "masz już"]])
      expect(parseOwnBlock(tekst, bloki, g(9))).toMatchObject({ ok: false, message: expect.stringContaining(fragment) });
  });
});

describe("nawyk i przejścia", () => {
  it("pora „po bloku” to godzina jego końca", () => {
    expect(whenOptions([blok("b", g(18), g(19)), blok("a", g(9), g(13))]).map((w) => [w.chip, w.time])).toEqual([
      ["po: a", g(13)],
      ["po: b", g(19)],
      ["rano", g(8)],
      ["wieczorem", g(20)],
    ]);
    expect(habitIdeas([])).toEqual(["Woda 2 l", "Plan na jutro, 5 min", "Spacer 20 min"]);
  });

  it("„Dalej”: imię i cel, dwa bloki, nawyk z porą", () => {
    const pusty = { name: "Mejson", goals: [], sports: [], blocks: [], habit: "", when: null, frequency: "daily" as const };
    expect(canContinue(1, pusty)).toBe(false);
    expect(canContinue(1, { ...pusty, goals: ["sleep"] })).toBe(true);
    expect(canContinue(1, { ...pusty, name: " ", goals: ["sleep"] })).toBe(false);
    expect(canContinue(2, { ...pusty, blocks: [blok("a", g(9), g(10))] })).toBe(false);
    // Pora po bloku, którego już nie ma, nie wystarcza
    expect(canContinue(3, { ...pusty, habit: "Woda", when: "a" })).toBe(false);
    expect(canContinue(3, { ...pusty, habit: "Woda", when: "rano" })).toBe(true);
  });
});
