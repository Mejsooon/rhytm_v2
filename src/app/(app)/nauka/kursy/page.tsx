import { Suspense } from "react";
import { redirect } from "next/navigation";
import { connection } from "next/server";

import { ModuleHeader } from "@/components/shell/module-header";
import { CoursesView } from "@/features/learn/courses-view";
import { loadLearn } from "@/features/learn/load-learn";
import { createClient } from "@/lib/supabase/server";

type Parametry = Promise<{ kurs?: string | string[] }>;

// Dane zależą od ciasteczek (i zakładają moduł przy pierwszym wejściu) → connection + Suspense (jak /nauka)
async function Kursy({ searchParams }: { searchParams: Parametry }) {
  await connection();
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");

  // ?kurs=<id> — panel kursu do otwarcia od razu (np. z terminu w Kalendarzu)
  const { kurs } = await searchParams;
  return <CoursesView data={await loadLearn(supabase, user.id)} openCourse={typeof kurs === "string" ? kurs : null} />;
}

export default function KursyPage({ searchParams }: { searchParams: Parametry }) {
  return (
    <Suspense fallback={<ModuleHeader title="Kursy" webParent="Nauka" webParentHref="/nauka" />}>
      <Kursy searchParams={searchParams} />
    </Suspense>
  );
}
