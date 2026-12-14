import { describe, expect, it } from "vitest";

import { weekDays } from "./model";
import { buyText, defaultPeriod, periodDays, shoppingRows } from "./shopping";
import { entry, foodData } from "./test-data";

const DZIS = "2026-11-17";

describe("zakupy", () => {
  it("dziś z makiety: niezjedzone pozycje, sezam i miód w domu", () => {
    const w = shoppingRows(foodData(), [DZIS]);
    expect(w.map((r) => [r.product.name, Math.round(r.need)])).toContainEqual(["Pierś z kurczaka", 150]);
    expect(w).toHaveLength(10);
    expect(w.filter((r) => r.atHome).map((r) => r.product.name)).toEqual(["Miód", "Oliwa", "Sezam", "Sos teriyaki"]);
    expect(w.some((r) => r.product.name === "Banan")).toBe(false);
  });

  it("sumuje tydzień i pokazuje źródła", () => {
    const d = foodData();
    const kurczak = shoppingRows(d, periodDays("week", d)).find((r) => r.product.id === "p-kur")!;
    // kurczak teriyaki: 1 + 1 + 1,5 + 1,5 + 1 porcji po 150 g, dwie sałatki po 80 g i 130 g samego kurczaka
    expect(kurczak.need).toBe(1190);
    expect(kurczak.sources).toEqual([
      { name: "Kurczak teriyaki z ryżem", qty: 6, product: false },
      { name: "Sałatka z kurczakiem i fetą", qty: 2, product: false },
      { name: "produkt", qty: 130, product: true },
    ]);
  });

  it("miary w górę", () => {
    const ban = foodData().products.find((p) => p.id === "p-ban")!;
    expect([buyText(ban, 420), buyText(ban, 240), buyText({ ...ban, measure: null, weight: null }, 1550)]).toEqual(["4 szt. · 420 g", "2 szt. · 240 g", "1 550 g"]);
  });

  it("kupione pamięta ilość: większy plan zostawia resztę, a zjedzone zużywa zakup", () => {
    const kupione = { productId: "p-los", atHome: false, boughtQty: 120, boughtAt: "2026-11-17T09:00:00Z" };
    const d = (entries: ReturnType<typeof entry>[]) => foodData({ entries, shopping: [kupione] });
    const losos = (x: ReturnType<typeof foodData>) => shoppingRows(x, periodDays("7d", x)).find((r) => r.product.id === "p-los")!;
    expect(losos(d([entry(DZIS, "di", "bow", 1)]))).toMatchObject({ need: 120, have: 120, done: true });
    expect(losos(d([entry(DZIS, "di", "bow", 1), entry("2026-11-19", "di", "bow", 1)]))).toMatchObject({ need: 240, have: 120, done: false });
    const zjedzony = { ...entry(DZIS, "di", "bow", 1, "eaten"), eatenAt: "2026-11-17T19:30:00Z" };
    expect(losos(d([zjedzony, entry("2026-11-19", "di", "bow", 1)]))).toMatchObject({ need: 120, have: 0, done: false });
    const wczesniej = { ...zjedzony, eatenAt: "2026-11-17T08:00:00Z" };
    expect(losos(d([wczesniej, entry("2026-11-19", "di", "bow", 1)]))).toMatchObject({ have: 120, done: true });
  });

  it("zakup na ten tydzień nie odhacza następnego", () => {
    const bow = [entry("2026-11-19", "di", "bow", 1), entry("2026-11-26", "di", "bow", 1)];
    const losos = (boughtQty: number, okres: "week" | "next") => {
      const d = foodData({ entries: bow, shopping: [{ productId: "p-los", atHome: false, boughtQty, boughtAt: "2026-11-17T09:00:00Z" }] });
      return shoppingRows(d, periodDays(okres, d)).find((r) => r.product.id === "p-los")!;
    };
    expect(losos(120, "week")).toMatchObject({ have: 120, reserved: 0, done: true });
    expect(losos(120, "next")).toMatchObject({ have: 0, reserved: 120, need: 120, done: false });
    expect(losos(240, "next")).toMatchObject({ have: 120, done: true });
  });

  it("zakup starszy niż 30 dni jest zużyty, a posiłek potwierdzony nazajutrz zużywa zakup z tamtego dnia", () => {
    const losos = (boughtAt: string, inne: ReturnType<typeof entry>[] = []) => {
      const d = foodData({ entries: [entry("2026-11-19", "di", "bow", 1), ...inne], shopping: [{ productId: "p-los", atHome: false, boughtQty: 120, boughtAt }] });
      return shoppingRows(d, periodDays("week", d)).find((r) => r.product.id === "p-los")!.done;
    };
    expect([losos("2026-10-05T10:00:00Z"), losos("2026-11-10T10:00:00Z")]).toEqual([false, true]);
    const wczoraj = { ...entry("2026-11-16", "di", "bow", 1, "eaten"), eatenAt: "2026-11-16T23:00:00.000Z" };
    expect([losos("2026-11-16T16:00:00Z", [wczoraj]), losos("2026-11-17T09:00:00Z", [wczoraj])]).toEqual([false, true]);
  });

  it("pominięte i minione nie wchodzą na listę", () => {
    const d = foodData({ entries: [entry(DZIS, "di", "bow", 1, "skipped"), entry("2026-11-16", "di", "bow", 1)] });
    expect(shoppingRows(d, weekDays(DZIS, "mon", 0))).toEqual([]);
  });

  it("okresy: do końca tygodnia, następny, 7 dni od piątku", () => {
    const d = { today: DZIS, weekStart: "mon" as const, week: 0 };
    expect([defaultPeriod(d), defaultPeriod({ ...d, today: "2026-11-20" }), defaultPeriod({ ...d, week: 2 })]).toEqual(["week", "7d", "next"]);
    expect(periodDays("week", d)).toHaveLength(6);
    expect(periodDays("next", d)[0]).toBe("2026-11-23");
    expect(periodDays("next", { ...d, week: 2 })[0]).toBe("2026-11-30");
    expect(periodDays("7d", d)[6]).toBe("2026-11-23");
  });
});
