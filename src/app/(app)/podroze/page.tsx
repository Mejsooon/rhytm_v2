import { Suspense } from "react";
import { redirect } from "next/navigation";
import { connection } from "next/server";

import { ModuleHeader } from "@/components/shell/module-header";
import { loadTravel } from "@/features/travel/load-travel";
import { TravelView } from "@/features/travel/travel-view";
import { createClient } from "@/lib/supabase/server";

type Parametry = { searchParams: Promise<{ nowy?: string | string[] }> };

// Dane zależą od ciasteczek → connection + Suspense (jak /nauka)
async function Podroze({ searchParams }: Parametry) {
  await connection();
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");
  // ?nowy=1: okno nowego wyjazdu (Ctrl K)
  const { nowy } = await searchParams;
  return <TravelView data={await loadTravel(supabase, user.id)} openNew={nowy === "1"} />;
}

export default function PodrozePage(props: Parametry) {
  return (
    <Suspense fallback={<ModuleHeader title="Podróże" />}>
      <Podroze {...props} />
    </Suspense>
  );
}
