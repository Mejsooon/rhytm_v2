import { Suspense } from "react";
import { redirect } from "next/navigation";
import { connection } from "next/server";

import { todayIso } from "@/components/controls/calendar-math";
import { ModuleHeader } from "@/components/shell/module-header";
import { addDays } from "@/features/calendar/view-range";
import { loadCalendarProjects } from "@/features/projects/load-calendar-projects";
import { loadReturnCard } from "@/features/today/load-return-card";
import { loadToday } from "@/features/today/load-today";
import { QUICK_ACTIONS } from "@/features/today/quick-request";
import { ReturnCard } from "@/features/today/return-card";
import { TodayView } from "@/features/today/today-view";
import { createClient } from "@/lib/supabase/server";

type Query = Promise<{ szybko?: string }>;

async function Today({ searchParams }: { searchParams: Query }) {
  await connection();
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");

  const [data, projects, returnCard] = await Promise.all([
    loadToday(supabase, user.id),
    // loadToday goes back to the start of the previous month (up to 61 days); UTC can be a day ahead of the profile's
    // time zone
    loadCalendarProjects(supabase, user.id, addDays(todayIso("UTC"), -63)),
    loadReturnCard(supabase, user.id),
  ]);
  const name =
    data.profile.displayName?.trim() ||
    (user.email ?? "").split("@")[0] ||
    "Konto";

  // `?szybko=` (⌘K, shortcuts) opens the chosen dialog right away
  const query = await searchParams;
  const quickAction = QUICK_ACTIONS.find((a) => a === query.szybko) ?? null;

  return (
    <TodayView
      data={{ ...data, ...projects }}
      name={name}
      openOnLoad={quickAction}
      returnCard={returnCard && <ReturnCard key={returnCard.today} data={returnCard} />}
    />
  );
}

export default function TodayPage({ searchParams }: { searchParams: Query }) {
  return (
    <Suspense fallback={<ModuleHeader title="Dziś" />}>
      <Today searchParams={searchParams} />
    </Suspense>
  );
}
