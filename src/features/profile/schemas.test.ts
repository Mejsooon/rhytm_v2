import { describe, expect, it } from "vitest";
import {
  goalsPatchSchema,
  onboardingStepSchemas,
  parseDecimal,
  profileSchema,
} from "./schemas";

const poprawnyProfil = {
  display_name: " Mejson ",
  timezone: "Europe/Warsaw",
  weight_kg: "72,5",
  height_cm: "",
};

function komunikaty(wynik: {
  success: boolean;
  error?: { issues: { message: string }[] };
}) {
  return wynik.success ? [] : wynik.error!.issues.map((i) => i.message);
}

describe("parseDecimal", () => {
  it("przycina i zamienia przecinek na kropkę", () => {
    expect(parseDecimal(" 72,5 ")).toBe(72.5);
  });
  it("pusty tekst daje null", () => {
    expect(parseDecimal("")).toBeNull();
    expect(parseDecimal("   ")).toBeNull();
  });
  it("nieliczba daje NaN", () => {
    expect(Number.isNaN(parseDecimal("abc"))).toBe(true);
  });
});

describe("profileSchema", () => {
  it("przyjmuje poprawny profil i normalizuje wartości", () => {
    const wynik = profileSchema.parse(poprawnyProfil);
    expect(wynik).toEqual({
      display_name: "Mejson",
      timezone: "Europe/Warsaw",
      weight_kg: 72.5,
      height_cm: null,
    });
  });
  it("odrzuca pustą nazwę", () => {
    const wynik = profileSchema.safeParse({
      ...poprawnyProfil,
      display_name: "   ",
    });
    expect(komunikaty(wynik)).toContain("Nazwa nie może być pusta.");
  });
  it("odrzuca nazwę dłuższą niż 40 znaków", () => {
    expect(
      profileSchema.safeParse({
        ...poprawnyProfil,
        display_name: "a".repeat(41),
      }).success,
    ).toBe(false);
  });
  it("odrzuca wagę poza zakresem i nieliczbę", () => {
    expect(
      komunikaty(
        profileSchema.safeParse({ ...poprawnyProfil, weight_kg: "29" }),
      ),
    ).toContain("Podaj liczbę 30–250.");
    expect(
      komunikaty(
        profileSchema.safeParse({ ...poprawnyProfil, weight_kg: "251" }),
      ),
    ).toContain("Podaj liczbę 30–250.");
    expect(
      komunikaty(
        profileSchema.safeParse({ ...poprawnyProfil, weight_kg: "abc" }),
      ),
    ).toContain("Podaj liczbę 30–250.");
  });
  it("odrzuca wzrost poza zakresem", () => {
    expect(
      komunikaty(
        profileSchema.safeParse({ ...poprawnyProfil, height_cm: "231" }),
      ),
    ).toContain("Podaj liczbę 120–230.");
    expect(
      komunikaty(
        profileSchema.safeParse({ ...poprawnyProfil, height_cm: "119" }),
      ),
    ).toContain("Podaj liczbę 120–230.");
  });
  it("odrzuca nieznaną strefę czasową", () => {
    expect(
      profileSchema.safeParse({ ...poprawnyProfil, timezone: "Mars/Base" })
        .success,
    ).toBe(false);
  });
  it("przyjmuje inną poprawną strefę", () => {
    expect(
      profileSchema.safeParse({ ...poprawnyProfil, timezone: "Asia/Tokyo" })
        .success,
    ).toBe(true);
  });
});

describe("goalsPatchSchema", () => {
  it("przyjmuje same zmienione pola i pilnuje zakresów", () => {
    expect(goalsPatchSchema.parse({ weekly_km_goal: "40" })).toEqual({ weekly_km_goal: 40 });
    expect(goalsPatchSchema.parse({ learn_goal_hours: 40 })).toEqual({ learn_goal_hours: 40 });
    for (const zle of [
      { learn_goal_hours: 0 }, { learn_goal_hours: 41 }, { learn_goal_hours: 2.5 }, { weekly_km_goal: "0" }, { weekly_km_goal: "301" },
      { weekly_workouts_goal: "15" }, { weekly_workouts_goal: "2,5" }, { sleep_goal_min: 290 }, { sleep_goal_min: 481 }, { sleep_bedtime: "24:00" },
      { currency: "CHF" }, { plan: "pro" },
    ])
      expect(goalsPatchSchema.safeParse(zle).success, JSON.stringify(zle)).toBe(false);
  });
});

describe("onboardingStepSchemas", () => {
  const krok1 = { display_name: " Ala ", goals: ["sleep"], sports: [], timezone: "Europe/Berlin", week_start: "sun", clock: "12" };
  it("krok 1: przycina imię, wymaga celu i prawdziwej strefy", () => {
    expect(onboardingStepSchemas[1].parse(krok1)).toMatchObject({ display_name: "Ala", clock: "12" });
    for (const zly of [{ timezone: "Mars/Base" }, { display_name: " " }, { goals: [] }, { goals: ["sleep", "sleep"] }, { sports: ["Szachy"] }])
      expect(onboardingStepSchemas[1].safeParse({ ...krok1, ...zly }).success).toBe(false);
  });
  it("krok 2: bloki na osi co kwadrans, najwyżej 12", () => {
    const blok = { title: "A", category: "Dom", start: 600, end: 660 };
    const ok = (blocks: object[]) => onboardingStepSchemas[2].safeParse({ date: "2026-12-16", blocks }).success;
    expect(ok([blok])).toBe(true);
    expect(ok([])).toBe(true);
    for (const zly of [{ end: 600 }, { start: 605 }, { start: 360 }, { end: 1395 }, { category: "Studia" }]) expect(ok([{ ...blok, ...zly }])).toBe(false);
    expect(ok(Array(13).fill(blok))).toBe(false);
  });
  it("krok 3: nawyk albo pominięcie", () => {
    const habit = { name: "Woda", time: 480, frequency: "daily" };
    expect(onboardingStepSchemas[3].safeParse({ habit: null }).success).toBe(true);
    expect(onboardingStepSchemas[3].safeParse({ habit }).success).toBe(true);
    expect(onboardingStepSchemas[3].safeParse({ habit: { ...habit, frequency: "nigdy" } }).success).toBe(false);
    expect(onboardingStepSchemas[3].safeParse({}).success).toBe(false);
  });
});
