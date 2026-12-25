import { describe, expect, it } from "vitest";

import {
  applyOps, canEdit, copyGaps, dayTarget, dayTotals, entryGrams, entryValue, foodIndex, goalKcal, NEW_DAY, recipeMacro, restCarbs, suggestions, weekDays, DAY_CLOSED, BAD_AMOUNT,
  autoMacro, type EntryOp, type FoodData,
} from "./model";
import { entry, foodData, recipes } from "./test-data";

const TODAY = "2026-11-17";
const change = (d: FoodData, ops: EntryOp[], today = d.today) => {
  let n = 0;
  return applyOps(d.entries, ops, { today, weekStart: d.weekStart, index: foodIndex(d), now: "2026-11-17T10:00:00Z", newId: () => `n${++n}` });
};
const expectOk = (result: ReturnType<typeof applyOps>) => {
  if (!result.ok) throw new Error(result.message);
  return result;
};

describe("macro and day", () => {
  it("a recipe adds up its ingredients, also in a measure and over several servings", () => {
    const d = foodData();
    const { products } = foodIndex(d);
    const chicken = recipeMacro(recipes.find((r) => r.id === "kur")!, products);
    expect([chicken.kcal, chicken.p, chicken.f, chicken.c].map(Math.round)).toEqual([630, 48, 14, 76]);
    const oatmeal = recipes.find((r) => r.id === "ow")!;
    expect(Math.round(recipeMacro(oatmeal, products).kcal)).toBe(524);
    expect(Math.round(recipeMacro({ ...oatmeal, servings: 2 }, products).kcal)).toBe(262);
  });

  it("Tuesday from the mockup: 631 eaten, 1571 with the plan, 1549 of 3120 left", () => {
    const d = foodData();
    const day = dayTotals(d.entries, TODAY, TODAY, foodIndex(d));
    expect(day.eaten.kcal).toBe(631);
    expect(day.total.kcal).toBe(1571);
    expect([day.eatenCount, day.count, day.full]).toEqual([2, 4, false]);
    const goal = dayTarget(d, TODAY);
    expect(goal).toEqual({ kcal: 3120, base: 2400, training: 720, p: 130, f: 70, baseC: 310, c: 490 });
    expect(goal.kcal - day.total.kcal).toBe(1549);
  });

  it("past day: pending outside the total, skipped not at all", () => {
    const d = foodData({ entries: [entry("2026-11-16", "br", "jaj", 1, "eaten"), entry("2026-11-16", "lu", "kur", 1), entry("2026-11-16", "sn", "skyr", 1, "skipped")] });
    const day = dayTotals(d.entries, "2026-11-16", TODAY, foodIndex(d));
    expect(day.total.kcal).toBe(day.eaten.kcal);
    expect([day.pending.length, day.pendingKcal, day.count]).toEqual([1, 630, 1]);
  });

  it("eaten stays after a product change, the plan recomputes together with the measure", () => {
    const d = foodData();
    const heavier = d.products.map((p) => (p.id === "p-ban" ? { ...p, weight: 200, per100: { ...p.per100, kcal: 100 } } : p));
    const index = foodIndex({ ...d, products: heavier });
    expect(entryValue(d.entries.find((e) => e.date === TODAY && e.productId === "p-ban")!, index).kcal).toBe(107);
    expect(entryValue(entry("2026-11-18", "sn", "p-ban", 120, "plan", 1), index).kcal).toBe(200);
    expect(entryValue(entry("2026-11-18", "sn", "p-ban", 120), index).kcal).toBe(120);
    expect([entryGrams(entry(TODAY, "sn", "p-ban", 120, "eaten", 1), index), entryGrams(entry(TODAY, "sn", "p-ban", 120, "plan", 1), index)]).toEqual([120, 200]);
  });

  it("an empty account gives no NaN", () => {
    const d = foodData({ entries: [], recipes: [], products: [], goals: [], weightKg: null, trainings: {}, shopping: [] });
    expect(dayTotals([], TODAY, TODAY, foodIndex(d)).total).toEqual({ kcal: 0, p: 0, f: 0, c: 0 });
    expect(dayTarget(d, TODAY)).toEqual({ kcal: 2400, base: 2400, training: 0, p: null, f: null, c: null, baseC: null });
    expect(suggestions(d, TODAY, "di", 2400)).toEqual([]);
    expect(recipeMacro({ items: [], servings: 0 }, new Map())).toEqual({ kcal: 0, p: 0, f: 0, c: 0, grams: 0 });
  });
});

