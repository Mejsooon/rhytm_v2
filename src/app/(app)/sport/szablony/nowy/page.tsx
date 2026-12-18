import { Suspense } from "react";
import { redirect } from "next/navigation";
import { connection } from "next/server";

import { ModuleHeader } from "@/components/shell/module-header";
import { loadTemplates, loadUsedExercises } from "@/features/sport/load-sport";
import { TemplateEditor } from "@/features/sport/template-editor";
import { createClient } from "@/lib/supabase/server";

type Query = Promise<{ plan?: string }>;

async function NewTemplate({ searchParams }: { searchParams: Query }) {
  await connection();
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");

  const { profile, exercises } = await loadTemplates(supabase, user.id);
  const used = await loadUsedExercises(supabase, user.id, exercises);
  // `?plan=` comes from the "Zaplanuj trening" dialog: its parameters, with which the editor returns to /sport
  const { plan } = await searchParams;
  return <TemplateEditor data={{ profile, exercises, template: null, used }} plan={plan ?? null} />;
}

export default function NewTemplatePage({ searchParams }: { searchParams: Query }) {
  return (
    <Suspense fallback={<ModuleHeader title="Sport" />}>
      <NewTemplate searchParams={searchParams} />
    </Suspense>
  );
}
