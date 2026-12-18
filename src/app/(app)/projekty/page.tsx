import { Suspense } from "react";
import { redirect } from "next/navigation";
import { connection } from "next/server";

import { ModuleHeader } from "@/components/shell/module-header";
import { loadProjects } from "@/features/projects/load-projects";
import { PortfolioView } from "@/features/projects/portfolio-view";
import { createClient } from "@/lib/supabase/server";

async function Portfolio() {
  await connection();
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");
  return <PortfolioView data={await loadProjects(supabase, user.id)} />;
}

export default function ProjectsPage() {
  return (
    <Suspense fallback={<ModuleHeader title="Projekty" />}>
      <Portfolio />
    </Suspense>
  );
}
