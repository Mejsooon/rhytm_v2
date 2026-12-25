import { describe, expect, it } from "vitest";

import { weekDays } from "./model";
import { buyText, defaultPeriod, periodDays, shoppingRows } from "./shopping";
import { entry, foodData } from "./test-data";

const TODAY = "2026-11-17";

describe("shopping", () => {
  it("today from the mockup: uneaten entries, sesame and honey at home", () => {
    const rows = shoppingRows(foodData(), [TODAY]);
    expect(rows.map((r) => [r.product.name, Math.round(r.need)])).toContainEqual(["Pierś z kurczaka", 150]);
    expect(rows).toHaveLength(10);
    expect(rows.filter((r) => r.atHome).map((r) => r.product.name)).toEqual(["Miód", "Oliwa", "Sezam", "Sos teriyaki"]);
    expect(rows.some((r) => r.product.name === "Banan")).toBe(false);
  });

  it("sums the week and shows the sources", () => {
    const d = foodData();
    const chicken = shoppingRows(d, periodDays("week", d)).find((r) => r.product.id === "p-kur")!;
    // teriyaki chicken: 1 + 1 + 1.5 + 1.5 + 1 servings of 150 g, two salads of 80 g and 130 g of plain chicken
    expect(chicken.need).toBe(1190);
    expect(chicken.sources).toEqual([
      { name: "Kurczak teriyaki z ryżem", qty: 6, product: false, meals: 5 },
      { name: "Sałatka z kurczakiem i fetą", qty: 2, product: false, meals: 2 },
      { name: "produkt", qty: 130, product: true, meals: 1 },
    ]);
  });

  it("measures round up", () => {
    const ban = foodData().products.find((p) => p.id === "p-ban")!;
    expect([buyText(ban, 420), buyText(ban, 240), buyText({ ...ban, measure: null, weight: null }, 1550)]).toEqual(["4 szt. · 420 g", "2 szt. · 240 g", "1 550 g"]);
  });

  it("bought remembers the amount: a bigger plan leaves the rest, and eaten food uses up the purchase", () => {
    const bought = { productId: "p-los", atHome: false, boughtQty: 120, boughtAt: "2026-11-17T09:00:00Z" };
    const d = (entries: ReturnType<typeof entry>[]) => foodData({ entries, shopping: [bought] });
    const salmon = (x: ReturnType<typeof foodData>) => shoppingRows(x, periodDays("7d", x)).find((r) => r.product.id === "p-los")!;
    expect(salmon(d([entry(TODAY, "di", "bow", 1)]))).toMatchObject({ need: 120, have: 120, done: true });
    expect(salmon(d([entry(TODAY, "di", "bow", 1), entry("2026-11-19", "di", "bow", 1)]))).toMatchObject({ need: 240, have: 120, done: false });
    const eatenEntry = { ...entry(TODAY, "di", "bow", 1, "eaten"), eatenAt: "2026-11-17T19:30:00Z" };
    expect(salmon(d([eatenEntry, entry("2026-11-19", "di", "bow", 1)]))).toMatchObject({ need: 120, have: 0, done: false });
    const earlier = { ...eatenEntry, eatenAt: "2026-11-17T08:00:00Z" };
    expect(salmon(d([earlier, entry("2026-11-19", "di", "bow", 1)]))).toMatchObject({ have: 120, done: true });
  });

  it("a purchase for this week does not tick the next one", () => {
    const bow = [entry("2026-11-19", "di", "bow", 1), entry("2026-11-26", "di", "bow", 1)];
    const salmon = (boughtQty: number, activePeriod: "week" | "next") => {
      const d = foodData({ entries: bow, shopping: [{ productId: "p-los", atHome: false, boughtQty, boughtAt: "2026-11-17T09:00:00Z" }] });
      return shoppingRows(d, periodDays(activePeriod, d)).find((r) => r.product.id === "p-los")!;
    };
    expect(salmon(120, "week")).toMatchObject({ have: 120, reserved: 0, done: true });
    expect(salmon(120, "next")).toMatchObject({ have: 0, reserved: 120, need: 120, done: false });
    expect(salmon(240, "next")).toMatchObject({ have: 120, done: true });
  });

  it("a purchase older than 30 days is used up, and a meal confirmed the next day uses that day's purchase", () => {
    const salmon = (boughtAt: string, others: ReturnType<typeof entry>[] = []) => {
      const d = foodData({ entries: [entry("2026-11-19", "di", "bow", 1), ...others], shopping: [{ productId: "p-los", atHome: false, boughtQty: 120, boughtAt }] });
      return shoppingRows(d, periodDays("week", d)).find((r) => r.product.id === "p-los")!.done;
    };
    expect([salmon("2026-10-05T10:00:00Z"), salmon("2026-11-10T10:00:00Z")]).toEqual([false, true]);
    const yesterday = { ...entry("2026-11-16", "di", "bow", 1, "eaten"), eatenAt: "2026-11-16T23:00:00.000Z" };
    expect([salmon("2026-11-16T16:00:00Z", [yesterday]), salmon("2026-11-17T09:00:00Z", [yesterday])]).toEqual([false, true]);
  });

  it("skipped and past entries stay off the list", () => {
    const d = foodData({ entries: [entry(TODAY, "di", "bow", 1, "skipped"), entry("2026-11-16", "di", "bow", 1)] });
    expect(shoppingRows(d, weekDays(TODAY, "mon", 0))).toEqual([]);
  });

  it("periods: to the end of the week, next week, 7 days from Friday", () => {
    const d = { today: TODAY, weekStart: "mon" as const, week: 0 };
    expect([defaultPeriod(d), defaultPeriod({ ...d, today: "2026-11-20" }), defaultPeriod({ ...d, week: 2 })]).toEqual(["week", "7d", "next"]);
    expect(periodDays("week", d)).toHaveLength(6);
    expect(periodDays("next", d)[0]).toBe("2026-11-23");
    expect(periodDays("next", { ...d, week: 2 })[0]).toBe("2026-11-30");
    expect(periodDays("7d", d)[6]).toBe("2026-11-23");
  });
});
