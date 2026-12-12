import { Suspense } from "react";
import { notFound } from "next/navigation";
import { connection } from "next/server";

import { ModuleHeader } from "@/components/shell/module-header";
import { loadSubscriptionsModule } from "@/features/subscriptions/load-subscriptions";
import { SubscriptionsView } from "@/features/subscriptions/subscriptions-view";

// Dane zależą od ciasteczek (i zakładają moduł przy pierwszym wejściu) → connection + Suspense (jak /hasla)
async function Subskrypcje() {
  await connection();
  const dane = await loadSubscriptionsModule();
  if (!dane) notFound();
  return <SubscriptionsView data={dane} />;
}

export default function SubskrypcjePage() {
  return (
    <Suspense fallback={<ModuleHeader title="Subskrypcje" webParent="Moduły" />}>
      <Subskrypcje />
    </Suspense>
  );
}
