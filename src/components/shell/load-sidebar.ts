// Liczby paska bocznego (NWSidebar): liczniki modułów i przypięte nawyki, w jednym miejscu.
// Każdy licznik czytany osobno: zero albo błąd odczytu = brak licznika (pasek nie może przez nie paść).
import type { SupabaseClient } from "@supabase/supabase-js";

import { todayIso, type IsoDate } from "@/components/controls/calendar-math";
import { loadCalendar, minutesNow } from "@/features/calendar/load-calendar";
import { expandOccurrences } from "@/features/calendar/occurrences";
import { addDays } from "@/features/calendar/view-range";
import { dueToday } from "@/features/habits/overview-model";
import { mapHabits } from "@/features/habits/load-habits";
import { archivedSince, canCheck, currentStreak, type Checks } from "@/features/habits/model";
import { rowActive, type PageField } from "@/features/pages/fields";
import { sportStatus } from "@/features/sport/model";
import { weekStart } from "@/features/today/model";
import { safeTimezone } from "@/lib/time/timezones";
import type { Database } from "@/types/database";

export type SidebarData = {
  counts: { kalendarz?: number; sport?: number; nawyki?: string; subskrypcje?: number; hasla?: number };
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
    .select("timezone, week_start, clock")
    .eq("user_id", userId)
    .maybeSingle();
  const profil = {
    timezone: safeTimezone(p?.timezone),
    weekStart: (p?.week_start === "sun" ? "sun" : "mon") as "mon" | "sun",
    clock: (p?.clock === "12" ? "12" : "24") as "12" | "24",
  };
  const today = todayIso(profil.timezone, now);
  const koniecTygodnia = addDays(weekStart(today, profil.weekStart), 6);

  const [kalendarz, nawykiRes, wersjeRes, odhaczeniaRes, systemoweRes] = await Promise.all([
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
    supabase
      .from("pages")
      .select("id, template_key")
      .eq("user_id", userId)
      .eq("is_system", true)
      .is("deleted_at", null)
      .in("template_key", ["subscriptions", "passwords"]),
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

  // Subskrypcje i Hasła: tabele stron systemowych czytane wprost (bez loadPage, który za każdym razem
  // pyta serwer logowania o użytkownika — pasek jest na każdym ekranie)
  const systemowe = systemoweRes.error ? [] : (systemoweRes.data ?? []);
  const { data: bloki, error: bladBlokow } =
    systemowe.length > 0
      ? await supabase
          .from("page_blocks")
          .select("id, page_id")
          .in("page_id", systemowe.map((s) => s.id))
          .eq("type", "table")
          .is("deleted_at", null)
      : { data: [], error: null };
  const idBlokow = bladBlokow ? [] : (bloki ?? []).map((b) => b.id);
  if (idBlokow.length > 0) {
    const [polaRes, wierszeRes] = await Promise.all([
      supabase.from("page_fields").select("id, block_id, type, config").in("block_id", idBlokow),
      // shortcut: bez stronicowania (do 1000 wierszy w obu modułach razem), wyżej czytać stronami jak loadPage
      supabase.from("page_rows").select("block_id, values").in("block_id", idBlokow).is("deleted_at", null),
    ]);
    if (!polaRes.error && !wierszeRes.error) {
      for (const s of systemowe) {
        const blokiStrony = new Set((bloki ?? []).filter((b) => b.page_id === s.id).map((b) => b.id));
        const wiersze = (wierszeRes.data ?? []).filter((w) => blokiStrony.has(w.block_id));
        if (s.template_key === "passwords") {
          if (wiersze.length > 0) counts.hasla = wiersze.length;
          continue;
        }
        // Aktywne jak w kartach Subskrypcji: przełącznik „Aktywna” wskazany przez pole odnowienia swojej tabeli
        const aktywne = wiersze.filter((w) => {
          const pola = (polaRes.data ?? []).filter((f) => f.block_id === w.block_id) as unknown as PageField[];
          const odnowienie = pola.find((f) => f.type === "renewal");
          return odnowienie ? rowActive(odnowienie, pola, (w.values ?? {}) as Record<string, unknown>) : true;
        }).length;
        if (aktywne > 0) counts.subskrypcje = aktywne;
      }
    }
  }

  return { counts, pinned, habits, today };
}
