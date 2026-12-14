import { Suspense } from "react";
import { redirect } from "next/navigation";
import { connection } from "next/server";

import { ModuleHeader } from "@/components/shell/module-header";
import { ExercisesView } from "@/features/sport/exercises-view";
import { loadExercises } from "@/features/sport/load-sport";
import { createClient } from "@/lib/supabase/server";

// Dane zależą od ciasteczek → connection + Suspense (jak /sport/szablony)
async function Cwiczenia() {
  await connection();
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");

  return <ExercisesView data={await loadExercises(supabase, user.id)} />;
}

export default function CwiczeniaPage() {
  return (
    <Suspense fallback={<ModuleHeader title="Sport" />}>
      <Cwiczenia />
    </Suspense>
  );
}
