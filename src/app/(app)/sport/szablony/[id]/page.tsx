import { Suspense } from "react";
import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";

import { ModuleHeader } from "@/components/shell/module-header";
import { loadTemplate } from "@/features/sport/load-sport";
import { TemplateEditor } from "@/features/sport/template-editor";
import { createClient } from "@/lib/supabase/server";

type Params = Promise<{ id: string }>;

async function EditTemplate({ params }: { params: Params }) {
  await connection();
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");

  const { id } = await params;
  const data = await loadTemplate(supabase, user.id, id);
  // A missing template, someone else's or an invalid id
  if (!data) notFound();

  return (
    <TemplateEditor
      data={{
        profile: data.profile,
        exercises: data.exercises,
        template: data.template,
        used: data.used,
      }}
    />
  );
}

export default function EditTemplatePage({ params }: { params: Params }) {
  return (
    <Suspense fallback={<ModuleHeader title="Sport" />}>
      <EditTemplate params={params} />
    </Suspense>
  );
}
