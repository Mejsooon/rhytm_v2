import { Suspense } from "react";
import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";

import { ModuleHeader } from "@/components/shell/module-header";
import { GymView } from "@/features/sport/gym-view";
import { loadWorkout } from "@/features/sport/load-sport";
import { isoDateSchema } from "@/features/sport/schemas";
import { createClient } from "@/lib/supabase/server";

type Params = Promise<{ id: string }>;
// `?data&godzina`: the time entered in quick add
type Query = Promise<{ data?: string; godzina?: string }>;

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

async function Workout({ params, searchParams }: { params: Params; searchParams: Query }) {
  await connection();
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");

  const { id } = await params;
  const workout = await loadWorkout(supabase, user.id, id);
  // A missing workout, someone else's or a run
  if (!workout) notFound();

  const { data: date, godzina: time } = await searchParams;
  const parsedDate = isoDateSchema.safeParse(date);
  const initial = parsedDate.success && time && TIME.test(time) ? { date: parsedDate.data, start: time } : null;
  return <GymView data={workout} initial={initial} />;
}

export default function WorkoutPage({ params, searchParams }: { params: Params; searchParams: Query }) {
  return (
    <Suspense fallback={<ModuleHeader title="Sport" />}>
      <Workout params={params} searchParams={searchParams} />
    </Suspense>
  );
}
