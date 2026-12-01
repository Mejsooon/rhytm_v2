import { Suspense } from "react";
import { redirect } from "next/navigation";
import { connection } from "next/server";

import { ModuleHeader } from "@/components/shell/module-header";
import { loadTodaySubscriptions } from "@/features/today/load-subscriptions-card";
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

  const [dane, subskrypcje] = await Promise.all([
    loadToday(supabase, user.id),
    loadTodaySubscriptions(),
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
      data={dane}
      name={name}
      openOnLoad={szybko}
      subscriptions={subskrypcje}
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
