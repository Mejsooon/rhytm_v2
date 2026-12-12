import { Suspense } from "react";
import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";

import { ModuleHeader } from "@/components/shell/module-header";
import { GymView } from "@/features/sport/gym-view";
import { loadWorkout } from "@/features/sport/load-sport";
import { isoDateSchema } from "@/features/sport/schemas";
import { createClient } from "@/lib/supabase/server";

type Parametry = Promise<{ id: string }>;
// ?data&godzina: termin wpisany w szybkim dodawaniu
type Adres = Promise<{ data?: string; godzina?: string }>;

const GODZINA = /^([01]\d|2[0-3]):[0-5]\d$/;

// Dane zależą od ciasteczek → connection + Suspense (jak /nawyki/[id])
async function Trening({ params, searchParams }: { params: Parametry; searchParams: Adres }) {
  await connection();
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");

  const { id } = await params;
  const dane = await loadWorkout(supabase, user.id, id);
  // Brak treningu, cudzy albo bieg → 404
  if (!dane) notFound();

  const { data, godzina } = await searchParams;
  const dzien = isoDateSchema.safeParse(data);
  const initial = dzien.success && godzina && GODZINA.test(godzina) ? { date: dzien.data, start: godzina } : null;
  return <GymView data={dane} initial={initial} />;
}

export default function TreningPage({ params, searchParams }: { params: Parametry; searchParams: Adres }) {
  return (
    <Suspense fallback={<ModuleHeader title="Sport" />}>
      <Trening params={params} searchParams={searchParams} />
    </Suspense>
  );
}
