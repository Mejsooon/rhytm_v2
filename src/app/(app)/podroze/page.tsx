import { Suspense } from "react";
import { redirect } from "next/navigation";
import { connection } from "next/server";

import { ModuleHeader } from "@/components/shell/module-header";
import { loadTravel } from "@/features/travel/load-travel";
import { TravelView } from "@/features/travel/travel-view";
import { createClient } from "@/lib/supabase/server";

type Props = { searchParams: Promise<{ nowy?: string | string[] }> };

async function Travel({ searchParams }: Props) {
  await connection();
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");
  // `?nowy=1` opens the new trip dialog (Ctrl K)
  const { nowy: openNew } = await searchParams;
  return <TravelView data={await loadTravel(supabase, user.id)} openNew={openNew === "1"} />;
}

export default function TravelPage(props: Props) {
  return (
    <Suspense fallback={<ModuleHeader title="Podróże" />}>
      <Travel {...props} />
    </Suspense>
  );
}
