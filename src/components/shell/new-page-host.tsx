"use client";

// „Nowa strona” w powłoce, poza trzymanymi ekranami (<Activity>): zdarzenie rhytm:nowa-strona z „+” paska i szyny oraz z ⌘K
// od razu zakłada pustą stronę i na nią przechodzi; `?nowa=1` stawia kursor w tytule (r. 8).
import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";
import { toast } from "sonner";

import { createBlankPage } from "@/features/pages/doc-actions";
import { BLAD_ZAPISU } from "@/features/pages/messages";

export function NewPageHost() {
  const router = useRouter();
  // Drugi klik przed odpowiedzią serwera nie zakłada drugiej strony
  const trwa = useRef(false);
  useEffect(() => {
    async function zaloz() {
      if (trwa.current) return;
      trwa.current = true;
      const wynik = await createBlankPage().catch(() => ({ ok: false as const, message: BLAD_ZAPISU }));
      trwa.current = false;
      if (wynik.ok) router.push(`/strony/${wynik.id}?nowa=1`);
      else toast.error(wynik.message);
    }
    window.addEventListener("rhytm:nowa-strona", zaloz);
    return () => window.removeEventListener("rhytm:nowa-strona", zaloz);
  }, [router]);
  return null;
}
