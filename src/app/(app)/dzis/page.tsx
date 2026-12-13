import { Suspense } from "react";
import { redirect } from "next/navigation";
import { connection } from "next/server";

import { todayIso } from "@/components/controls/calendar-math";
import { ModuleHeader } from "@/components/shell/module-header";
import { addDays } from "@/features/calendar/view-range";
import { loadCalendarProjects } from "@/features/projects/load-calendar-projects";
import { loadToday } from "@/features/today/load-today";
import { QUICK_ACTIONS } from "@/features/today/quick-request";
import { TodayView } from "@/features/today/today-view";
import { createClient } from "@/lib/supabase/server";

// Zawartość zależy od ciasteczek (profil) → connection + Suspense
type Parametry = Promise<{ szybko?: string }>;

async function Dzis({ searchParams }: { searchParams: Parametry }) {
  await connection();
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");

  const [dane, projekty] = await Promise.all([
    loadToday(supabase, user.id),
    // loadToday sięga początku poprzedniego miesiąca (do 61 dni); UTC bywa o dzień dalej niż strefa profilu
    loadCalendarProjects(supabase, user.id, addDays(todayIso("UTC"), -63)),
  ]);
  const name =
    dane.profile.displayName?.trim() ||
    (user.email ?? "").split("@")[0] ||
    "Konto";

  // ?szybko=… (⌘K, skróty, ekran Szukaj) — otwiera wybrane okno od razu
  const parametry = await searchParams;
  const szybko = QUICK_ACTIONS.find((a) => a === parametry.szybko) ?? null;

  return (
    <TodayView
      data={{ ...dane, ...projekty }}
      name={name}
      openOnLoad={szybko}
    />
  );
}

export default function DzisPage({ searchParams }: { searchParams: Parametry }) {
  return (
    <Suspense fallback={<ModuleHeader title="Dziś" />}>
      <Dzis searchParams={searchParams} />
    </Suspense>
  );
}
