import { describe, expect, it } from "vitest";

import {
  applyOps, canEdit, copyGaps, dayTarget, dayTotals, entryGrams, entryValue, foodIndex, goalKcal, NOWY_DZIEN, recipeMacro, restCarbs, suggestions, weekDays, ZAMKNIETY_DZIEN, ZLA_ILOSC,
  autoMacro, type EntryOp, type FoodData,
} from "./model";
import { entry, foodData, recipes } from "./test-data";

const DZIS = "2026-11-17";
const zmien = (d: FoodData, ops: EntryOp[], today = d.today) => {
  let n = 0;
  return applyOps(d.entries, ops, { today, weekStart: d.weekStart, index: foodIndex(d), now: "2026-11-17T10:00:00Z", newId: () => `n${++n}` });
};
const udane = (w: ReturnType<typeof applyOps>) => {
  if (!w.ok) throw new Error(w.message);
  return w;
};

describe("makro i dzień", () => {
  it("przepis liczy się ze składników, także w mierze i na kilka porcji", () => {
    const d = foodData();
    const { products } = foodIndex(d);
    const kur = recipeMacro(recipes.find((r) => r.id === "kur")!, products);
    expect([kur.kcal, kur.p, kur.f, kur.c].map(Math.round)).toEqual([630, 48, 14, 76]);
    const ow = recipes.find((r) => r.id === "ow")!;
    expect(Math.round(recipeMacro(ow, products).kcal)).toBe(524);
    expect(Math.round(recipeMacro({ ...ow, servings: 2 }, products).kcal)).toBe(262);
  });

  it("wtorek z makiety: 631 zjedzone, 1571 z planem, zostaje 1549 z 3120", () => {
    const d = foodData();
    const dzien = dayTotals(d.entries, DZIS, DZIS, foodIndex(d));
    expect(dzien.eaten.kcal).toBe(631);
    expect(dzien.total.kcal).toBe(1571);
    expect([dzien.eatenCount, dzien.count, dzien.full]).toEqual([2, 4, false]);
    const cel = dayTarget(d, DZIS);
    expect(cel).toEqual({ kcal: 3120, base: 2400, training: 720, p: 130, f: 70, baseC: 310, c: 490 });
    expect(cel.kcal - dzien.total.kcal).toBe(1549);
  });

  it("miniony dzień: czekające poza sumą, pominięte wcale", () => {
    const d = foodData({ entries: [entry("2026-11-16", "br", "jaj", 1, "eaten"), entry("2026-11-16", "lu", "kur", 1), entry("2026-11-16", "sn", "skyr", 1, "skipped")] });
    const dzien = dayTotals(d.entries, "2026-11-16", DZIS, foodIndex(d));
    expect(dzien.total.kcal).toBe(dzien.eaten.kcal);
    expect([dzien.pending.length, dzien.pendingKcal, dzien.count]).toEqual([1, 630, 1]);
  });

  it("zjedzone zostaje po zmianie produktu, plan się przelicza razem z miarą", () => {
    const d = foodData();
    const ciezszy = d.products.map((p) => (p.id === "p-ban" ? { ...p, weight: 200, per100: { ...p.per100, kcal: 100 } } : p));
    const index = foodIndex({ ...d, products: ciezszy });
    expect(entryValue(d.entries.find((e) => e.date === DZIS && e.productId === "p-ban")!, index).kcal).toBe(107);
    expect(entryValue(entry("2026-11-18", "sn", "p-ban", 120, "plan", 1), index).kcal).toBe(200);
    expect(entryValue(entry("2026-11-18", "sn", "p-ban", 120), index).kcal).toBe(120);
    expect([entryGrams(entry(DZIS, "sn", "p-ban", 120, "eaten", 1), index), entryGrams(entry(DZIS, "sn", "p-ban", 120, "plan", 1), index)]).toEqual([120, 200]);
  });

  it("puste konto nie daje NaN", () => {
    const d = foodData({ entries: [], recipes: [], products: [], goals: [], weightKg: null, trainings: {}, shopping: [] });
    expect(dayTotals([], DZIS, DZIS, foodIndex(d)).total).toEqual({ kcal: 0, p: 0, f: 0, c: 0 });
    expect(dayTarget(d, DZIS)).toEqual({ kcal: 2400, base: 2400, training: 0, p: null, f: null, c: null, baseC: null });
    expect(suggestions(d, DZIS, "di", 2400)).toEqual([]);
    expect(recipeMacro({ items: [], servings: 0 }, new Map())).toEqual({ kcal: 0, p: 0, f: 0, c: 0, grams: 0 });
  });
});

