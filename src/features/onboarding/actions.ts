"use server";

import { redirect } from "next/navigation";
import { z } from "zod";

import { todayIso } from "@/components/controls/calendar-math";
import { addDays } from "@/features/calendar/view-range";
import { createHabit } from "@/features/habits/actions";
import { limitResult } from "@/features/plan/limits";
import { onboardingStepSchemas } from "@/features/profile/schemas";
import { ACTIVITY_COLORS, activityKinds } from "@/features/sport/activities";
import { createClient } from "@/lib/supabase/server";
import { safeTimezone } from "@/lib/time/timezones";
import type { Json } from "@/types/database";
import { CATEGORY_COLORS, categoriesForGoals, hhmm, modulesForGoals, type CategoryName, type GoalKey, type Sport, type Step } from "./model";

const BLAD_ZAPISU = "Nie udało się zapisać. Spróbuj ponownie.";

// Numer kroku przychodzi z klienta, więc sprawdzamy go przed jakimkolwiek zapisem
const krokSchema = z.union([z.literal(1), z.literal(2), z.literal(3)]);

export type StepResult = { ok: true } | { ok: false; message: string };

type Supabase = Awaited<ReturnType<typeof createClient>>;

// Ikony gotowych nawyków (reszta dostaje domyślną)
const IKONY = { Czytanie: "book", Woda: "water", "Bez telefonu": "phone", Rozciąganie: "act", Spacer: "leaf", Plan: "pen", Zapisać: "pen" } as const;

// Dopisuje brakujące kategorie (po nazwie) i zwraca id po nazwie; null = błąd.
// Bloki z kroku 2 potrzebują kategorii przed zakończeniem kreatora.
async function zalozKategorie(supabase: Supabase, userId: string, goals: GoalKey[], uzyte: CategoryName[] = []) {
  const { data: sa, error } = await supabase.from("categories").select("id, name, position").eq("user_id", userId);
  if (error) return null;
  const brakuje = [...new Set([...categoriesForGoals(goals), ...uzyte])].filter((n) => !sa.some((s) => s.name === n));
  const od = Math.max(-1, ...sa.map((s) => s.position)) + 1;
  if (brakuje.length === 0) return new Map(sa.map((k) => [k.name, k.id]));
  const nowe = await supabase
    .from("categories")
    .insert(brakuje.map((name, i) => ({ name, color: CATEGORY_COLORS[name], is_system: false, user_id: userId, position: od + i })))
    .select("id, name");
  if (nowe.error) return null;
  return new Map([...sa, ...nowe.data].map((k) => [k.name, k.id]));
}

// Sporty z kroku 1: co śledzi „Twój sport” (profiles.tracked_sports) i brakujące rodzaje aktywności. null = błąd.
// Bez celu „trenować” albo bez wybranego sportu zostają domyślne bieganie i siłownia.
async function zapiszSporty(supabase: Supabase, userId: string, sports: Sport[]) {
  if (sports.length === 0) return { tracked_sports: {} as Json, km_goal_on: true, workouts_goal_on: true };
  const inne = sports.filter((s) => s !== "Bieganie" && s !== "Siłownia");
  if (inne.length > 0) {
    const { data: sa, error } = await supabase.from("activity_kinds").select("name").eq("user_id", userId);
    if (error) return null;
    const znane = activityKinds([]);
    const nowe = inne
      .filter((s) => !sa.some((k) => k.name.toLowerCase() === s.toLowerCase()))
      .map((s, i) => {
        const znany = znane.find((k) => k.name === s);
        return { user_id: userId, name: s, color: znany?.color ?? ACTIVITY_COLORS[i % ACTIVITY_COLORS.length], has_distance: znany?.hasDistance ?? false };
      });
    if (nowe.length > 0) {
      const { error: blad } = await supabase.from("activity_kinds").insert(nowe);
      // 23505: ten sam rodzaj dodany równolegle (np. drugie kliknięcie), więc cel osiągnięty
      if (blad && blad.code !== "23505") return null;
    }
  }
  const bieg = sports.includes("Bieganie");
  const silownia = sports.includes("Siłownia");
  return {
    tracked_sports: {
      run: { on: bieg, goal: null },
      gym: { on: silownia, goal: null },
      ...Object.fromEntries(inne.map((s) => [s.toLowerCase(), { on: true, goal: null }])),
    } as Json,
    // Baza wymaga co najmniej jednego celu treningowego
    ...(bieg || silownia ? { km_goal_on: bieg, workouts_goal_on: silownia } : {}),
  };
}

