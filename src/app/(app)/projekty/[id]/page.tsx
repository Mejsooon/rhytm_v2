import { Suspense } from "react";
import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";

import { ModuleHeader } from "@/components/shell/module-header";
import { loadProjects } from "@/features/projects/load-projects";
import { ProjectView } from "@/features/projects/project-view";
import { createClient } from "@/lib/supabase/server";

type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ zadanie?: string | string[] }> };

async function Project({ params, searchParams }: Props) {
  await connection();
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");

  const { id } = await params;
  // `?zadanie=<id>` opens that task's dialog right away
  const { zadanie: task } = await searchParams;
  const data = await loadProjects(supabase, user.id, id);
  // A missing project, someone else's or one in the trash
  if (data.projects.length === 0) notFound();
  return <ProjectView data={data} taskId={typeof task === "string" ? task : null} />;
}

export default function ProjectPage(props: Props) {
  return (
    <Suspense fallback={<ModuleHeader title="Projekty" />}>
      <Project {...props} />
    </Suspense>
  );
}
