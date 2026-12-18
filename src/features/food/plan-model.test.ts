import { describe, expect, it } from "vitest";

import { foodIndex, type FoodData } from "./model";
import { macroRows, planDays, planReadout, stepAmount, weekAverage, weekComments, weekRange } from "./plan-model";
import { periodDays, shoppingRows } from "./shopping";
import { entry, foodData, products } from "./test-data";

const compute = (d: FoodData) => {
  const index = foodIndex(d);
  const days = planDays(d, index);
  return { days, avg: weekAverage(days), readout: planReadout(d, index, days, shoppingRows(d, periodDays("week", d)), "wt 17.11 – nd 22.11"), comments: weekComments(d, days) };
};

describe("week from the mockup", () => {
  const { avg, readout, comments } = compute(foodData());

  it("the readout has the mockup numbers", () => {
    expect(readout.map((r) => r.v)).toEqual(["5", "2 367", "174", "5", "23", "18"]);
    expect(readout[0].d).toBe("2 niepełne: wt, nd");
    expect(readout[0].rows).toEqual([{ k: "wt", v: "bez kolacji" }, { k: "nd", v: "pusta" }]);
    expect(readout[1]).toMatchObject({ u: "/ 2 892", d: "82% zapotrzebowania", sub: "z 6 dni z planem" });
    expect(readout[3]).toMatchObject({ u: "· +2 950 kcal", d: "1 zrobiony · 4 w planie" });
  });

  it("macro and hints", () => {
    expect(macroRows(avg).map((m) => [m.value, m.goal])).toEqual([["2 367", "2 892"], ["174", "130"], ["59", "70"], ["281", "433"]]);
    expect(comments.map((x) => x.text)).toEqual([
      "Białko 134% celu. Najmniej we wtorek (111 g) — dodaj skyr albo shake.",
      "W dni treningowe brakuje kcal (wt −1 549, czw −360, pt −390, sob −530). Dołóż węgle: ryż, płatki albo banana.",
    ]);
  });
});

it("a day with an unconfirmed meal drops out of the averages, and a skipped one does not count", () => {
  const { days, avg, readout, comments } = compute(
    foodData({ entries: [entry("2026-11-16", "br", "ow", 1, "eaten"), entry("2026-11-16", "lu", "kur", 1), entry("2026-11-16", "di", "sal", 1, "skipped"), entry("2026-11-18", "br", "ow", 1)] }),
  );
  expect(days[0].totals.pending).toHaveLength(1);
  expect(avg).toMatchObject({ days: 1, kcal: 524 });
  expect(readout[1].sub).toBe("z 1 dnia, 1 czeka");
  expect(comments.at(-1)!.text).toBe("Bez pn 16.11 w średnich, bo jeden posiłek czeka na potwierdzenie.");
});

it("an empty week without weight and goals gives no NaN", () => {
  const { avg, readout, comments } = compute(foodData({ entries: [], goals: [], weightKg: null, trainings: {}, recipes: [], shopping: [] }));
  expect(JSON.stringify([readout, macroRows(avg)])).not.toMatch(/NaN|Infinity|undefined/);
  expect(readout[1]).toMatchObject({ v: "0", u: "/ 2 400" });
  expect(readout[2].d).toBe("podaj wagę w Profilu");
  expect(comments).toEqual([{ warn: false, text: "Zaplanuj posiłki, a policzymy makro tygodnia." }]);
});

it("week range across months and from Sunday", () => {
  expect(weekRange({ today: "2026-11-17", weekStart: "mon" }, 0)).toBe("16–22.11");
  expect(weekRange({ today: "2026-11-17", weekStart: "mon" }, 2)).toBe("30.11–6.12");
  expect(weekRange({ today: "2026-11-17", weekStart: "sun" }, 0)).toBe("15–21.11");
});

it("amount step: half a serving, half a measure or 10 g, within limits", () => {
  const banana = products.find((p) => p.name === "Banan")!;
  expect(stepAmount({ recipeId: "ow", qty: 1, measureQty: null }, undefined, 1)).toEqual({ qty: 1.5, measureQty: null });
  expect(stepAmount({ recipeId: "ow", qty: 0.5, measureQty: null }, undefined, -1)).toBeNull();
  expect(stepAmount({ recipeId: null, qty: 120, measureQty: 1 }, banana, 1)).toEqual({ qty: 180, measureQty: 1.5 });
  expect(stepAmount({ recipeId: null, qty: 60, measureQty: 0.5 }, banana, -1)).toBeNull();
  // An amount typed in grams stays in grams, though the product has a measure
  expect(stepAmount({ recipeId: null, qty: 150, measureQty: null }, banana, -1)).toEqual({ qty: 140, measureQty: null });
  expect(stepAmount({ recipeId: null, qty: 2000, measureQty: null }, banana, 1)).toBeNull();
});
