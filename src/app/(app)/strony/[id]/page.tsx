import { Suspense } from "react";
import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";

import { ModuleView } from "@/features/pages/module-view";
import { isBooksPage, loadPage } from "@/features/pages/load-page";

async function Strona({ params }: { params: Promise<{ id: string }> }) {
  await connection();
  const { id } = await params;
  const [dane, ksiazki] = await Promise.all([loadPage(id), isBooksPage(id)]);
  if (ksiazki) redirect("/nauka");
  if (!dane) notFound();

  // Strony systemowe to moduły (Pieniądze, Hasła) — mają własne adresy
  if (dane.page.isSystem) redirect(dane.page.templateKey === "subscriptions" ? "/pieniadze/subskrypcje" : "/hasla");
  // Ukryty moduł otwarty po adresie działa normalnie (ukrycie dotyczy tylko list)
  return <ModuleView data={dane} />;
}

export default function StronaPage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={null}>
      <Strona params={params} />
    </Suspense>
  );
}
