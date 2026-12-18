import { Suspense } from "react";
import { redirect } from "next/navigation";
import { connection } from "next/server";

import { todayIso } from "@/components/controls/calendar-math";
import { ModuleHeader } from "@/components/shell/module-header";
import { CURRENCY_SYMBOLS } from "@/features/money/model";
import { loadTrash } from "@/features/pages/actions";
import { TrashView } from "@/features/settings/trash-list";
import { trashItems } from "@/features/settings/trash-model";
import { createClient } from "@/lib/supabase/server";
import { safeTimezone } from "@/lib/time/timezones";

async function Trash() {
  await connection();
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");

  // Before the read, so "Opróżnij kosz" does not cover things deleted while it runs
  const now = new Date().toISOString();
  const { data: profile } = await supabase.from("profiles").select("timezone, currency, clock").eq("user_id", user.id).maybeSingle();
  const timeZone = safeTimezone(profile?.timezone);
  const [trash, restored] = await Promise.all([
    loadTrash(),
    // shortcut: the month starts in UTC, so a restore from the first hour of the month can fall into the previous one
    supabase
      .from("trash_restores")
      .select("title", { count: "exact" })
      .eq("user_id", user.id)
      .gte("restored_at", `${todayIso(timeZone).slice(0, 7)}-01T00:00:00Z`)
      .order("restored_at", { ascending: false })
      .limit(1),
  ]);
  return (
    <TrashView
      items={trash.ok ? trashItems(trash, { symbol: CURRENCY_SYMBOLS[profile?.currency ?? "PLN"] ?? "zł", clock: profile?.clock === "12" ? "12" : "24" }) : []}
      restored={{ count: restored.count ?? 0, last: restored.data?.[0]?.title ?? null }}
      now={now}
      timeZone={timeZone}
      loadError={!trash.ok}
    />
  );
}

export default function TrashPage() {
  return (
    <Suspense fallback={<ModuleHeader title="Kosz" />}>
      <Trash />
    </Suspense>
  );
}