describe("goals", () => {
  it("three goals at 72 kg", () => {
    expect(autoMacro("keep", 72)).toEqual({ proteinG: 130, fatG: 70 });
    expect(autoMacro("cut", 72)).toEqual({ proteinG: 160, fatG: 60 });
    expect(autoMacro("bulk", 72)).toEqual({ proteinG: 130, fatG: 70 });
    expect(autoMacro("keep", null)).toBeNull();
    expect((["cut", "keep", "bulk"] as const).map((goal) => goalKcal({ baseKcal: 2400, goal }))).toEqual([2040, 2400, 2640]);
    expect([restCarbs(2400, 130, 70), restCarbs(2400, 400, 250)]).toEqual([310, -365]);
  });

  it("past days keep their goals, the first one applies before the first save", () => {
    const d = foodData({
      goals: [
        { validFrom: TODAY, baseKcal: 2000, goal: "cut", own: true, proteinG: 150, fatG: 50 },
        { validFrom: "2026-11-10", baseKcal: 2400, goal: "keep", own: false, proteinG: 130, fatG: 70 },
      ],
      trainings: {},
    });
    expect([dayTarget(d, "2026-11-16").kcal, dayTarget(d, TODAY).kcal, dayTarget(d, "2026-11-25").p, dayTarget(d, "2026-11-01").kcal]).toEqual([2400, 1700, 150, 2400]);
  });
});

