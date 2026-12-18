import { Suspense } from "react";
import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";

import { ModuleHeader } from "@/components/shell/module-header";
import { loadTrip } from "@/features/travel/load-travel";
import { TripView, type TripEntry } from "@/features/travel/trip-view";
import { createClient } from "@/lib/supabase/server";

type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ okno?: string | string[]; dzien?: string | string[] }> };

async function Trip({ params, searchParams }: Props) {
  await connection();
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");

  const { id } = await params;
  const page = await loadTrip(supabase, user.id, id);
  // A missing trip, someone else's or one in the trash
  if (!page) notFound();

  // `?okno=edycja`, `?okno=punkt&dzien=3` or `?okno=lista` (links from Today and the calendar)
  const { okno: dialog, dzien: day } = await searchParams;
  const entry: TripEntry | null = dialog === "edycja" || dialog === "punkt" || dialog === "lista" ? { dialog, day: typeof day === "string" && /^\d{1,2}$/.test(day) ? Number(day) : null } : null;
  return <TripView page={page} entry={entry} />;
}

export default function TripPage(props: Props) {
  return (
    <Suspense fallback={<ModuleHeader title="Wyjazd" webParent="Podróże" webParentHref="/podroze" />}>
      <Trip {...props} />
    </Suspense>
  );
}