describe("cele", () => {
  it("trzy cele przy 72 kg", () => {
    expect(autoMacro("keep", 72)).toEqual({ proteinG: 130, fatG: 70 });
    expect(autoMacro("cut", 72)).toEqual({ proteinG: 160, fatG: 60 });
    expect(autoMacro("bulk", 72)).toEqual({ proteinG: 130, fatG: 70 });
    expect(autoMacro("keep", null)).toBeNull();
    expect((["cut", "keep", "bulk"] as const).map((goal) => goalKcal({ baseKcal: 2400, goal }))).toEqual([2040, 2400, 2640]);
    expect([restCarbs(2400, 130, 70), restCarbs(2400, 400, 250)]).toEqual([310, -365]);
  });

  it("minione dni zachowują swoje cele, sprzed pierwszego zapisu obowiązuje pierwszy", () => {
    const d = foodData({
      goals: [
        { validFrom: DZIS, baseKcal: 2000, goal: "cut", own: true, proteinG: 150, fatG: 50 },
        { validFrom: "2026-11-10", baseKcal: 2400, goal: "keep", own: false, proteinG: 130, fatG: 70 },
      ],
      trainings: {},
    });
    expect([dayTarget(d, "2026-11-16").kcal, dayTarget(d, DZIS).kcal, dayTarget(d, "2026-11-25").p, dayTarget(d, "2026-11-01").kcal]).toEqual([2400, 1700, 150, 2400]);
  });
});

