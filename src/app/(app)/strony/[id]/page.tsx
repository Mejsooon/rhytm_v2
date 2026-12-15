import { Suspense } from "react";
import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";

import { loadPage, movedPageHref } from "@/features/pages/load-page";
import { PageView } from "@/features/pages/view/page-view";

type Parametry = { params: Promise<{ id: string }>; searchParams: Promise<{ wiersz?: string | string[] }> };

async function Strona({ params, searchParams }: Parametry) {
  await connection();
  const { id } = await params;
  const [dane, modul] = await Promise.all([loadPage(id), movedPageHref(id)]);
  if (modul) redirect(modul);
  if (!dane) notFound();

  // Strony systemowe to moduły (Pieniądze, Hasła) — mają własne adresy
  if (dane.page.isSystem) redirect(dane.page.templateKey === "subscriptions" ? "/pieniadze/subskrypcje" : "/hasla");
  // Ukryty moduł otwarty po adresie działa normalnie (ukrycie dotyczy tylko list)
  // ?wiersz=<id> otwiera panel wiersza (⌘K, Kalendarz)
  const { wiersz } = await searchParams;
  return <PageView data={dane} openRow={typeof wiersz === "string" ? wiersz : null} />;
}

export default function StronaPage(props: Parametry) {
  return (
    <Suspense fallback={null}>
      <Strona {...props} />
    </Suspense>
  );
}
