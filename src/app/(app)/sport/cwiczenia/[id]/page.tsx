import { Suspense } from "react";
import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";

import { ModuleHeader } from "@/components/shell/module-header";
import { ExerciseDetail } from "@/features/sport/exercise-detail";
import { loadExercise } from "@/features/sport/load-sport";
import { createClient } from "@/lib/supabase/server";

type Params = Promise<{ id: string }>;

async function Exercise({ params }: { params: Params }) {
  await connection();
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");

  const { id } = await params;
  const data = await loadExercise(supabase, user.id, id);
  // A missing exercise or someone else's
  if (!data) notFound();

  return <ExerciseDetail data={data} />;
}

export default function ExercisePage({ params }: { params: Params }) {
  return (
    <Suspense fallback={<ModuleHeader title="Sport" />}>
      <Exercise params={params} />
    </Suspense>
  );
}
