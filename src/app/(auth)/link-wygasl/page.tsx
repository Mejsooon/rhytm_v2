import type { Metadata } from "next";
import { Suspense } from "react";

import { LinkExpired } from "@/features/auth/link-expired";

export const metadata: Metadata = { title: "Link wygasł — rhytm" };

// resendLink gets only a known value (recovery or signup), never the raw parameter
async function Screen({ searchParams }: { searchParams: PageProps<"/link-wygasl">["searchParams"] }) {
  const { type } = await searchParams;
  return <LinkExpired type={type === "recovery" ? "recovery" : "signup"} />;
}

export default function LinkExpiredPage(props: PageProps<"/link-wygasl">) {
  return (
    <Suspense fallback={null}>
      <Screen searchParams={props.searchParams} />
    </Suspense>
  );
}
