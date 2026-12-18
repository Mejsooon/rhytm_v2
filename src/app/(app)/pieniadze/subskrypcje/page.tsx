import { Suspense } from "react";
import { redirect } from "next/navigation";
import { connection } from "next/server";

import { ModuleHeader } from "@/components/shell/module-header";
import { loadMoney } from "@/features/money/load-money";
import { SubsView } from "@/features/money/subs-view";
import { createClient } from "@/lib/supabase/server";

type Query = Promise<{ widok?: string | string[] }>;

async function Subscriptions({ searchParams }: { searchParams: Query }) {
  await connection();
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");

  const { widok: view } = await searchParams;
  const data = await loadMoney(supabase, user.id);
  return <SubsView data={data} initialView={view === "karty" ? "cards" : "table"} />;
}

export default function SubscriptionsPage({ searchParams }: { searchParams: Query }) {
  return (
    <Suspense fallback={<ModuleHeader title="Subskrypcje" webParent="Pieniądze" webParentHref="/pieniadze" />}>
      <Subscriptions searchParams={searchParams} />
    </Suspense>
  );
}
