import { Suspense } from "react";
import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";

import { ModuleHeader } from "@/components/shell/module-header";
import { loadTrip } from "@/features/travel/load-travel";
import { TripView, type TripEntry } from "@/features/travel/trip-view";
import { createClient } from "@/lib/supabase/server";

type Parametry = { params: Promise<{ id: string }>; searchParams: Promise<{ okno?: string | string[]; dzien?: string | string[] }> };

// Dane zależą od ciasteczek → connection + Suspense (jak /projekty/[id])
async function Wyjazd({ params, searchParams }: Parametry) {
  await connection();
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");

  const { id } = await params;
  const page = await loadTrip(supabase, user.id, id);
  // Brak wyjazdu, cudzy albo w Koszu → 404
  if (!page) notFound();

  // ?okno=edycja | ?okno=punkt&dzien=3 | ?okno=lista (linki z Dziś i Kalendarza)
  const { okno, dzien } = await searchParams;
  const entry: TripEntry | null = okno === "edycja" || okno === "punkt" || okno === "lista" ? { dialog: okno, day: typeof dzien === "string" && /^\d{1,2}$/.test(dzien) ? Number(dzien) : null } : null;
  return <TripView page={page} entry={entry} />;
}

export default function WyjazdPage(props: Parametry) {
  return (
    <Suspense fallback={<ModuleHeader title="Wyjazd" webParent="Podróże" webParentHref="/podroze" />}>
      <Wyjazd {...props} />
    </Suspense>
  );
}
