import { Suspense } from "react";
import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";

import { ModuleHeader } from "@/components/shell/module-header";
import { loadProjects } from "@/features/projects/load-projects";
import { ProjectView } from "@/features/projects/project-view";
import { createClient } from "@/lib/supabase/server";

type Parametry = Promise<{ id: string }>;

// Dane zależą od ciasteczek (i zakładają moduł przy pierwszym wejściu) → connection + Suspense (jak /projekty)
async function Projekt({ params }: { params: Parametry }) {
  await connection();
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");

  const { id } = await params;
  const dane = await loadProjects(supabase, user.id, id);
  // Brak projektu, cudzy albo w Koszu → 404
  if (dane.projects.length === 0) notFound();
  return <ProjectView data={dane} />;
}

export default function ProjektPage({ params }: { params: Parametry }) {
  return (
    <Suspense fallback={<ModuleHeader title="Projekty" />}>
      <Projekt params={params} />
    </Suspense>
  );
}
