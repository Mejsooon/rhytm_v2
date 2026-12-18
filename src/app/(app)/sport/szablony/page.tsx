import { Suspense } from "react";
import { redirect } from "next/navigation";
import { connection } from "next/server";

import { ModuleHeader } from "@/components/shell/module-header";
import { loadTemplates } from "@/features/sport/load-sport";
import { TemplatesList } from "@/features/sport/templates-list";
import { createClient } from "@/lib/supabase/server";

type Query = Promise<{ usun?: string }>;

async function Templates({ searchParams }: { searchParams: Query }) {
  await connection();
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");

  const data = await loadTemplates(supabase, user.id);
  // `?usun={id}` comes from the editor: the list shows a toast with "Cofnij" and deletes the template after a while
  const { usun: deleteId } = await searchParams;

  return <TemplatesList data={data} deleteId={deleteId ?? null} />;
}

export default function TemplatesPage({
  searchParams,
}: {
  searchParams: Query;
}) {
  return (
    <Suspense fallback={<ModuleHeader title="Sport" />}>
      <Templates searchParams={searchParams} />
    </Suspense>
  );
}
