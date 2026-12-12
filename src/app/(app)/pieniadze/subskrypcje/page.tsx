import { Suspense } from "react";
import { redirect } from "next/navigation";
import { connection } from "next/server";

import { ModuleHeader } from "@/components/shell/module-header";
import { loadMoney } from "@/features/money/load-money";
import { SubsView } from "@/features/money/subs-view";
import { createClient } from "@/lib/supabase/server";

type Parametry = Promise<{ widok?: string | string[] }>;

// Dane zależą od ciasteczek (i zakładają moduł przy pierwszym wejściu) → connection + Suspense (jak /pieniadze)
async function Subskrypcje({ searchParams }: { searchParams: Parametry }) {
  await connection();
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");

  const { widok } = await searchParams;
  const dane = await loadMoney(supabase, user.id);
  return <SubsView data={dane} initialView={widok === "karty" ? "karty" : "tabela"} />;
}

export default function SubskrypcjePage({ searchParams }: { searchParams: Parametry }) {
  return (
    <Suspense fallback={<ModuleHeader title="Subskrypcje" webParent="Pieniądze" webParentHref="/pieniadze" />}>
      <Subskrypcje searchParams={searchParams} />
    </Suspense>
  );
}
