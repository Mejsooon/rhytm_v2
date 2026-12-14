import { Suspense } from "react";
import { redirect } from "next/navigation";
import { connection } from "next/server";

import { ModuleHeader } from "@/components/shell/module-header";
import { loadFood } from "@/features/food/load-food";
import { TodayView } from "@/features/food/today-view";
import { createClient } from "@/lib/supabase/server";

type Parametry = Promise<{ dodaj?: string | string[] }>;

// Dane zależą od ciasteczek → connection + Suspense (jak /nauka)
async function Dzis({ searchParams }: { searchParams: Parametry }) {
  await connection();
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");

  // ?dodaj=1 — okno „Dodaj posiłek” od razu otwarte (Ctrl K)
  const { dodaj } = await searchParams;
  return <TodayView data={await loadFood(supabase, user.id)} openAdd={dodaj === "1"} />;
}

export default function OdzywianiePage({ searchParams }: { searchParams: Parametry }) {
  return (
    <Suspense fallback={<ModuleHeader title="Dziś" webParent="Odżywianie" webParentHref="/odzywianie" />}>
      <Dzis searchParams={searchParams} />
    </Suspense>
  );
}
