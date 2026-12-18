import { Suspense } from "react";
import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";

import { loadPage, movedPageHref, rowPath } from "@/features/pages/load-page";
import { PageScreen } from "@/features/pages/view/page-screen";

type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ wiersz?: string | string[]; nowa?: string | string[] }> };

async function UserPage({ params, searchParams }: Props) {
  await connection();
  const [{ id }, { wiersz: row, nowa: fresh }] = await Promise.all([params, searchParams]);
  // `?wiersz=<id>` opens the row panel (⌘K, calendar, link to a block), `?nowa=1` puts the cursor in the title
  const [data, moduleHref, path] = await Promise.all([loadPage(id), movedPageHref(id), typeof row === "string" ? rowPath(id, row) : []]);
  // System pages and former catalog pages are modules with their own addresses
  if (moduleHref) redirect(moduleHref);
  if (!data) notFound();
  return <PageScreen data={data} open={path} fresh={fresh !== undefined} />;
}

export default function UserPageRoute(props: Props) {
  return (
    <Suspense fallback={null}>
      <UserPage {...props} />
    </Suspense>
  );
}
