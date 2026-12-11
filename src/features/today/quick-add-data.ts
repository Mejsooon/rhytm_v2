"use server";

// Dane okna „Szybkie dodawanie” w powłoce: wołane przy otwarciu okna, nie w każdym renderze powłoki.
// Te same zapytania co odpowiednie pola loadToday (szablony, rodzaje aktywności, dzisiejszy wpis snu).
import { redirect } from "next/navigation";

import { todayIso, type IsoDate } from "@/components/controls/calendar-math";
import { minutesNow } from "@/features/calendar/load-calendar";
import { mapSleepLogs } from "@/features/habits/load-habits";
import type { SleepLog } from "@/features/habits/sleep";
import { activityKinds, type ActivityKind } from "@/features/sport/activities";
import { createClient } from "@/lib/supabase/server";
import { safeTimezone } from "@/lib/time/timezones";
import type { Database } from "@/types/database";

type SleepRow = Database["public"]["Tables"]["sleep_logs"]["Row"];

export async function loadQuickAddData(): Promise<
  | {
      ok: true;
      today: IsoDate;
      nowMin: number;
      templates: { id: string; name: string }[];
      kinds: ActivityKind[];
      sleepLogs: SleepLog[];
    }
  | { ok: false; message: string }
> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");

  const BLAD = { ok: false as const, message: "Nie udało się wczytać danych. Spróbuj ponownie." };
  const { data: p, error: blad } = await supabase
    .from("profiles")
    .select("timezone")
    .eq("user_id", user.id)
    .maybeSingle();
  if (blad) return BLAD;
  const timezone = safeTimezone(p?.timezone);
  const now = new Date();
  const today = todayIso(timezone, now);

  const [szablonyRes, rodzajeRes, senRes] = await Promise.all([
    supabase.from("workout_templates").select("id, name").eq("user_id", user.id).order("name"),
    supabase.from("activity_kinds").select("name, color, has_distance").eq("user_id", user.id).order("name"),
    // Okno czyta tylko dzisiejszy wpis (samopoczucie, tagi i notatka zostają po zmianie godzin)
    supabase.from("sleep_logs").select("*").eq("user_id", user.id).eq("date", today),
  ]);
  if (szablonyRes.error || rodzajeRes.error || senRes.error) return BLAD;

  return {
    ok: true,
    today,
    nowMin: minutesNow(timezone, now),
    templates: szablonyRes.data ?? [],
    kinds: activityKinds(rodzajeRes.data ?? []),
    sleepLogs: mapSleepLogs((senRes.data ?? []) as SleepRow[]),
  };
}
