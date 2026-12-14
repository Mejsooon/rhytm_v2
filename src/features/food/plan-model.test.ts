import { describe, expect, it } from "vitest";

import { foodIndex, type FoodData } from "./model";
import { macroRows, planDays, planReadout, stepAmount, weekAverage, weekComments, weekRange } from "./plan-model";
import { periodDays, shoppingRows } from "./shopping";
import { entry, foodData, products } from "./test-data";

const licz = (d: FoodData) => {
  const index = foodIndex(d);
  const days = planDays(d, index);
  return { days, sr: weekAverage(days), odczyt: planReadout(d, index, days, shoppingRows(d, periodDays("week", d)), "wt 17.11 – nd 22.11"), uwagi: weekComments(d, days) };
};

describe("tydzień z makiety", () => {
  const { sr, odczyt, uwagi } = licz(foodData());

  it("odczyt ma liczby z makiety", () => {
    expect(odczyt.map((r) => r.v)).toEqual(["5", "2 367", "174", "5", "23", "18"]);
    expect(odczyt[0].d).toBe("2 niepełne: wt, nd");
    expect(odczyt[0].rows).toEqual([{ k: "wt", v: "bez kolacji" }, { k: "nd", v: "pusta" }]);
    expect(odczyt[1]).toMatchObject({ u: "/ 2 892", d: "82% zapotrzebowania", sub: "z 6 dni z planem" });
    expect(odczyt[3]).toMatchObject({ u: "· +2 950 kcal", d: "1 zrobiony · 4 w planie" });
  });

  it("makro i podpowiedzi", () => {
    expect(macroRows(sr).map((m) => [m.value, m.goal])).toEqual([["2 367", "2 892"], ["174", "130"], ["59", "70"], ["281", "433"]]);
    expect(uwagi.map((x) => x.text)).toEqual([
      "Białko 134% celu. Najmniej we wtorek (111 g) — dodaj skyr albo shake.",
      "W dni treningowe brakuje kcal (wt −1 549, czw −360, pt −390, sob −530). Dołóż węgle: ryż, płatki albo banana.",
    ]);
  });
});

it("dzień z niepotwierdzonym posiłkiem wypada ze średnich, a pominięty się nie liczy", () => {
  const { days, sr, odczyt, uwagi } = licz(
    foodData({ entries: [entry("2026-11-16", "br", "ow", 1, "eaten"), entry("2026-11-16", "lu", "kur", 1), entry("2026-11-16", "di", "sal", 1, "skipped"), entry("2026-11-18", "br", "ow", 1)] }),
  );
  expect(days[0].totals.pending).toHaveLength(1);
  expect(sr).toMatchObject({ days: 1, kcal: 524 });
  expect(odczyt[1].sub).toBe("z 1 dnia, 1 czeka");
  expect(uwagi.at(-1)!.text).toBe("Bez pn 16.11 w średnich, bo jeden posiłek czeka na potwierdzenie.");
});

it("pusty tydzień bez wagi i celów nie daje NaN", () => {
  const { sr, odczyt, uwagi } = licz(foodData({ entries: [], goals: [], weightKg: null, trainings: {}, recipes: [], shopping: [] }));
  expect(JSON.stringify([odczyt, macroRows(sr)])).not.toMatch(/NaN|Infinity|undefined/);
  expect(odczyt[1]).toMatchObject({ v: "0", u: "/ 2 400" });
  expect(odczyt[2].d).toBe("podaj wagę w Profilu");
  expect(uwagi).toEqual([{ warn: false, text: "Zaplanuj posiłki, a policzymy makro tygodnia." }]);
});

it("zakres tygodnia na przełomie miesięcy i od niedzieli", () => {
  expect(weekRange({ today: "2026-11-17", weekStart: "mon" }, 0)).toBe("16–22.11");
  expect(weekRange({ today: "2026-11-17", weekStart: "mon" }, 2)).toBe("30.11–6.12");
  expect(weekRange({ today: "2026-11-17", weekStart: "sun" }, 0)).toBe("15–21.11");
});

it("krok ilości: pół porcji, pół miary albo 10 g, w granicach", () => {
  const banan = products.find((p) => p.name === "Banan")!;
  expect(stepAmount({ recipeId: "ow", qty: 1, measureQty: null }, undefined, 1)).toEqual({ qty: 1.5, measureQty: null });
  expect(stepAmount({ recipeId: "ow", qty: 0.5, measureQty: null }, undefined, -1)).toBeNull();
  expect(stepAmount({ recipeId: null, qty: 120, measureQty: 1 }, banan, 1)).toEqual({ qty: 180, measureQty: 1.5 });
  expect(stepAmount({ recipeId: null, qty: 60, measureQty: 0.5 }, banan, -1)).toBeNull();
  // Ilość wpisana w gramach zostaje w gramach, choć produkt ma miarę
  expect(stepAmount({ recipeId: null, qty: 150, measureQty: null }, banan, -1)).toEqual({ qty: 140, measureQty: null });
  expect(stepAmount({ recipeId: null, qty: 2000, measureQty: null }, banan, 1)).toBeNull();
});
