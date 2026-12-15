import { describe, expect, it } from "vitest";
import {
  FIELD_TYPE_META,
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

function pole(type: FieldType, config: FieldConfig = {}): PageField {
  return { id: "f1", name: "Pole", type, config, position: 0, isTitle: false };
}

const opcje: FieldOption[] = [
  { id: "o1", label: "Do zrobienia", color: "#0070f3" },
  { id: "o2", label: "Zrobione", color: "#15803d" },
];

describe("meta typów", () => {
  it("ikony z makiet: komponenty lucide, znak zostaje dla telefonu", () => {
    for (const typ of Object.keys(FIELD_TYPE_META) as (keyof typeof FIELD_TYPE_META)[]) {
      expect(FIELD_TYPE_META[typ].Icon).toBeTruthy();
    }
    expect(FIELD_TYPE_META.text.icon).toBe("Aa");
    expect(FIELD_TYPE_META.rating.icon).toBe("★");
  });
});

describe("normalizeValue", () => {
  it("liczba", () => {
    expect(normalizeValue(pole("number"), "12,5")).toBe(12.5);
    expect(normalizeValue(pole("number"), "abc")).toBeNull();
    expect(normalizeValue(pole("number"), 7)).toBe(7);
  });
  it("ocena", () => {
    expect(normalizeValue(pole("rating"), 0)).toBeNull();
    expect(normalizeValue(pole("rating"), 6)).toBeNull();
    expect(normalizeValue(pole("rating"), 3)).toBe(3);
  });
  it("checkbox nie zgaduje", () => {
    expect(normalizeValue(pole("checkbox"), true)).toBe(true);
    expect(normalizeValue(pole("checkbox"), "x")).toBeNull();
  });
  it("data", () => {
    expect(normalizeValue(pole("date"), "2026-02-30")).toBeNull();
    expect(normalizeValue(pole("date"), "2026-11-20")).toBe("2026-11-20");
  });
  it("select spoza opcji", () => {
    const f = pole("select", { options: opcje });
    expect(normalizeValue(f, "zzz")).toBeNull();
    expect(normalizeValue(f, "o2")).toBe("o2");
  });
  it("url i tekst", () => {
    expect(normalizeValue(pole("url"), "  ")).toBeNull();
    expect(normalizeValue(pole("text"), "")).toBeNull();
    expect(normalizeValue(pole("text"), "abc")).toBe("abc");
  });
});

describe("Sekret", () => {
  const wartosc = { v: 1, g: 1, iv: "A".repeat(16), ct: "B".repeat(24) };

  it("meta: ikona KeyRound i etykieta Sekret", () => {
    expect(FIELD_TYPE_META.secret.label).toBe("Sekret");
    expect(FIELD_TYPE_META.secret.Icon).toBeTruthy();
  });

  it("normalizeValue: null albo SecretValue, inaczej null", () => {
    expect(normalizeValue(pole("secret"), wartosc)).toEqual(wartosc);
    expect(normalizeValue(pole("secret"), null)).toBeNull();
    expect(normalizeValue(pole("secret"), "tekst")).toBeNull();
    expect(normalizeValue(pole("secret"), { ...wartosc, v: 2 })).toBeNull();
    expect(normalizeValue(pole("secret"), 5)).toBeNull();
  });

  it("normalizeValue secret składa nowy obiekt tylko z v, g, iv, ct (bez dodatkowych kluczy)", () => {
    const zDodatkami = { ...wartosc, jawne: "tajne-haslo", extra: 1 };
    const v = normalizeValue(pole("secret"), zDodatkami);
    expect(v).toEqual(wartosc);
    expect(Object.keys(v as object).sort()).toEqual(["ct", "g", "iv", "v"]);
    expect(v).not.toBe(zDodatkami);
  });
});

const NBSP = "\u00a0";

describe("Kwota cykliczna: normalizeValue", () => {
  it("meta typów", () => {
    expect(FIELD_TYPE_META.recurring).toMatchObject({ icon: "↻zł", label: "Kwota cykliczna" });
    expect(FIELD_TYPE_META.renewal).toMatchObject({ icon: "↻", label: "Data odnowienia" });
  });

  it("obiekt {amount, cycle}: tylko dwa klucze, kwota do 2 miejsc", () => {
    const f = pole("recurring");
    expect(normalizeValue(f, { amount: 43, cycle: "month", extra: 1 })).toEqual({ amount: 43, cycle: "month" });
    expect(Object.keys(normalizeValue(f, { amount: 43, cycle: "month", extra: 1 }) as object)).toEqual([
      "amount",
      "cycle",
    ]);
    expect(normalizeValue(f, { amount: 10.005, cycle: "year" })).toEqual({ amount: 10.01, cycle: "year" });
    expect(normalizeValue(f, { amount: 0, cycle: "year" })).toEqual({ amount: 0, cycle: "year" });
  });

  it("zakres kwoty: ujemna, powyżej 1e9, NaN i zły cykl dają null", () => {
    const f = pole("recurring");
    expect(normalizeValue(f, { amount: -1, cycle: "month" })).toBeNull();
    expect(normalizeValue(f, { amount: 1e9 + 1, cycle: "month" })).toBeNull();
    expect(normalizeValue(f, { amount: 1e9, cycle: "month" })).toEqual({ amount: 1e9, cycle: "month" });
    expect(normalizeValue(f, { amount: Number.NaN, cycle: "month" })).toBeNull();
    expect(normalizeValue(f, { amount: 5, cycle: "week" })).toBeNull();
    expect(normalizeValue(f, true)).toBeNull();
    expect(normalizeValue(f, null)).toBeNull();
  });

  it("liczba i tekst z przecinkiem dostają cykl domyślny pola", () => {
    expect(normalizeValue(pole("recurring"), "43,5")).toEqual({ amount: 43.5, cycle: "month" });
    expect(normalizeValue(pole("recurring"), 12)).toEqual({ amount: 12, cycle: "month" });
    expect(normalizeValue(pole("recurring", { default_cycle: "year" }), 12)).toEqual({ amount: 12, cycle: "year" });
    expect(normalizeValue(pole("recurring"), "abc")).toBeNull();
  });

  it("Data odnowienia: jak data", () => {
    const f = pole("renewal");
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
  it("2 miejsca, przecinek, tysiące twardą spacją", () => {
    expect(formatMoney(5255.28)).toBe(`5${NBSP}255,28`);
    expect(formatMoney(0)).toBe("0,00");
    expect(formatMoney(43)).toBe("43,00");
    expect(formatMoney(1234567.891)).toBe(`1${NBSP}234${NBSP}567,89`);
  });

  it("NaN i nieskończoność dają 0,00", () => {
    expect(formatMoney(Number.NaN)).toBe("0,00");
    expect(formatMoney(Number.POSITIVE_INFINITY)).toBe("0,00");
    expect(formatMoney(Number.NEGATIVE_INFINITY)).toBe("0,00");
  });

  it("bez „-0,00”: znak tylko, gdy zaokrąglona kwota nie jest zerem", () => {
    expect(formatMoney(-0)).toBe("0,00");
    expect(formatMoney(-0.001)).toBe("0,00");
    expect(formatMoney(-0.004)).toBe("0,00");
    expect(formatMoney(-0.005)).toBe("-0,01");
    expect(formatMoney(-1234.5)).toBe(`-1${NBSP}234,50`);
  });
});

describe("addCycle", () => {
  it("dzień obcięty do długości miesiąca, zawsze od kotwicy", () => {
    expect(addCycle("2026-01-31", "month", 0)).toBe("2026-01-31");
    expect(addCycle("2026-01-31", "month", 1)).toBe("2026-02-28");
    expect(addCycle("2026-01-31", "month", 2)).toBe("2026-03-31");
    expect(addCycle("2026-01-31", "month", 3)).toBe("2026-04-30");
    expect(addCycle("2028-01-31", "month", 1)).toBe("2028-02-29");
    expect(addCycle("2026-11-21", "month", 2)).toBe("2027-01-21");
  });

  it("cykl roczny: 29.02 w latach nieprzestępnych to 28.02", () => {
    expect(addCycle("2024-02-29", "year", 1)).toBe("2025-02-28");
    expect(addCycle("2024-02-29", "year", 4)).toBe("2028-02-29");
  });
});

describe("nextRenewal", () => {
  it("kotwica dziś lub później zostaje", () => {
    expect(nextRenewal("2026-11-21", "month", "2026-11-15")).toBe("2026-11-21");
    expect(nextRenewal("2026-10-21", "month", "2026-10-21")).toBe("2026-10-21");
  });

  it("kotwica w przeszłości: najbliższe k ≥ 1 z terminem ≥ dziś", () => {
    expect(nextRenewal("2026-10-21", "month", "2026-11-15")).toBe("2026-11-21");
    expect(nextRenewal("2026-10-21", "month", "2026-11-21")).toBe("2026-11-21");
    expect(nextRenewal("2026-10-21", "month", "2026-11-22")).toBe("2026-12-21");
    expect(nextRenewal("2025-03-14", "year", "2026-11-24")).toBe("2027-03-14");
    expect(nextRenewal("2025-03-14", "year", "2026-03-14")).toBe("2026-03-14");
  });

  it("31.01 liczy się od kotwicy: 28.02, 31.03, 30.04", () => {
    expect(nextRenewal("2026-01-31", "month", "2026-02-01")).toBe("2026-02-28");
    expect(nextRenewal("2026-01-31", "month", "2026-03-01")).toBe("2026-03-31");
    expect(nextRenewal("2026-01-31", "month", "2026-04-01")).toBe("2026-04-30");
  });

  it("odległa kotwica", () => {
    expect(nextRenewal("2010-05-05", "month", "2026-11-24")).toBe("2026-12-05");
    expect(nextRenewal("2010-05-05", "year", "2026-11-24")).toBe("2027-05-05");
  });
});

describe("renewalDates", () => {
  it("wystąpienia w zakresie", () => {
    expect(renewalDates("2026-10-21", "month", "2026-11-16", "2026-12-31")).toEqual([
      "2026-11-21",
      "2026-12-21",
    ]);
  });

  it("przed kotwicą nic, a kotwica w zakresie się liczy", () => {
    expect(renewalDates("2026-11-21", "month", "2026-11-01", "2026-11-20")).toEqual([]);
    expect(renewalDates("2026-11-21", "month", "2026-11-01", "2026-12-31")).toEqual([
      "2026-11-21",
      "2026-12-21",
    ]);
  });

  it("roczny i granice zakresu włącznie", () => {
    expect(renewalDates("2024-02-29", "year", "2025-02-28", "2025-02-28")).toEqual(["2025-02-28"]);
    expect(renewalDates("2025-03-14", "year", "2026-01-01", "2026-03-13")).toEqual([]);
    expect(renewalDates("2026-01-31", "month", "2026-02-01", "2026-04-30")).toEqual([
      "2026-02-28",
      "2026-03-31",
      "2026-04-30",
    ]);
  });
});

describe("rowCycle i rowActive", () => {
  const kwota: PageField = { id: "kw", name: "Kwota", type: "recurring", config: { default_cycle: "year" }, position: 1, isTitle: false };
  const aktywna: PageField = { id: "ak", name: "Aktywna", type: "checkbox", config: {}, position: 2, isTitle: false };
  const liczba: PageField = { id: "li", name: "Liczba", type: "number", config: {}, position: 3, isTitle: false };
  const wszystkie = [kwota, aktywna, liczba];

  it("rowCycle: z wartości kwoty", () => {
    const o = pole("renewal", { cycle_field_id: "kw", cycle: "month" });
    expect(rowCycle(o, wszystkie, { kw: { amount: 5, cycle: "year" } })).toBe("year");
    expect(rowCycle(o, wszystkie, { kw: { amount: 5, cycle: "month" } })).toBe("month");
  });

  it("rowCycle: pusta kwota daje default_cycle pola kwoty", () => {
    const o = pole("renewal", { cycle_field_id: "kw", cycle: "month" });
    expect(rowCycle(o, wszystkie, {})).toBe("year");
  });

  it("rowCycle: bez cycle_field_id bierze config.cycle, a bez niego miesiąc", () => {
    expect(rowCycle(pole("renewal", { cycle: "year" }), wszystkie, {})).toBe("year");
    expect(rowCycle(pole("renewal"), wszystkie, {})).toBe("month");
  });

  it("rowCycle: cycle_field_id wskazujące pole innego typu albo brak pola to brak odwołania (D18)", () => {
    expect(rowCycle(pole("renewal", { cycle_field_id: "li", cycle: "year" }), wszystkie, { li: 3 })).toBe("year");
    expect(rowCycle(pole("renewal", { cycle_field_id: "nie-ma", cycle: "year" }), wszystkie, {})).toBe("year");
  });

  it("rowActive: brak active_field_id to aktywny", () => {
    expect(rowActive(pole("renewal"), wszystkie, {})).toBe(true);
  });

  it("rowActive: true aktywny, false albo brak wartości nieaktywny", () => {
    const o = pole("renewal", { active_field_id: "ak" });
    expect(rowActive(o, wszystkie, { ak: true })).toBe(true);
    expect(rowActive(o, wszystkie, { ak: false })).toBe(false);
    expect(rowActive(o, wszystkie, {})).toBe(false);
  });

  it("rowActive: odwołanie do pola nie-checkbox albo nieistniejącego to aktywny", () => {
    expect(rowActive(pole("renewal", { active_field_id: "li" }), wszystkie, { li: 0 })).toBe(true);
    expect(rowActive(pole("renewal", { active_field_id: "nie-ma" }), wszystkie, {})).toBe(true);
  });
});

