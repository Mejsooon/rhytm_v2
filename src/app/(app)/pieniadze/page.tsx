import { Suspense } from "react";
import { redirect } from "next/navigation";
import { connection } from "next/server";

import { ModuleHeader } from "@/components/shell/module-header";
import { loadMoney } from "@/features/money/load-money";
import { MonthView } from "@/features/money/month-view";
import { createClient } from "@/lib/supabase/server";

type Parametry = Promise<{ miesiac?: string | string[] }>;

// Dane zależą od ciasteczek (i zakładają moduł przy pierwszym wejściu) → connection + Suspense (jak /nawyki)
async function Pieniadze({ searchParams }: { searchParams: Parametry }) {
  await connection();
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");

  const { miesiac } = await searchParams;
  const dane = await loadMoney(supabase, user.id, typeof miesiac === "string" ? miesiac : undefined);
  return <MonthView data={dane} />;
}

export default function PieniadzePage({ searchParams }: { searchParams: Parametry }) {
  return (
    <Suspense fallback={<ModuleHeader title="Pieniądze" />}>
      <Pieniadze searchParams={searchParams} />
    </Suspense>
  );
}