describe("plate changes", () => {
  it("eat saves a snapshot, undo removes it", () => {
    const d = foodData();
    const chicken = d.entries.find((e) => e.date === TODAY && e.recipeId === "kur")!;
    const after = expectOk(change(d, [{ op: "status", id: chicken.id, status: "eaten" }]));
    expect(after.upsert).toHaveLength(1);
    expect(after.upsert[0]).toMatchObject({ status: "eaten", eatenAt: "2026-11-17T10:00:00Z", snap: { name: "Kurczak teriyaki z ryżem", kcal: 630 } });
    const undone = expectOk(change({ ...d, entries: after.entries }, [{ op: "status", id: chicken.id, status: "plan" }]));
    expect(undone.upsert[0]).toEqual(chicken);
  });

  it("an eaten piece keeps its old weight when the product measure changed", () => {
    const d = foodData();
    const banana = d.entries.find((e) => e.productId === "p-ban")!;
    d.products = d.products.map((p) => (p.id === "p-ban" ? { ...p, weight: 150 } : p));
    const { qty, snap } = expectOk(change(d, [{ op: "qty", id: banana.id, qty: 225, measureQty: 1.5 }])).upsert[0];
    expect(qty).toBe(180);
    expect(snap!.kcal).toBe(Math.round(banana.snap!.kcal * 1.5));
  });

  it("adds at the end of the meal and converts a measure amount to grams", () => {
    const d = foodData();
    const after = expectOk(change(d, [{ op: "add", date: TODAY, meal: "sn", productId: "p-ban", qty: 0, measureQty: 2 }]));
    expect(after.upsert[0]).toMatchObject({ qty: 240, measureQty: 2, status: "plan" });
    expect(after.upsert[0].position).toBeGreaterThan(Math.max(...d.entries.filter((e) => e.date === TODAY && e.meal === "sn").map((e) => e.position)));
  });

  it("after midnight it does not quietly add to yesterday", () => {
    const d = foodData();
    const add = { op: "add", date: TODAY, meal: "di", recipeId: "sal", qty: 1 } as const;
    expect(change(d, [add], "2026-11-18")).toEqual({ ok: false, message: NEW_DAY });
    // The moment of eating belongs to that day, so today's shopping is not used up
    expect(expectOk(change(d, [{ ...add, eaten: true }], "2026-11-18")).upsert[0]).toMatchObject({ status: "eaten", eatenAt: "2026-11-17T23:00:00.000Z" });
  });

  it("limits: 7 days back and the end of the fourth week", () => {
    expect([canEdit("2026-11-10", TODAY, "mon"), canEdit("2026-11-09", TODAY, "mon"), canEdit("2026-12-20", TODAY, "mon"), canEdit("2026-12-21", TODAY, "mon")]).toEqual([true, false, true, false]);
    expect(change(foodData(), [{ op: "add", date: "2026-11-09", meal: "di", recipeId: "sal", qty: 1, eaten: true }])).toEqual({ ok: false, message: DAY_CLOSED });
    expect(weekDays(TODAY, "sun", 1)[0]).toBe("2026-11-22");
  });

  it("changing the amount of an eaten entry scales the snapshot", () => {
    const d = foodData();
    const oatmeal = d.entries.find((e) => e.date === TODAY && e.recipeId === "ow")!;
    expect(expectOk(change(d, [{ op: "qty", id: oatmeal.id, qty: 1.5 }])).upsert[0].snap!.kcal).toBe(786);
    expect(change(d, [{ op: "qty", id: oatmeal.id, qty: 11 }])).toEqual({ ok: false, message: BAD_AMOUNT });
  });

  it("moves and duplicates to another day, leaves eaten ones alone", () => {
    const d = foodData();
    const chicken = d.entries.find((e) => e.date === TODAY && e.recipeId === "kur")!;
    const oatmeal = d.entries.find((e) => e.date === TODAY && e.recipeId === "ow")!;
    expect(expectOk(change(d, [{ op: "move", id: chicken.id, date: "2026-11-24", meal: "lu" }])).upsert[0]).toMatchObject({ id: chicken.id, date: "2026-11-24" });
    const copy = expectOk(change(d, [{ op: "duplicate", id: oatmeal.id, date: "2026-11-22", meal: "br" }]));
    expect(copy.upsert[0]).toMatchObject({ id: "n1", status: "plan", snap: null });
    expect(copy.entries).toHaveLength(d.entries.length + 1);
    expect(change(d, [{ op: "move", id: oatmeal.id, date: "2026-11-22", meal: "br" }]).ok).toBe(false);
  });

  it("moves within the day, and what was eaten stays eaten", () => {
    const d = foodData();
    const shake = d.entries.find((e) => e.date === "2026-11-16" && e.recipeId === "shk")!;
    expect(expectOk(change(d, [{ op: "move", id: shake.id, date: shake.date, meal: "di" }])).upsert).toEqual([{ ...shake, meal: "di", position: expect.any(Number) }]);
    expect(expectOk(change(d, [{ op: "move", id: shake.id, date: shake.date, meal: "sn" }])).upsert).toEqual([]);
  });

  it("copies only empty meals from today, without the eaten state", () => {
    const d = foodData({ entries: [...foodData().entries, entry("2026-11-10", "di", "bow", 1, "eaten"), entry("2026-11-15", "lu", "mak", 1, "skipped"), entry("2026-11-10", "br", "jaj", 1, "eaten")] });
    const { ops, meals } = copyGaps(d, weekDays(TODAY, "mon", 0));
    expect(meals).toBe(2);
    expect(ops.map((o) => o.op === "add" && [o.date, o.meal, o.recipeId])).toEqual([[TODAY, "di", "bow"], ["2026-11-22", "lu", "mak"]]);
    expect(expectOk(change(d, ops)).upsert.every((e) => e.status === "plan")).toBe(true);
  });

  it("suggests recipes that fit and are not on today's plate", () => {
    const d = foodData();
    expect(suggestions(d, TODAY, "di", 1549).map((s) => s.recipe.id)).toEqual(["bow", "sal", "mak"]);
    expect(suggestions(d, TODAY, "di", 400).map((s) => s.recipe.id)).toEqual(["sal", "shk"]);
  });
});
