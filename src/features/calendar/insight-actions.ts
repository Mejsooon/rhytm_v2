"use server";

import { createClient } from "@/lib/supabase/server";
import { todayIso } from "@/components/controls/calendar-math";
import { startInsight, type StartInsight } from "@/features/today/insight-model";
import { buildTodayBlocks } from "@/features/today/status-model";
import { loadCalendar, loadCalendarProfile, minutesNow } from "./load-calendar";
import { expandOccurrences } from "./occurrences";
import { addDays } from "./view-range";

// Ostrzeżenie o porze w oknie bloku: ten sam wniosek co „05 · Wniosek” na Dziś,
// z wystąpień ze statusami z ostatnich 28 dni (dziś−27..dziś) w strefie profilu
export async function loadBlockInsight(): Promise<{ ok: true; insight: StartInsight } | { ok: false }> {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return { ok: false };
    const profil = await loadCalendarProfile(supabase, user.id);
    const dzis = todayIso(profil.timezone);
    const od = addDays(dzis, -27);
    const dane = await loadCalendar(supabase, user.id, { from: od, to: dzis }, profil, dzis, {
      zeStatusami: true,
    });
    const bloki = buildTodayBlocks({
      occurrences: expandOccurrences(dane.blocks, dane.exceptions, od, dzis),
      tasks: dane.tasks,
      statuses: dane.statuses,
      today: dzis,
      nowMin: minutesNow(profil.timezone),
      since: dane.statusSince,
    });
    return { ok: true, insight: startInsight(bloki, dzis) };
  } catch (e) {
    console.error("loadBlockInsight", e);
    return { ok: false };
  }
}
