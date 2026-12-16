import { Suspense } from "react";
import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";

import { loadPage, movedPageHref, rowPath } from "@/features/pages/load-page";
import { PageScreen } from "@/features/pages/view/page-screen";

type Parametry = { params: Promise<{ id: string }>; searchParams: Promise<{ wiersz?: string | string[]; nowa?: string | string[] }> };

async function Strona({ params, searchParams }: Parametry) {
  await connection();
  const [{ id }, { wiersz, nowa }] = await Promise.all([params, searchParams]);
  // ?wiersz=<id> otwiera panel wiersza (⌘K, Kalendarz, link do bloku), ?nowa=1 stawia kursor w tytule
  const [dane, modul, droga] = await Promise.all([loadPage(id), movedPageHref(id), typeof wiersz === "string" ? rowPath(id, wiersz) : []]);
  // Strony systemowe i dawne strony z katalogu to moduły, mają własne adresy
  if (modul) redirect(modul);
  if (!dane) notFound();
  return <PageScreen data={dane} open={droga} fresh={nowa !== undefined} />;
}

export default function StronaPage(props: Parametry) {
  return (
    <Suspense fallback={null}>
      <Strona {...props} />
    </Suspense>
  );
}
