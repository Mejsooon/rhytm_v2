import { describe, expect, it } from "vitest";
import {
  addCycle,
  formatMoney,
  isRecurringValue,
  nextRenewal,
  normalizeValue,
  renewalDates,
  rowActive,
  rowCycle,
  type FieldConfig,
  type FieldOption,
  type FieldType,
  type PageField,
} from "./fields";
import { FIELD_TYPE_META } from "./field-type-meta";

function field(type: FieldType, config: FieldConfig = {}): PageField {
  return { id: "f1", name: "Pole", type, config, position: 0, isTitle: false };
}

const options: FieldOption[] = [
  { id: "o1", label: "Do zrobienia", color: "#0070f3" },
  { id: "o2", label: "Zrobione", color: "#15803d" },
];

describe("type meta", () => {
  it("icons from the designs: lucide components, the sign stays for the phone", () => {
    for (const type of Object.keys(FIELD_TYPE_META) as (keyof typeof FIELD_TYPE_META)[]) {
      expect(FIELD_TYPE_META[type].Icon).toBeTruthy();
    }
    expect(FIELD_TYPE_META.text.icon).toBe("Aa");
    expect(FIELD_TYPE_META.rating.icon).toBe("★");
  });
});

describe("normalizeValue", () => {
  it("number", () => {
    expect(normalizeValue(field("number"), "12,5")).toBe(12.5);
    expect(normalizeValue(field("number"), "abc")).toBeNull();
    expect(normalizeValue(field("number"), 7)).toBe(7);
  });
  it("rating", () => {
    expect(normalizeValue(field("rating"), 0)).toBeNull();
    expect(normalizeValue(field("rating"), 6)).toBeNull();
    expect(normalizeValue(field("rating"), 3)).toBe(3);
  });
  it("checkbox does not guess", () => {
    expect(normalizeValue(field("checkbox"), true)).toBe(true);
    expect(normalizeValue(field("checkbox"), "x")).toBeNull();
  });
  it("date", () => {
    expect(normalizeValue(field("date"), "2026-02-30")).toBeNull();
    expect(normalizeValue(field("date"), "2026-11-20")).toBe("2026-11-20");
  });
  it("select outside the options", () => {
    const f = field("select", { options });
    expect(normalizeValue(f, "zzz")).toBeNull();
    expect(normalizeValue(f, "o2")).toBe("o2");
  });
  it("url and text", () => {
    expect(normalizeValue(field("url"), "  ")).toBeNull();
    expect(normalizeValue(field("text"), "")).toBeNull();
    expect(normalizeValue(field("text"), "abc")).toBe("abc");
  });
});

describe("Secret", () => {
  const value = { v: 1, g: 1, iv: "A".repeat(16), ct: "B".repeat(24) };

  it("meta: the KeyRound icon and the \"Sekret\" label", () => {
    expect(FIELD_TYPE_META.secret.label).toBe("Sekret");
    expect(FIELD_TYPE_META.secret.Icon).toBeTruthy();
  });

  it("normalizeValue: null or a SecretValue, anything else is null", () => {
    expect(normalizeValue(field("secret"), value)).toEqual(value);
    expect(normalizeValue(field("secret"), null)).toBeNull();
    expect(normalizeValue(field("secret"), "tekst")).toBeNull();
    expect(normalizeValue(field("secret"), { ...value, v: 2 })).toBeNull();
    expect(normalizeValue(field("secret"), 5)).toBeNull();
  });

  it("normalizeValue secret builds a new object from v, g, iv and ct only (no extra keys)", () => {
    const withExtras = { ...value, plain: "tajne-haslo", extra: 1 };
    const v = normalizeValue(field("secret"), withExtras);
    expect(v).toEqual(value);
    expect(Object.keys(v as object).sort()).toEqual(["ct", "g", "iv", "v"]);
    expect(v).not.toBe(withExtras);
  });
});

const NBSP = "\u00a0";

