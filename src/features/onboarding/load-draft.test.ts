import { describe, expect, it } from "vitest";

import type { Database } from "@/types/database";
import { loadDraft } from "./load-draft";
import { resumeStep } from "./model";

type ProfileRow = Database["public"]["Tables"]["profiles"]["Row"];

const pusty: ProfileRow = {
  avatar_path: null,
  block_status_since: "2026-12-16",
  first_steps: {},
  first_steps_hidden: false,
  tracked_sports: {},
  sleep_bedtime: "23:00:00",
  vault_lock_min: 5,
  vault_clear_clipboard: true,
  vault_ask_on_reveal: false,
  calendar_block_min: 60,
  calendar_from_hour: 7,
  calendar_show_pages: true,
  calendar_show_renewals: true,
  today_show_renewals: true,
  calendar_show_sport: true,
  calendar_to_hour: 23,
  calendar_view: "week",
  calendar_week_numbers: true,
  confirm_ask: true,
  evening_summary: true,
  evening_summary_min: 1260,
  auto_routines: true,
  clock: null,
  created_at: null,
  currency: null,
  deletion_requested_at: null,
  display_name: null,
  goals: null,
  height_cm: null,
  learn_goal_hours: 5,
  onboarded_at: null,
  onboarding_step: 1,
  pending_pages: null,
  plan: "free",
  referral_other: null,
  referral_source: null,
  roles: null,
  sleep_goal_min: null,
  study_field: null,
  timezone: null,
  user_id: "u1",
  week_start: null,
  workouts_goal_on: true,
  km_goal_on: true,
  weekly_km_goal: null,
  weekly_workouts_goal: null,
  weight_kg: null,
};

describe("loadDraft", () => {
  it("profil z nullami → domyślne z makiety", () => {
    expect(loadDraft(pusty, null)).toEqual({
      name: "",
      avatarPath: null,
      timezone: "Europe/Warsaw",
      weekStart: "mon",
      clock: "24",
      uses: [],
      weeklyWorkouts: 3,
      weeklyKm: 25,
      otherSports: [],
      blocks: [],
      source: null,
      notify: { perm: false, before: true, renew: true, habits: false },
    });
  });

  it("zapisane wartości; klucze i źródła ze starego kreatora odpadają", () => {
    const blok = { title: "A", start: "08:00", end: "09:00", category: "Dom" as const, saved: true };
    const draft = loadDraft(
      {
        ...pusty,
        display_name: "Ala",
        roles: ["student", "run", "sport"],
        weekly_km_goal: 40,
        referral_source: "reddit",
        week_start: "sun",
        clock: "12",
      },
      { push_enabled: true, before_block_min: null, renewals_enabled: false, habits_enabled: true } as never,
      [blok],
    );
    expect(draft).toMatchObject({
      name: "Ala",
      uses: ["run"],
      weeklyKm: 40,
      source: null,
      weekStart: "sun",
      clock: "12",
      blocks: [blok],
      notify: { perm: true, before: false, renew: false, habits: true },
    });
  });

  it("inne sporty wracają z tracked_sports (nazwa z listy albo z wielką literą), bez biegania i siłowni", () => {
    const draft = loadDraft(
      {
        ...pusty,
        roles: ["oth"],
        tracked_sports: {
          run: { on: true, goal: null },
          "pole dance": { on: true, goal: 2 },
          kajaki: { on: true, goal: 1 },
          joga: { on: false, goal: 3 },
        },
      },
      null,
    );
    expect(draft.otherSports).toEqual([
      { name: "Pole dance", goal: 2 },
      { name: "Kajaki", goal: 1 },
    ]);
  });

  it("konto na „Przypomnieniach” starego kreatora (onboarding_step 4) wraca na krok 4 z zapisanymi blokami", () => {
    const blok = { title: "Zajęcia", start: "08:00", end: "09:30", category: "Studia" as const, saved: true };
    const profil = { ...pusty, onboarding_step: 4, display_name: "Ala", roles: ["studia", "subs", "habits"] };
    expect(resumeStep(profil.onboarding_step)).toBe(4);
    expect(loadDraft(profil, null, [blok])).toMatchObject({ name: "Ala", uses: ["studia"], blocks: [blok] });
  });
});
