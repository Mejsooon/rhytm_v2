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

// Kosz (CMTrash): wszystko, co usunięto w ostatnich 30 dniach
async function Kosz() {
  await connection();
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");

  // Przed odczytem, żeby „Opróżnij kosz” nie objęło rzeczy usuniętych w jego trakcie
  const teraz = new Date().toISOString();
  const { data: profil } = await supabase.from("profiles").select("timezone, currency, clock").eq("user_id", user.id).maybeSingle();
  const strefa = safeTimezone(profil?.timezone);
  const [kosz, przywrocone] = await Promise.all([
    loadTrash(),
    // shortcut: początek miesiąca w UTC, więc przywrócenie z pierwszej godziny miesiąca może wpaść do poprzedniego
    supabase
      .from("trash_restores")
      .select("title", { count: "exact" })
      .eq("user_id", user.id)
      .gte("restored_at", `${todayIso(strefa).slice(0, 7)}-01T00:00:00Z`)
      .order("restored_at", { ascending: false })
      .limit(1),
  ]);
  return (
    <TrashView
      items={kosz.ok ? trashItems(kosz, { symbol: CURRENCY_SYMBOLS[profil?.currency ?? "PLN"] ?? "zł", clock: profil?.clock === "12" ? "12" : "24" }) : []}
      restored={{ count: przywrocone.count ?? 0, last: przywrocone.data?.[0]?.title ?? null }}
      now={teraz}
      timeZone={strefa}
      loadError={!kosz.ok}
    />
  );
}

export default function KoszPage() {
  return (
    <Suspense fallback={<ModuleHeader title="Kosz" />}>
      <Kosz />
    </Suspense>
  );
}