describe("recurring amount: normalizeValue", () => {
  it("type meta", () => {
    expect(FIELD_TYPE_META.recurring).toMatchObject({ icon: "↻zł", label: "Kwota cykliczna" });
    expect(FIELD_TYPE_META.renewal).toMatchObject({ icon: "↻", label: "Data odnowienia" });
  });

  it("the {amount, cycle} object: two keys only, amount to 2 places", () => {
    const f = field("recurring");
    expect(normalizeValue(f, { amount: 43, cycle: "month", extra: 1 })).toEqual({ amount: 43, cycle: "month" });
    expect(Object.keys(normalizeValue(f, { amount: 43, cycle: "month", extra: 1 }) as object)).toEqual([
      "amount",
      "cycle",
    ]);
    expect(normalizeValue(f, { amount: 10.005, cycle: "year" })).toEqual({ amount: 10.01, cycle: "year" });
    expect(normalizeValue(f, { amount: 0, cycle: "year" })).toEqual({ amount: 0, cycle: "year" });
  });

  it("amount range: negative, above 1e9, NaN and a bad cycle give null", () => {
    const f = field("recurring");
    expect(normalizeValue(f, { amount: -1, cycle: "month" })).toBeNull();
    expect(normalizeValue(f, { amount: 1e9 + 1, cycle: "month" })).toBeNull();
    expect(normalizeValue(f, { amount: 1e9, cycle: "month" })).toEqual({ amount: 1e9, cycle: "month" });
    expect(normalizeValue(f, { amount: Number.NaN, cycle: "month" })).toBeNull();
    expect(normalizeValue(f, { amount: 5, cycle: "week" })).toBeNull();
    expect(normalizeValue(f, true)).toBeNull();
    expect(normalizeValue(f, null)).toBeNull();
  });

  it("a number and text with a comma get the default cycle of the field", () => {
    expect(normalizeValue(field("recurring"), "43,5")).toEqual({ amount: 43.5, cycle: "month" });
    expect(normalizeValue(field("recurring"), 12)).toEqual({ amount: 12, cycle: "month" });
    expect(normalizeValue(field("recurring", { default_cycle: "year" }), 12)).toEqual({ amount: 12, cycle: "year" });
    expect(normalizeValue(field("recurring"), "abc")).toBeNull();
  });

  it("renewal date: like a date", () => {
    const f = field("renewal");
    expect(normalizeValue(f, "2026-11-21")).toBe("2026-11-21");
    expect(normalizeValue(f, "2026-02-30")).toBeNull();
  });

  it("isRecurringValue", () => {
    expect(isRecurringValue({ amount: 1, cycle: "year" })).toBe(true);
    expect(isRecurringValue({ amount: "1", cycle: "year" })).toBe(false);
    expect(isRecurringValue(null)).toBe(false);
  });
});

describe("formatMoney", () => {
  it("2 places, a comma, thousands with a hard space", () => {
    expect(formatMoney(5255.28)).toBe(`5${NBSP}255,28`);
    expect(formatMoney(0)).toBe("0,00");
    expect(formatMoney(43)).toBe("43,00");
    expect(formatMoney(1234567.891)).toBe(`1${NBSP}234${NBSP}567,89`);
  });

  it("NaN and infinity give 0,00", () => {
    expect(formatMoney(Number.NaN)).toBe("0,00");
    expect(formatMoney(Number.POSITIVE_INFINITY)).toBe("0,00");
    expect(formatMoney(Number.NEGATIVE_INFINITY)).toBe("0,00");
  });

  it("no \"-0,00\": the sign appears only when the rounded amount is not zero", () => {
    expect(formatMoney(-0)).toBe("0,00");
    expect(formatMoney(-0.001)).toBe("0,00");
    expect(formatMoney(-0.004)).toBe("0,00");
    expect(formatMoney(-0.005)).toBe("-0,01");
    expect(formatMoney(-1234.5)).toBe(`-1${NBSP}234,50`);
  });
});

describe("addCycle", () => {
  it("the day is cut to the month length, always from the anchor", () => {
    expect(addCycle("2026-01-31", "month", 0)).toBe("2026-01-31");
    expect(addCycle("2026-01-31", "month", 1)).toBe("2026-02-28");
    expect(addCycle("2026-01-31", "month", 2)).toBe("2026-03-31");
    expect(addCycle("2026-01-31", "month", 3)).toBe("2026-04-30");
    expect(addCycle("2028-01-31", "month", 1)).toBe("2028-02-29");
    expect(addCycle("2026-11-21", "month", 2)).toBe("2027-01-21");
  });

  it("yearly cycle: 29.02 in common years is 28.02", () => {
    expect(addCycle("2024-02-29", "year", 1)).toBe("2025-02-28");
    expect(addCycle("2024-02-29", "year", 4)).toBe("2028-02-29");
  });
});

