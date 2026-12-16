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
  it("krok 1: przycina nazwę i przyjmuje avatar null", () => {
    const wynik = onboardingStepSchemas[1].parse({
      display_name: " Ala ",
      timezone: "Europe/Berlin",
      week_start: "sun",
      clock: "12",
      avatar_path: null,
    });
    expect(wynik).toMatchObject({
      display_name: "Ala",
      clock: "12",
      avatar_path: null,
    });
  });
  it("krok 1: odrzuca złą strefę i pustą nazwę", () => {
    const baza = {
      display_name: "A",
      timezone: "Europe/Warsaw",
      week_start: "mon",
      clock: "24",
      avatar_path: null,
    };
    expect(
      onboardingStepSchemas[1].safeParse({ ...baza, timezone: "Mars/Base" })
        .success,
    ).toBe(false);
    expect(
      onboardingStepSchemas[1].safeParse({ ...baza, display_name: " " })
        .success,
    ).toBe(false);
  });
  it("krok 2: odrzuca nieznany wybór i duplikaty", () => {
    const baza = { weekly_km_goal: 25, weekly_workouts_goal: 3 };
    expect(onboardingStepSchemas[2].safeParse({ ...baza, uses: ["run"] }).success).toBe(true);
    for (const uses of [["admin"], ["run", "run"]]) {
      expect(onboardingStepSchemas[2].safeParse({ ...baza, uses }).success).toBe(false);
    }
    expect(onboardingStepSchemas[2].safeParse({ ...baza, uses: [], weekly_km_goal: 301 }).success).toBe(false);
  });
  it("krok 2: inne sporty — brak listy to pusta, cel 1–14, bez powtórzeń po małych literach", () => {
    const baza = { uses: ["oth"], weekly_km_goal: 25, weekly_workouts_goal: 3 };
    expect(onboardingStepSchemas[2].parse(baza).other_sports).toEqual([]);
    expect(onboardingStepSchemas[2].parse({ ...baza, other_sports: [{ name: " Tenis ", goal: 2 }] }).other_sports).toEqual([
      { name: "Tenis", goal: 2 },
    ]);
    for (const other_sports of [
      [{ name: "Tenis", goal: 15 }],
      [{ name: "", goal: 2 }],
      [{ name: "Tenis", goal: 2 }, { name: "TENIS", goal: 2 }],
    ]) {
      expect(onboardingStepSchemas[2].safeParse({ ...baza, other_sports }).success).toBe(false);
    }
  });
  it("krok 3 (Kalendarz): tylko pusty obiekt", () => {
    expect(onboardingStepSchemas[3].safeParse({}).success).toBe(true);
    expect(onboardingStepSchemas[3].safeParse({ blocks: [] }).success).toBe(false);
  });
  it("krok 4: koniec po początku, najwyżej 12 bloków", () => {
    const blok = { title: "A", category: "Dom", start_min: 600, end_min: 660 };
    expect(onboardingStepSchemas[4].safeParse({ blocks: [blok] }).success).toBe(true);
    expect(onboardingStepSchemas[4].safeParse({ blocks: [{ ...blok, end_min: 600 }] }).success).toBe(false);
    expect(onboardingStepSchemas[4].safeParse({ blocks: Array(13).fill(blok) }).success).toBe(false);
  });
});
