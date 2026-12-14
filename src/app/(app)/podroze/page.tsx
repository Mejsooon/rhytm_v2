import { Suspense } from "react";
import { redirect } from "next/navigation";
import { connection } from "next/server";

import { ModuleHeader } from "@/components/shell/module-header";
import { loadTravel } from "@/features/travel/load-travel";
import { TravelView } from "@/features/travel/travel-view";
import { createClient } from "@/lib/supabase/server";

// Dane zależą od ciasteczek → connection + Suspense (jak /nauka)
async function Podroze() {
  await connection();
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");
  return <TravelView data={await loadTravel(supabase, user.id)} />;
}

export default function PodrozePage() {
  return (
    <Suspense fallback={<ModuleHeader title="Podróże" />}>
      <Podroze />
    </Suspense>
  );
}