describe("nextRenewal", () => {
  it("an anchor today or later stays", () => {
    expect(nextRenewal("2026-11-21", "month", "2026-11-15")).toBe("2026-11-21");
    expect(nextRenewal("2026-10-21", "month", "2026-10-21")).toBe("2026-10-21");
  });

  it("an anchor in the past: the nearest k ≥ 1 due today or later", () => {
    expect(nextRenewal("2026-10-21", "month", "2026-11-15")).toBe("2026-11-21");
    expect(nextRenewal("2026-10-21", "month", "2026-11-21")).toBe("2026-11-21");
    expect(nextRenewal("2026-10-21", "month", "2026-11-22")).toBe("2026-12-21");
    expect(nextRenewal("2025-03-14", "year", "2026-11-24")).toBe("2027-03-14");
    expect(nextRenewal("2025-03-14", "year", "2026-03-14")).toBe("2026-03-14");
  });

  it("31.01 counts from the anchor: 28.02, 31.03, 30.04", () => {
    expect(nextRenewal("2026-01-31", "month", "2026-02-01")).toBe("2026-02-28");
    expect(nextRenewal("2026-01-31", "month", "2026-03-01")).toBe("2026-03-31");
    expect(nextRenewal("2026-01-31", "month", "2026-04-01")).toBe("2026-04-30");
  });

  it("a distant anchor", () => {
    expect(nextRenewal("2010-05-05", "month", "2026-11-24")).toBe("2026-12-05");
    expect(nextRenewal("2010-05-05", "year", "2026-11-24")).toBe("2027-05-05");
  });
});

describe("renewalDates", () => {
  it("occurrences in the range", () => {
    expect(renewalDates("2026-10-21", "month", "2026-11-16", "2026-12-31")).toEqual([
      "2026-11-21",
      "2026-12-21",
    ]);
  });

  it("nothing before the anchor, and an anchor in the range counts", () => {
    expect(renewalDates("2026-11-21", "month", "2026-11-01", "2026-11-20")).toEqual([]);
    expect(renewalDates("2026-11-21", "month", "2026-11-01", "2026-12-31")).toEqual([
      "2026-11-21",
      "2026-12-21",
    ]);
  });

  it("yearly, and both ends of the range included", () => {
    expect(renewalDates("2024-02-29", "year", "2025-02-28", "2025-02-28")).toEqual(["2025-02-28"]);
    expect(renewalDates("2025-03-14", "year", "2026-01-01", "2026-03-13")).toEqual([]);
    expect(renewalDates("2026-01-31", "month", "2026-02-01", "2026-04-30")).toEqual([
      "2026-02-28",
      "2026-03-31",
      "2026-04-30",
    ]);
  });
});

describe("rowCycle and rowActive", () => {
  const amountField: PageField = { id: "kw", name: "Kwota", type: "recurring", config: { default_cycle: "year" }, position: 1, isTitle: false };
  const activeField: PageField = { id: "ak", name: "Aktywna", type: "checkbox", config: {}, position: 2, isTitle: false };
  const numberField: PageField = { id: "li", name: "Liczba", type: "number", config: {}, position: 3, isTitle: false };
  const all = [amountField, activeField, numberField];

  it("rowCycle: from the amount value", () => {
    const o = field("renewal", { cycle_field_id: "kw", cycle: "month" });
    expect(rowCycle(o, all, { kw: { amount: 5, cycle: "year" } })).toBe("year");
    expect(rowCycle(o, all, { kw: { amount: 5, cycle: "month" } })).toBe("month");
  });

  it("rowCycle: an empty amount gives default_cycle of the amount field", () => {
    const o = field("renewal", { cycle_field_id: "kw", cycle: "month" });
    expect(rowCycle(o, all, {})).toBe("year");
  });

  it("rowCycle: without cycle_field_id it takes config.cycle, and without that the month", () => {
    expect(rowCycle(field("renewal", { cycle: "year" }), all, {})).toBe("year");
    expect(rowCycle(field("renewal"), all, {})).toBe("month");
  });

  it("rowCycle: a cycle_field_id pointing to another field type or to no field counts as no reference", () => {
    expect(rowCycle(field("renewal", { cycle_field_id: "li", cycle: "year" }), all, { li: 3 })).toBe("year");
    expect(rowCycle(field("renewal", { cycle_field_id: "nie-ma", cycle: "year" }), all, {})).toBe("year");
  });

  it("rowActive: no active_field_id means active", () => {
    expect(rowActive(field("renewal"), all, {})).toBe(true);
  });

  it("rowActive: true is active, false or no value is inactive", () => {
    const o = field("renewal", { active_field_id: "ak" });
    expect(rowActive(o, all, { ak: true })).toBe(true);
    expect(rowActive(o, all, { ak: false })).toBe(false);
    expect(rowActive(o, all, {})).toBe(false);
  });

  it("rowActive: a reference to a non-checkbox or missing field means active", () => {
    expect(rowActive(field("renewal", { active_field_id: "li" }), all, { li: 0 })).toBe(true);
    expect(rowActive(field("renewal", { active_field_id: "nie-ma" }), all, {})).toBe(true);
  });
});

it("nextRenewal ends also at the end of the year 9999", () => {
  expect(nextRenewal("9990-01-20", "month", "9999-12-21")).toBe("10000-01-20");
  expect(nextRenewal("2024-02-29", "year", "2026-03-01")).toBe("2027-02-28");
  expect(nextRenewal("2026-01-10", "month", "2026-03-11")).toBe("2026-04-10");
});
