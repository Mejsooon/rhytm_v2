"use server";

// Data of the quick add dialog in the shell: loaded when the dialog opens, not on every render of the shell. The same
// queries as the matching fields of loadToday.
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

  const ERROR = { ok: false as const, message: "Nie udało się wczytać danych. Spróbuj ponownie." };
  const { data: p, error } = await supabase
    .from("profiles")
    .select("timezone")
    .eq("user_id", user.id)
    .maybeSingle();
  if (error) return ERROR;
  const timezone = safeTimezone(p?.timezone);
  const now = new Date();
  const today = todayIso(timezone, now);

  const [templatesRes, kindsRes, sleepRes] = await Promise.all([
    supabase.from("workout_templates").select("id, name").eq("user_id", user.id).order("name"),
    supabase.from("activity_kinds").select("name, color, has_distance").eq("user_id", user.id).order("name"),
    // The dialog reads only today's entry (feeling, tags and note stay after the times change)
    supabase.from("sleep_logs").select("*").eq("user_id", user.id).eq("date", today),
  ]);
  if (templatesRes.error || kindsRes.error || sleepRes.error) return ERROR;

  return {
    ok: true,
    today,
    nowMin: minutesNow(timezone, now),
    templates: templatesRes.data ?? [],
    kinds: activityKinds(kindsRes.data ?? []),
    sleepLogs: mapSleepLogs((sleepRes.data ?? []) as SleepRow[]),
  };
}
