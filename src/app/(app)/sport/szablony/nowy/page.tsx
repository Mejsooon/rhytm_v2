import { Suspense } from "react";
import { redirect } from "next/navigation";
import { connection } from "next/server";

import { ModuleHeader } from "@/components/shell/module-header";
import { loadTemplates, loadUsedExercises } from "@/features/sport/load-sport";
import { TemplateEditor } from "@/features/sport/template-editor";
import { createClient } from "@/lib/supabase/server";

type Parametry = Promise<{ plan?: string }>;

// Dane zależą od ciasteczek → connection + Suspense (jak /sport/trening/[id])
async function NowySzablon({ searchParams }: { searchParams: Parametry }) {
  await connection();
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");

  // Profil (format godziny) i ćwiczenia użytkownika do dymka „+ Ćwiczenie”
  const { profile, exercises } = await loadTemplates(supabase, user.id);
  const used = await loadUsedExercises(supabase, user.id, exercises);
  // ?plan= z okna „Zaplanuj trening”: jego parametry, z którymi edytor wraca na /sport
  const { plan } = await searchParams;
  return <TemplateEditor data={{ profile, exercises, template: null, used }} plan={plan ?? null} />;
}

export default function NowySzablonPage({ searchParams }: { searchParams: Parametry }) {
  return (
    <Suspense fallback={<ModuleHeader title="Sport" />}>
      <NowySzablon searchParams={searchParams} />
    </Suspense>
  );
}
