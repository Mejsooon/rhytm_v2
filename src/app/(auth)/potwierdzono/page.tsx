import { Check } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { BTN_L, Head, HeadIcon } from "@/components/auth/parts";
import { Button } from "@/components/ui/button";

export const metadata: Metadata = { title: "E-mail potwierdzony — rhytm" };

// „E-mail potwierdzony” (CMEmailConfirmedBoard). Statyczny — do /onboarding prowadzi zwykły link.
export default function PotwierdzonoPage() {
  return (
    <div className="flex flex-col gap-4">
      <HeadIcon tone="ok">
        <Check aria-hidden="true" />
      </HeadIcon>
      <Head name="potwierdzenie e-maila" meta="krok 3 z 3" title="E-mail potwierdzony">
        Konto jest aktywne. Za chwilę wybierzesz cele i ułożysz pierwszy dzień, zajmie to około 2 minut.
      </Head>
      <Button asChild className={BTN_L}>
        <Link href="/onboarding">Dalej</Link>
      </Button>
    </div>
  );
}
