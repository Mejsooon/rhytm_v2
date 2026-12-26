import { Check } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";

import { BTN_L, Head, HeadIcon } from "@/components/auth/parts";
import { Button } from "@/components/ui/button";
import { APP_NAME } from "@/lib/brand";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: `E-mail potwierdzony — ${APP_NAME}` };

async function AccountEmail() {
  await connection();
  const {
    data: { user },
  } = await (await createClient({ anyState: true })).auth.getUser();
  return user?.email ? <p className="m-0 text-sm leading-5 break-all text-[#52525b]">Twoje konto: {user.email}</p> : null;
}

export default function ConfirmedPage() {
  return (
    <div className="flex flex-col gap-4">
      <HeadIcon tone="ok">
        <Check aria-hidden="true" />
      </HeadIcon>
      <Head name="potwierdzenie e-maila" meta="krok 3 z 3" title="E-mail potwierdzony">
        Konto jest aktywne. Za chwilę wybierzesz cele i ułożysz pierwszy dzień, zajmie to około 2 minut.
      </Head>
      <Suspense fallback={null}>
        <AccountEmail />
      </Suspense>
      <Button asChild className={BTN_L}>
        <Link href="/onboarding">Dalej</Link>
      </Button>
    </div>
  );
}
