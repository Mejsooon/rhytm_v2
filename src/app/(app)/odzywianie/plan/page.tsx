import { Suspense } from "react";
import { redirect } from "next/navigation";
import { connection } from "next/server";

import { ModuleHeader } from "@/components/shell/module-header";
import { loadFood } from "@/features/food/load-food";
import { PlanView } from "@/features/food/plan-view";
import { createClient } from "@/lib/supabase/server";

type Parametry = Promise<{ tydzien?: string | string[] }>;

// Dane zależą od ciasteczek i adresu → connection + Suspense (jak /nauka/kursy)
async function Plan({ searchParams }: { searchParams: Parametry }) {
  await connection();
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");

  // ?tydzien=<n> względem bieżącego; zakres i złe wartości pilnuje loadFood
  const { tydzien } = await searchParams;
  return <PlanView data={await loadFood(supabase, user.id, { week: Number(tydzien ?? 0) })} />;
}

export default function PlanPage({ searchParams }: { searchParams: Parametry }) {
  return (
    <Suspense fallback={<ModuleHeader title="Plan" webParent="Odżywianie" webParentHref="/odzywianie" />}>
      <Plan searchParams={searchParams} />
    </Suspense>
  );
}
