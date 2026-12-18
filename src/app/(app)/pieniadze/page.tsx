import { Suspense } from "react";
import { redirect } from "next/navigation";
import { connection } from "next/server";

import { ModuleHeader } from "@/components/shell/module-header";
import { loadMoney } from "@/features/money/load-money";
import { MonthView } from "@/features/money/month-view";
import { createClient } from "@/lib/supabase/server";

type Query = Promise<{ miesiac?: string | string[] }>;

async function Money({ searchParams }: { searchParams: Query }) {
  await connection();
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");

  const { miesiac: month } = await searchParams;
  const data = await loadMoney(supabase, user.id, typeof month === "string" ? month : undefined);
  return <MonthView data={data} />;
}

export default function MoneyPage({ searchParams }: { searchParams: Query }) {
  return (
    <Suspense fallback={<ModuleHeader title="Pieniądze" />}>
      <Money searchParams={searchParams} />
    </Suspense>
  );
}
