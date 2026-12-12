import { Suspense } from "react";
import { redirect } from "next/navigation";
import { connection } from "next/server";

import { ModuleHeader } from "@/components/shell/module-header";
import { loadTemplates } from "@/features/sport/load-sport";
import { TemplatesList } from "@/features/sport/templates-list";
import { createClient } from "@/lib/supabase/server";

type Parametry = Promise<{ usun?: string }>;

// Dane zależą od ciasteczek i adresu → connection + Suspense (jak /sport)
async function Szablony({ searchParams }: { searchParams: Parametry }) {
  await connection();
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");

  const dane = await loadTemplates(supabase, user.id);
  // ?usun={id} z edytora: lista pokazuje toast z „Cofnij” i usuwa szablon po czasie
  const { usun } = await searchParams;

  return <TemplatesList data={dane} deleteId={usun ?? null} />;
}

export default function SzablonyPage({
  searchParams,
}: {
  searchParams: Parametry;
}) {
  return (
    <Suspense fallback={<ModuleHeader title="Sport" />}>
      <Szablony searchParams={searchParams} />
    </Suspense>
  );
}
