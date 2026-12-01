import { describe, expect, it } from "vitest";
import type { PageField } from "@/features/pages/fields";
import type { PageRow } from "@/features/pages/table-model";
import { summarizeSubscriptions } from "./subscriptions-summary";

const pole = (o: Partial<PageField> & Pick<PageField, "id" | "type" | "name">): PageField => ({
  config: {},
  position: 0,
  isTitle: false,
  ...o,
});
const pola: PageField[] = [
  pole({ id: "n", type: "text", name: "Nazwa", isTitle: true }),
  pole({ id: "p", type: "recurring", name: "Kwota cykliczna" }),
  pole({ id: "r", type: "renewal", name: "Data odnowienia", config: { cycle_field_id: "p", active_field_id: "a" } }),
  pole({ id: "k", type: "select", name: "Kategoria", config: { options: [{ id: "work", label: "Praca", color: "" }, { id: "fun", label: "Rozrywka", color: "" }] } }),
  pole({ id: "a", type: "checkbox", name: "Aktywna" }),
];
const wiersz = (id: string, v: Record<string, unknown>): PageRow => ({ id, values: v, position: 0, deletedAt: null });

describe("summarizeSubscriptions", () => {
  const wiersze = [
    wiersz("1", { n: "Netflix", p: { amount: 43, cycle: "month" }, r: "2026-11-01", k: "fun", a: true }),
    wiersz("2", { n: "Notion", p: { amount: 120, cycle: "year" }, r: "2026-12-20", k: "work", a: true }),
    wiersz("3", { n: "Stara", p: { amount: 99, cycle: "month" }, r: "2026-11-05", k: "work", a: false }),
  ];

  it("sumuje tylko aktywne: miesięcznie, rocznie i po kategoriach malejąco", () => {
    const s = summarizeSubscriptions(pola, wiersze, "2026-11-17");
    expect(s).not.toBeNull();
    expect(s!.monthly).toBeCloseTo(53, 5);
    expect(s!.yearly).toBeCloseTo(43 * 12 + 120, 5);
    expect(s!.byCategory).toEqual([
      { name: "Rozrywka", amount: 43 },
      { name: "Praca", amount: 10 },
    ]);
  });

  it("najbliższe odnowienie: tytuł, kwota w cyklu i data", () => {
    const s = summarizeSubscriptions(pola, wiersze, "2026-11-17");
    expect(s!.next).toEqual({ title: "Netflix", amount: 43, date: "2026-12-01" });
  });

  it("brak aktywnych subskrypcji albo pola kwoty zwraca null", () => {
    expect(summarizeSubscriptions(pola, [wiersze[2]], "2026-11-17")).toBeNull();
    expect(summarizeSubscriptions([pola[0]], wiersze, "2026-11-17")).toBeNull();
  });

  it("wiersz usunięty nie wlicza się", () => {
    const s = summarizeSubscriptions(pola, [{ ...wiersze[0], deletedAt: "2026-11-10" }, wiersze[1]], "2026-11-17");
    expect(s!.monthly).toBeCloseTo(10, 5);
  });
});
