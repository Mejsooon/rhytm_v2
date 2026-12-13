import { Suspense } from "react";
import { redirect } from "next/navigation";
import { connection } from "next/server";

import { ModuleHeader } from "@/components/shell/module-header";
import { loadProjects } from "@/features/projects/load-projects";
import { PortfolioView } from "@/features/projects/portfolio-view";
import { createClient } from "@/lib/supabase/server";

// Dane zależą od ciasteczek (i zakładają moduł przy pierwszym wejściu) → connection + Suspense (jak /nauka)
async function Portfel() {
  await connection();
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");
  return <PortfolioView data={await loadProjects(supabase, user.id)} />;
}

export default function ProjektyPage() {
  return (
    <Suspense fallback={<ModuleHeader title="Projekty" />}>
      <Portfel />
    </Suspense>
  );
}
