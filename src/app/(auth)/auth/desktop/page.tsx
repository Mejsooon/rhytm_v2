import type { Metadata } from "next";
import { Suspense } from "react";

import { DesktopReturn } from "@/features/auth/desktop-return";
import { desktopLink } from "@/lib/auth/desktop-link";
import { APP_NAME } from "@/lib/brand";

export const metadata: Metadata = { title: `Powrót do aplikacji — ${APP_NAME}` };

async function Screen({ searchParams }: { searchParams: PageProps<"/auth/desktop">["searchParams"] }) {
  return <DesktopReturn link={desktopLink((await searchParams).code)} />;
}

export default function DesktopReturnPage(props: PageProps<"/auth/desktop">) {
  return (
    <Suspense fallback={null}>
      <Screen searchParams={props.searchParams} />
    </Suspense>
  );
}
