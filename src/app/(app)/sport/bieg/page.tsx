import { Suspense } from "react";
import { redirect } from "next/navigation";
import { connection } from "next/server";

import { ModuleHeader } from "@/components/shell/module-header";
import { loadSport } from "@/features/sport/load-sport";
import { RunStats } from "@/features/sport/run-stats";
import { createClient } from "@/lib/supabase/server";

async function Run() {
  await connection();
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");

  return <RunStats data={await loadSport(supabase, user.id, "", { withoutSets: true })} />;
}

export default function RunPage() {
  return (
    <Suspense fallback={<ModuleHeader title="Bieg" webParent="Sport" webParentHref="/sport" />}>
      <Run />
    </Suspense>
  );
}
