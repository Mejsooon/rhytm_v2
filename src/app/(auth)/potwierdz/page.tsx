import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";

import { ConfirmLinkForm } from "@/features/auth/confirm-link-form";
import { LinkExpired } from "@/features/auth/link-expired";
import { findLinkType } from "@/lib/auth/link-types";
import { APP_NAME } from "@/lib/brand";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: `Potwierdzenie — ${APP_NAME}` };

async function Screen({ searchParams }: { searchParams: PageProps<"/potwierdz">["searchParams"] }) {
  const { token_hash: tokenHash, type: rawType } = await searchParams;
  const type = findLinkType(rawType);
  if (typeof tokenHash !== "string" || !tokenHash || !type) return <LinkExpired type={type === "recovery" ? "recovery" : "signup"} />;

  await connection();
  const {
    data: { user },
  } = await (await createClient({ anyState: true })).auth.getUser();
  return <ConfirmLinkForm tokenHash={tokenHash} type={type} signedInAs={user?.email ?? null} />;
}

export default function ConfirmLinkPage(props: PageProps<"/potwierdz">) {
  return (
    <Suspense fallback={null}>
      <Screen searchParams={props.searchParams} />
    </Suspense>
  );
}
