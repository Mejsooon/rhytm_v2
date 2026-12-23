"use client";

import { Check, TriangleAlert } from "lucide-react";
import { useEffect } from "react";

import { useAuthScene } from "@/components/auth/auth-frame";
import { BTN_L, Head, HeadIcon } from "@/components/auth/parts";
import { desktopScene } from "@/components/auth/scenes";
import { Button } from "@/components/ui/button";

// `link` is null when Google or Supabase refused, for example after "Anuluj"
export function DesktopReturn({ link }: { link: string | null }) {
  useAuthScene(desktopScene(link !== null));
  useEffect(() => {
    if (link) window.location.assign(link);
  }, [link]);

  if (!link) {
    return (
      <div className="flex flex-col gap-4">
        <HeadIcon tone="warn">
          <TriangleAlert aria-hidden="true" />
        </HeadIcon>
        <Head name="logowanie" meta="aplikacja na komputer" title="Nie udało się zalogować">
          Google nie potwierdził logowania. Wróć do aplikacji rhytm i spróbuj jeszcze raz.
        </Head>
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-4">
      <HeadIcon tone="ok">
        <Check aria-hidden="true" />
      </HeadIcon>
      <Head name="logowanie" meta="aplikacja na komputer" title="Wróć do aplikacji">
        Google potwierdził, że to Ty. Jeśli przeglądarka zapyta, pozwól jej otworzyć rhytm.
      </Head>
      <Button asChild className={BTN_L}>
        <a href={link}>Otwórz rhytm</a>
      </Button>
      <p className="m-0 text-sm leading-5 text-[#52525b]">Potem możesz zamknąć tę kartę.</p>
    </div>
  );
}
