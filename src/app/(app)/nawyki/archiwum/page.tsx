import { Suspense } from "react";
import { redirect } from "next/navigation";
import { connection } from "next/server";

import { HabitsArchive } from "@/features/habits/habits-archive";
import { loadHabitsPage } from "@/features/habits/load-habits";
import { loadPlan } from "@/features/plan/load-plan";
import { createClient } from "@/lib/supabase/server";

async function Archive() {
  await connection();
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");

  const [data, plan] = await Promise.all([loadHabitsPage(supabase, user.id), loadPlan(supabase, user.id)]);
  return <HabitsArchive data={data} plan={plan} />;
}

export default function ArchivePage() {
  return (
    <Suspense>
      <Archive />
    </Suspense>
  );
}
