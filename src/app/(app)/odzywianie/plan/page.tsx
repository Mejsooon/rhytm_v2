import { Suspense } from "react";
import { redirect } from "next/navigation";
import { connection } from "next/server";

import { ModuleHeader } from "@/components/shell/module-header";
import { loadFood } from "@/features/food/load-food";
import { PlanView } from "@/features/food/plan-view";
import { createClient } from "@/lib/supabase/server";

type Query = Promise<{ tydzien?: string | string[] }>;

async function Plan({ searchParams }: { searchParams: Query }) {
  await connection();
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");

  // `?tydzien=<n>` is relative to the current week; loadFood guards the range and invalid values
  const { tydzien: week } = await searchParams;
  return <PlanView data={await loadFood(supabase, user.id, { week: Number(week ?? 0) })} />;
}

export default function PlanPage({ searchParams }: { searchParams: Query }) {
  return (
    <Suspense fallback={<ModuleHeader title="Plan" webParent="Odżywianie" webParentHref="/odzywianie" />}>
      <Plan searchParams={searchParams} />
    </Suspense>
  );
}
