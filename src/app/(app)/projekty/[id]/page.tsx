import { Suspense } from "react";
import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";

import { ModuleHeader } from "@/components/shell/module-header";
import { loadProjects } from "@/features/projects/load-projects";
import { ProjectView } from "@/features/projects/project-view";
import { createClient } from "@/lib/supabase/server";

type Parametry = { params: Promise<{ id: string }>; searchParams: Promise<{ zadanie?: string | string[] }> };

// Dane zależą od ciasteczek (i zakładają moduł przy pierwszym wejściu) → connection + Suspense (jak /projekty)
async function Projekt({ params, searchParams }: Parametry) {
  await connection();
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");

  const { id } = await params;
  // ?zadanie=<id> → okno tego zadania otwarte od razu
  const { zadanie } = await searchParams;
  const dane = await loadProjects(supabase, user.id, id);
  // Brak projektu, cudzy albo w Koszu → 404
  if (dane.projects.length === 0) notFound();
  return <ProjectView data={dane} taskId={typeof zadanie === "string" ? zadanie : null} />;
}

export default function ProjektPage(props: Parametry) {
  return (
    <Suspense fallback={<ModuleHeader title="Projekty" />}>
      <Projekt {...props} />
    </Suspense>
  );
}
