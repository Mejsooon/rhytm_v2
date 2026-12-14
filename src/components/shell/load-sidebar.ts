// Liczby paska bocznego (NWSidebar): liczniki modułów i przypięte nawyki, w jednym miejscu.
// Każdy licznik czytany osobno: zero albo błąd odczytu = brak licznika (pasek nie może przez nie paść).
import type { SupabaseClient } from "@supabase/supabase-js";

import { todayIso, type IsoDate } from "@/components/controls/calendar-math";
import { loadCalendar, minutesNow } from "@/features/calendar/load-calendar";
import { expandOccurrences } from "@/features/calendar/occurrences";
import { addDays } from "@/features/calendar/view-range";
import { loadRecipeCount } from "@/features/food/load-food";
import { dueToday } from "@/features/habits/overview-model";
import { mapHabits } from "@/features/habits/load-habits";
import { archivedSince, canCheck, currentStreak, type Checks } from "@/features/habits/model";
import { loadLearnCount } from "@/features/learn/load-learn";
import { SYMBOLE } from "@/features/money/model";
import { loadSubscriptions, subsTotals } from "@/features/money/subscriptions";
import { loadProjectCount } from "@/features/projects/load-projects";
import { sportStatus } from "@/features/sport/model";
import { weekStart } from "@/features/today/model";
import { loadTripCount } from "@/features/travel/load-travel";
import { safeTimezone } from "@/lib/time/timezones";
import type { Database } from "@/types/database";

export type SidebarData = {
  counts: { kalendarz?: number; sport?: number; nawyki?: string; pieniadze?: number; hasla?: number; nauka?: number; projekty?: number; podroze?: number; odzywianie?: number };
  // seria: wartość z currentStreak (dni albo tygodnie); scheduledToday = można dziś odhaczyć
  pinned: { id: string; name: string; streak: number; doneToday: boolean; scheduledToday: boolean }[];
  // wszystkie aktywne (niezarchiwizowane) nawyki: lista „Przypnij nawyk” (pusta = nie ma nawyków);
  // null = nie udało się ich wczytać. Dziś z danych paska: nowo przypięty nawyk nie czeka na serię z serwera.
  habits: { id: string; name: string; pinned: boolean; doneToday: boolean; scheduledToday: boolean }[] | null;
  // dziś w strefie użytkownika (data odhaczeń z paska)
  today: IsoDate;
};

