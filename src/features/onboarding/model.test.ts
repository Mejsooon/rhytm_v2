import { describe, expect, it } from "vitest";

import {
  blockValid,
  canContinue,
  categoriesForUses,
  pagesForUses,
  stepPayload,
  resumeStep,
  suggestions,
  toMinutes,
  type DraftBlock,
  type OnboardingDraft,
} from "./model";

export const draft: OnboardingDraft = {
  name: "Mejson",
  avatarPath: null,
  timezone: "Europe/Warsaw",
  weekStart: "mon",
  clock: "24",
  uses: ["studia", "run"],
  weeklyWorkouts: 3,
  weeklyKm: 25,
  otherSports: [],
  blocks: [],
  source: null,
  notify: { perm: false, before: true, renew: true, habits: false },
};

const blok: DraftBlock = { title: "Zajęcia", start: "08:00", end: "09:30", category: "Studia" };

describe("wybory", () => {
  it("kategorie z wyborów; nic z planu i ruchu → Dom", () => {
    expect(categoriesForUses(["studia", "firma", "oth"]).map((k) => k.name)).toEqual(["Studia", "Projekty", "Sport"]);
    expect(categoriesForUses(["books"]).map((k) => k.name)).toEqual(["Dom"]);
  });

  it("strony: subskrypcje zawsze, projekty (także od klientów), strony WWW; Nauka jest zawsze, więc bez strony", () => {
    expect(pagesForUses([])).toEqual(["Subscriptions"]);
    expect(pagesForUses(["firma", "books"])).toEqual(["Subscriptions", "Projects"]);
    expect(pagesForUses(["web", "books"])).toEqual(["Subscriptions", "Websites"]);
  });

  it("podpowiedzi tylko z wyborów i bez już dodanych", () => {
    expect(suggestions(["studia", "run"], [blok]).map((b) => b.title)).toEqual(["Nauka do kolokwium", "Bieg 8 km"]);
  });

  it("podpowiedź innego sportu: pierwszy wybrany albo „Trening”", () => {
    expect(suggestions(["oth"], [], [{ name: "Pole dance", goal: 2 }, { name: "Joga", goal: 1 }]).map((b) => b.title)).toEqual(["Pole dance"]);
    expect(suggestions(["oth"], [], []).map((b) => b.title)).toEqual(["Trening"]);
  });
});

describe("godziny i „Dalej”", () => {
  it("czyta HH:MM i odrzuca złe zapisy", () => {
    expect(toMinutes("8:05")).toBe(485);
    for (const zle of ["24:00", "8", "08:60", ""]) expect(toMinutes(zle)).toBeNull();
    expect(blockValid({ ...blok, end: "08:00" })).toBe(false);
  });

  it("blokuje: puste imię, zły wybrany cel, zła godzina; niewybrany cel nie przeszkadza", () => {
    expect(canContinue(1, { ...draft, name: " " })).toBe(false);
    expect(canContinue(2, { ...draft, weeklyKm: Number.NaN })).toBe(false);
    expect(canContinue(2, { ...draft, uses: [], weeklyKm: Number.NaN })).toBe(true);
    expect(canContinue(3, draft)).toBe(true);
    expect(canContinue(4, { ...draft, blocks: [{ ...blok, end: "07" }] })).toBe(false);
    expect(canContinue(5, draft)).toBe(true);
  });

  it("krok 2: cel innego sportu to liczba całkowita 1–14", () => {
    const inne = { ...draft, uses: ["oth" as const] };
    expect(canContinue(2, { ...inne, otherSports: [{ name: "Tenis", goal: 0 }] })).toBe(false);
    expect(canContinue(2, { ...inne, otherSports: [{ name: "Tenis", goal: 2.5 }] })).toBe(false);
    expect(canContinue(2, { ...inne, otherSports: [{ name: "Tenis", goal: 2 }] })).toBe(true);
    // Bez „Inne sporty” lista nie przeszkadza
    expect(canContinue(2, { ...draft, otherSports: [{ name: "Tenis", goal: 0 }] })).toBe(true);
  });

  it("krok 2: payload z innymi sportami tylko przy „Inne sporty”", () => {
    const inne = { ...draft, otherSports: [{ name: "Tenis", goal: 2 }] };
    expect(stepPayload(2, { ...inne, uses: ["oth"] })).toEqual({
      uses: ["oth"],
      weekly_km_goal: 25,
      weekly_workouts_goal: 3,
      other_sports: [{ name: "Tenis", goal: 2 }],
    });
    expect(stepPayload(2, inne)).toMatchObject({ other_sports: [] });
    expect(stepPayload(3, draft)).toEqual({});
  });

  it("krok 4 wysyła tylko niezapisane bloki, w minutach; krok 5 przypomnienia", () => {
    expect(stepPayload(5, draft)).toEqual({
      referral_source: null,
      push_enabled: false,
      before: true,
      renew: true,
      habits: false,
    });
    expect(stepPayload(4, { ...draft, blocks: [{ ...blok, saved: true }, blok] })).toEqual({
      blocks: [{ title: "Zajęcia", category: "Studia", start_min: 480, end_min: 570 }],
    });
  });
});

describe("wznawianie", () => {
  it("zapisany krok starego kreatora (1–4) zostaje, dłuższy kreator i śmieci → 1–5", () => {
    expect([1, 2, 3, 4].map(resumeStep)).toEqual([1, 2, 3, 4]);
    expect([5, 7].map(resumeStep)).toEqual([5, 5]);
    expect(resumeStep(0)).toBe(1);
  });
});