describe("zmiany talerza", () => {
  it("zjedz zapisuje migawkę, cofnięcie ją zdejmuje", () => {
    const d = foodData();
    const kur = d.entries.find((e) => e.date === DZIS && e.recipeId === "kur")!;
    const po = udane(zmien(d, [{ op: "status", id: kur.id, status: "eaten" }]));
    expect(po.upsert).toHaveLength(1);
    expect(po.upsert[0]).toMatchObject({ status: "eaten", eatenAt: "2026-11-17T10:00:00Z", snap: { name: "Kurczak teriyaki z ryżem", kcal: 630 } });
    const z = udane(zmien({ ...d, entries: po.entries }, [{ op: "status", id: kur.id, status: "plan" }]));
    expect(z.upsert[0]).toEqual(kur);
  });

  it("zjedzona sztuka zachowuje dawną wagę, gdy miara produktu się zmieniła", () => {
    const d = foodData();
    const banan = d.entries.find((e) => e.productId === "p-ban")!;
    d.products = d.products.map((p) => (p.id === "p-ban" ? { ...p, weight: 150 } : p));
    const { qty, snap } = udane(zmien(d, [{ op: "qty", id: banan.id, qty: 225, measureQty: 1.5 }])).upsert[0];
    expect(qty).toBe(180);
    expect(snap!.kcal).toBe(Math.round(banan.snap!.kcal * 1.5));
  });

  it("dodaje na koniec posiłku, a ilość w mierze przelicza na gramy", () => {
    const d = foodData();
    const po = udane(zmien(d, [{ op: "add", date: DZIS, meal: "sn", productId: "p-ban", qty: 0, measureQty: 2 }]));
    expect(po.upsert[0]).toMatchObject({ qty: 240, measureQty: 2, status: "plan" });
    expect(po.upsert[0].position).toBeGreaterThan(Math.max(...d.entries.filter((e) => e.date === DZIS && e.meal === "sn").map((e) => e.position)));
  });

  it("po północy nie dopisuje po cichu do wczoraj", () => {
    const d = foodData();
    const dodaj = { op: "add", date: DZIS, meal: "di", recipeId: "sal", qty: 1 } as const;
    expect(zmien(d, [dodaj], "2026-11-18")).toEqual({ ok: false, message: NOWY_DZIEN });
    // Chwila zjedzenia należy do tamtego dnia, żeby nie zużyć dzisiejszych zakupów
    expect(udane(zmien(d, [{ ...dodaj, eaten: true }], "2026-11-18")).upsert[0]).toMatchObject({ status: "eaten", eatenAt: "2026-11-17T23:00:00.000Z" });
  });

  it("granice: 7 dni wstecz i koniec czwartego tygodnia", () => {
    expect([canEdit("2026-11-10", DZIS, "mon"), canEdit("2026-11-09", DZIS, "mon"), canEdit("2026-12-20", DZIS, "mon"), canEdit("2026-12-21", DZIS, "mon")]).toEqual([true, false, true, false]);
    expect(zmien(foodData(), [{ op: "add", date: "2026-11-09", meal: "di", recipeId: "sal", qty: 1, eaten: true }])).toEqual({ ok: false, message: ZAMKNIETY_DZIEN });
    expect(weekDays(DZIS, "sun", 1)[0]).toBe("2026-11-22");
  });

  it("zmiana ilości zjedzonego skaluje migawkę", () => {
    const d = foodData();
    const ow = d.entries.find((e) => e.date === DZIS && e.recipeId === "ow")!;
    expect(udane(zmien(d, [{ op: "qty", id: ow.id, qty: 1.5 }])).upsert[0].snap!.kcal).toBe(786);
    expect(zmien(d, [{ op: "qty", id: ow.id, qty: 11 }])).toEqual({ ok: false, message: ZLA_ILOSC });
  });

  it("przenosi i duplikuje na inny dzień, zjedzonego nie rusza", () => {
    const d = foodData();
    const kur = d.entries.find((e) => e.date === DZIS && e.recipeId === "kur")!;
    const ow = d.entries.find((e) => e.date === DZIS && e.recipeId === "ow")!;
    expect(udane(zmien(d, [{ op: "move", id: kur.id, date: "2026-11-24", meal: "lu" }])).upsert[0]).toMatchObject({ id: kur.id, date: "2026-11-24" });
    const kopia = udane(zmien(d, [{ op: "duplicate", id: ow.id, date: "2026-11-22", meal: "br" }]));
    expect(kopia.upsert[0]).toMatchObject({ id: "n1", status: "plan", snap: null });
    expect(kopia.entries).toHaveLength(d.entries.length + 1);
    expect(zmien(d, [{ op: "move", id: ow.id, date: "2026-11-22", meal: "br" }]).ok).toBe(false);
  });

  it("kopiuje tylko puste posiłki od dziś, bez stanu zjedzenia", () => {
    const d = foodData({ entries: [...foodData().entries, entry("2026-11-10", "di", "bow", 1, "eaten"), entry("2026-11-15", "lu", "mak", 1, "skipped"), entry("2026-11-10", "br", "jaj", 1, "eaten")] });
    const { ops, meals } = copyGaps(d, weekDays(DZIS, "mon", 0));
    expect(meals).toBe(2);
    expect(ops.map((o) => o.op === "add" && [o.date, o.meal, o.recipeId])).toEqual([[DZIS, "di", "bow"], ["2026-11-22", "lu", "mak"]]);
    expect(udane(zmien(d, ops)).upsert.every((e) => e.status === "plan")).toBe(true);
  });

  it("podpowiada przepisy, które się mieszczą i nie ma ich dziś", () => {
    const d = foodData();
    expect(suggestions(d, DZIS, "di", 1549).map((s) => s.recipe.id)).toEqual(["bow", "sal", "mak"]);
    expect(suggestions(d, DZIS, "di", 400).map((s) => s.recipe.id)).toEqual(["sal", "shk"]);
  });
});
