import { Suspense } from "react";
import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";

import { ModuleHeader } from "@/components/shell/module-header";
import { HabitDetail } from "@/features/habits/habit-detail";
import { loadHabitDetail } from "@/features/habits/load-habits";
import { createClient } from "@/lib/supabase/server";

type Params = Promise<{ id: string }>;

async function Habit({ params }: { params: Params }) {
  await connection();
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");

  const { id } = await params;
  const data = await loadHabitDetail(supabase, user.id, id);
  // A missing habit or someone else's
  if (!data) notFound();

  return <HabitDetail data={data} />;
}

export default function HabitPage({ params }: { params: Params }) {
  return (
    <Suspense fallback={<ModuleHeader title="Nawyki i sen" />}>
      <Habit params={params} />
    </Suspense>
  );
}