export async function loadSidebar(
  supabase: SupabaseClient<Database>,
  userId: string,
  now: Date = new Date(),
): Promise<SidebarData> {
  const counts: SidebarData["counts"] = {};
  const pinned: SidebarData["pinned"] = [];
  let habits: SidebarData["habits"] = null;

  const { data: p } = await supabase
    .from("profiles")
    .select("timezone, week_start, clock, currency")
    .eq("user_id", userId)
    .maybeSingle();
  const profil = {
    timezone: safeTimezone(p?.timezone),
    weekStart: (p?.week_start === "sun" ? "sun" : "mon") as "mon" | "sun",
    clock: (p?.clock === "12" ? "12" : "24") as "12" | "24",
    currency: SYMBOLE[p?.currency ?? "PLN"] ?? "zł",
  };
  const today = todayIso(profil.timezone, now);
  const koniecTygodnia = addDays(weekStart(today, profil.weekStart), 6);

  const [kalendarz, nawykiRes, wersjeRes, odhaczeniaRes, subskrypcje, haslaRes, nauka, projekty, przepisy, wyjazdy] = await Promise.all([
    loadCalendar(supabase, userId, { from: today, to: koniecTygodnia }, profil, today, { wszystkieTreningi: true }).catch(
      () => null,
    ),
    supabase
      .from("habits")
      .select("*")
      .eq("user_id", userId)
      .order("created_at", { ascending: true })
      .order("id", { ascending: true }),
    supabase.from("habit_schedules").select("*").eq("user_id", userId).order("valid_from", { ascending: true }),
    // odhaczenia od początku tygodnia (licznik z X/tydz.); historia serii przypiętych jest czytana niżej
    supabase.from("habit_checks").select("habit_id, date").eq("user_id", userId).gte("date", weekStart(today, profil.weekStart)).lte("date", today),
    loadSubscriptions(supabase, userId, today, profil.timezone).catch(() => null),
    // Hasła: sama liczba wpisów, bez wartości
    supabase
      .from("pages")
      .select("page_blocks(page_rows(count))")
      .eq("user_id", userId)
      .eq("template_key", "passwords")
      .eq("is_system", true)
      .is("deleted_at", null)
      .is("page_blocks.deleted_at", null)
      .is("page_blocks.page_rows.deleted_at", null),
    loadLearnCount(supabase, userId).catch(() => 0),
    loadProjectCount(supabase, userId).catch((e) => {
      console.error("Pasek: nie udało się policzyć projektów", e);
      return 0;
    }),
    loadRecipeCount(supabase, userId).catch((e) => {
      console.error("Pasek: nie udało się policzyć przepisów", e);
      return 0;
    }),
    loadTripCount(supabase, userId, today).catch((e) => {
      console.error("Pasek: nie udało się policzyć wyjazdów", e);
      return 0;
    }),
  ]);

  if (kalendarz) {
    const bloki = expandOccurrences(kalendarz.blocks, kalendarz.exceptions, today, today).length;
    if (bloki > 0) counts.kalendarz = bloki;
    // Liczą się tylko treningi przed Tobą, w toku albo do potwierdzenia (bez zrobionych i niezrobionych)
    const nowMin = minutesNow(profil.timezone, now);
    const treningi = kalendarz.sport.filter(
      (s) =>
        s.date >= today &&
        s.date <= koniecTygodnia &&
        ["planned", "live", "toConfirm"].includes(sportStatus(s, { today, nowMin })),
    ).length;
    if (treningi > 0) counts.sport = treningi;
  }

  if (!nawykiRes.error && !wersjeRes.error && !odhaczeniaRes.error) {
    const checks: Checks = new Map();
    for (const c of odhaczeniaRes.data ?? []) {
      const daty = checks.get(c.habit_id) ?? new Set<IsoDate>();
      daty.add(c.date);
      checks.set(c.habit_id, daty);
    }
    const aktywne = mapHabits(nawykiRes.data ?? [], wersjeRes.data ?? []).filter(
      (h) => archivedSince(h, today) === null,
    );
    const naDzis = aktywne.filter((h) => dueToday(h, checks, today, profil.weekStart));
    if (naDzis.length > 0) counts.nawyki = `${naDzis.filter((h) => checks.get(h.id)?.has(today)).length}/${naDzis.length}`;
    habits = aktywne.map((h) => ({
      id: h.id,
      name: h.name,
      pinned: h.pinned === true,
      doneToday: checks.get(h.id)?.has(today) ?? false,
      scheduledToday: canCheck(h, today, today),
    }));
    const przypiete = aktywne.filter((h) => h.pinned);
    if (przypiete.length > 0) {
      // PostgREST obcina odpowiedź do 1000 wierszy (wspólnie dla wszystkich przypiętych): czytamy stronami
      const historia: { habit_id: string; date: IsoDate }[] = [];
      let bladHistorii = false;
      for (let od = 0; ; od += 1000) {
        const { data, error } = await supabase
          .from("habit_checks")
          .select("habit_id, date")
          .eq("user_id", userId)
          .in("habit_id", przypiete.map((h) => h.id))
          .gte("date", addDays(today, -366))
          .lte("date", today)
          .order("date", { ascending: true })
          .order("habit_id", { ascending: true })
          .range(od, od + 999);
        if (error) {
          bladHistorii = true;
          break;
        }
        historia.push(...(data ?? []));
        if ((data ?? []).length < 1000) break;
      }
      const seria: Checks = new Map();
      for (const c of bladHistorii ? [] : historia) {
        const daty = seria.get(c.habit_id) ?? new Set<IsoDate>();
        daty.add(c.date);
        seria.set(c.habit_id, daty);
      }
      for (const h of przypiete) {
        pinned.push({
          id: h.id,
          name: h.name,
          streak: currentStreak(h, seria, today, profil.weekStart).value,
          doneToday: checks.get(h.id)?.has(today) ?? false,
          scheduledToday: canCheck(h, today, today),
        });
      }
    }
  }

  const aktywneSubskrypcje = subskrypcje ? subsTotals(subskrypcje.subs).active : 0;
  if (aktywneSubskrypcje > 0) counts.pieniadze = aktywneSubskrypcje;
  const hasla = (haslaRes.data ?? [])
    .flatMap((s) => s.page_blocks)
    .flatMap((b) => b.page_rows)
    .reduce((suma, w) => suma + w.count, 0);
  if (hasla > 0) counts.hasla = hasla;
  if (nauka > 0) counts.nauka = nauka;
  if (projekty > 0) counts.projekty = projekty;
  if (wyjazdy > 0) counts.podroze = wyjazdy;
  if (przepisy > 0) counts.odzywianie = przepisy;

  return { counts, pinned, habits, today };
}