// Zapisuje jeden krok kreatora i podnosi postęp onboarding_step (nigdy go nie cofa).
// Krok 3 kończy onboarding i przenosi na Dziś.
export async function saveOnboardingStep(krok: Step, payload: unknown): Promise<StepResult> {
  const krokParsed = krokSchema.safeParse(krok);
  if (!krokParsed.success) return { ok: false, message: BLAD_ZAPISU };
  const step = krokParsed.data;

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");

  const parsed = onboardingStepSchemas[step].safeParse(payload);
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? "Sprawdź dane i spróbuj ponownie." };
  const blad = { ok: false as const, message: BLAD_ZAPISU };

  // Karta otwarta przed zakończeniem onboardingu nie może nic nadpisać, a tym bardziej zastąpić bloków
  const { data: profil, error: bladProfilu } = await supabase
    .from("profiles")
    .select("onboarded_at, goals, timezone, pending_pages, first_steps")
    .eq("user_id", user.id)
    .maybeSingle();
  if (bladProfilu || !profil) return blad;
  if (profil.onboarded_at) redirect("/dzis");
  const cele = (profil.goals ?? []) as GoalKey[];

  if (step === 1) {
    const d = parsed.data as z.infer<(typeof onboardingStepSchemas)[1]>;
    const sporty = await zapiszSporty(supabase, user.id, d.goals.includes("train") ? d.sports : []);
    if (!sporty) return blad;
    const { error } = await supabase
      .from("profiles")
      .update({
        display_name: d.display_name,
        goals: d.goals,
        modules: modulesForGoals(d.goals),
        timezone: d.timezone,
        week_start: d.week_start,
        clock: d.clock,
        ...sporty,
      })
      .eq("user_id", user.id);
    if (error) return limitResult(error) ? { ok: false, message: "W planie Free wybierasz 3 moduły. Odznacz jeden z celów." } : blad;
  } else if (step === 2) {
    const d = parsed.data as z.infer<(typeof onboardingStepSchemas)[2]>;
    const strefa = safeTimezone(profil.timezone);
    const dzis = todayIso(strefa);
    // Wczoraj też: „Dalej” kliknięte tuż po północy zapisuje dzień, który był na ekranie
    const wczoraj = addDays(dzis, -1);
    if (d.date < wczoraj || d.date > addDays(dzis, 1)) return blad;
    // Także kategorie bloków, których cel odznaczono po ułożeniu dnia
    const kategorie = await zalozKategorie(supabase, user.id, cele, d.blocks.map((b) => b.category));
    if (!kategorie) return blad;
    // Ponowny zapis kroku zastępuje jego bloki: najpierw nowe, potem usunięcie starych, żeby błąd w połowie niczego nie zgubił.
    // Przed końcem onboardingu konto nie ma innych bloków; starsze niż wczoraj (powrót po kilku dniach) zostają.
    const { data: stare, error: bladOdczytu } = await supabase
      .from("blocks")
      .select("id")
      .eq("user_id", user.id)
      .gte("start_local", `${wczoraj}T00:00:00`);
    if (bladOdczytu) return blad;
    if (d.blocks.length > 0) {
      const { error } = await supabase.from("blocks").insert(
        d.blocks.map((b) => ({
          user_id: user.id,
          title: b.title,
          category_id: kategorie.get(b.category) ?? null,
          start_local: `${d.date}T${hhmm(b.start)}:00`,
          duration_min: b.end - b.start,
          timezone: strefa,
          recurrence: null,
          note: "",
          remind: true,
        })),
      );
      if (error) return blad;
    }
    if (stare.length > 0) {
      const { error } = await supabase.from("blocks").delete().eq("user_id", user.id).in("id", stare.map((b) => b.id));
      if (error) return blad;
    }
  } else {
    const { habit } = parsed.data as z.infer<(typeof onboardingStepSchemas)[3]>;
    if (habit) {
      // Ponowienie po błędzie dalej w tym kroku nie zakłada drugiego takiego nawyku
      const { data: juz, error } = await supabase.from("habits").select("id").eq("user_id", user.id).eq("name", habit.name).limit(1);
      if (error) return blad;
      if (juz.length === 0) {
        const wynik = await createHabit(
          {
            name: habit.name,
            schedule:
              habit.frequency === "daily"
                ? { type: "daily", weekdays: [], timesPerWeek: null }
                : habit.frequency === "workdays"
                  ? { type: "weekdays", weekdays: [1, 2, 3, 4, 5], timesPerWeek: null }
                  : { type: "times_per_week", weekdays: [], timesPerWeek: 3 },
            remindAt: hhmm(habit.time),
            showOnToday: true,
            icon: Object.entries(IKONY).find(([p]) => habit.name.startsWith(p))?.[1],
          },
          { fitToday: true },
        );
        if (!wynik.ok) return { ok: false, message: wynik.message };
      }
      // Nawyk ma porę, więc jego przypomnienia są włączone (pod dzwonkiem; push dopiero po zgodzie przeglądarki)
      const { error: bladPrzypomnien } = await supabase
        .from("notification_settings")
        .upsert({ user_id: user.id, habits_enabled: true }, { onConflict: "user_id" });
      if (bladPrzypomnien) return blad;
    }
    const { count, error } = await supabase.from("blocks").select("id", { count: "exact", head: true }).eq("user_id", user.id);
    if (error) return blad;
    if (!(await zalozKategorie(supabase, user.id, cele))) return blad;
    // „Pierwsze kroki” na Dziś pomijają to, co już jest, i trening, gdy nikt go nie wybrał
    const pomin = [...((count ?? 0) > 0 ? ["blok"] : []), ...(habit ? ["nawyk"] : []), ...(cele.includes("train") ? [] : ["trening"])];
    // Subskrypcje są zawsze (dane modułu Pieniądze); widać je dopiero z modułem na koncie
    const strony = profil.pending_pages ?? [];
    const { error: bladZapisu } = await supabase
      .from("profiles")
      .update({
        first_steps: { ...(profil.first_steps as Record<string, Json>), pomin },
        pending_pages: strony.includes("Subscriptions") ? strony : [...strony, "Subscriptions"],
      })
      .eq("user_id", user.id);
    if (bladZapisu) return blad;
    const { error: bladKonca } = await supabase.rpc("complete_onboarding", { p_categories: [] });
    if (bladKonca) return blad;
    redirect("/dzis");
  }

  // Postęp: onboarding_step = step + 1, tylko gdy obecny jest mniejszy (bez cofania)
  const { error: bladPostepu } = await supabase
    .from("profiles")
    .update({ onboarding_step: step + 1 })
    .eq("user_id", user.id)
    .lt("onboarding_step", step + 1);
  return bladPostepu ? blad : { ok: true };
}
