import { Suspense } from "react";
import { redirect } from "next/navigation";
import { connection } from "next/server";

import { ModuleHeader } from "@/components/shell/module-header";
import { CoursesView } from "@/features/learn/courses-view";
import { loadLearn } from "@/features/learn/load-learn";
import { createClient } from "@/lib/supabase/server";

type Query = Promise<{ kurs?: string | string[] }>;

async function Courses({ searchParams }: { searchParams: Query }) {
  await connection();
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");

  // `?kurs=<id>` opens the course panel right away (for example from a term in the calendar)
  const { kurs: course } = await searchParams;
  return <CoursesView data={await loadLearn(supabase, user.id)} openCourse={typeof course === "string" ? course : null} />;
}

export default function CoursesPage({ searchParams }: { searchParams: Query }) {
  return (
    <Suspense fallback={<ModuleHeader title="Kursy" webParent="Nauka" webParentHref="/nauka" />}>
      <Courses searchParams={searchParams} />
    </Suspense>
  );
}
