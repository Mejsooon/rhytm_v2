"use client";

import { Turnstile, type TurnstileInstance } from "@marsidev/react-turnstile";
import { Check } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { cn } from "@/lib/utils";

// Testowy klucz witryny Cloudflare (zawsze przechodzi) — fallback, gdy brak .env.local
const KLUCZ_TESTOWY = "1x00000000000000000000AA";

const STAN = {
  trwa: "Weryfikacja w toku",
  gotowe: "Weryfikacja zakończona",
  pytanie: "Potwierdź, że nie jesteś botem",
  blad: "Weryfikacja nie wyszła, odśwież stronę",
} as const;

// Widżet Cloudflare Turnstile. Token trafia do akcji serwerowej przez ukryte pole
// cf-turnstile-response, które widżet sam dodaje do formularza.
// Token jest jednorazowy: zmiana `resetKey` (np. nowy wynik akcji) generuje nowy token.
// Widżet jest niewidoczny, dopóki Cloudflare nie poprosi o interakcję; `status` dokłada wiersz ze stanem (CMLoginBoard, .ts).
export function TurnstileWidget({
  resetKey,
  className,
  status = false,
}: {
  resetKey?: unknown;
  className?: string;
  status?: boolean;
}) {
  const ref = useRef<TurnstileInstance>(null);
  const pierwszyRender = useRef(true);
  const [stan, setStan] = useState<keyof typeof STAN>("trwa");

  useEffect(() => {
    if (pierwszyRender.current) {
      pierwszyRender.current = false;
      return;
    }
    // Nowy token dopiero po ponownej weryfikacji
    ref.current?.reset();
    setStan("trwa");
  }, [resetKey]);

  return (
    <div className={className}>
      <Turnstile
        ref={ref}
        siteKey={process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY ?? KLUCZ_TESTOWY}
        onSuccess={() => setStan("gotowe")}
        onExpire={() => setStan("trwa")}
        onError={() => setStan("blad")}
        onBeforeInteractive={() => setStan("pytanie")}
        options={{
          appearance: "interaction-only",
          size: "flexible",
          theme: "light",
          language: "pl",
        }}
      />
      {status && (
        <div role="status" className="kk flex h-8 items-center gap-2 border-y border-black/[.07] px-0.5 tracking-[.06em] text-[#52525b]">
          <span aria-hidden="true" className={cn("grid size-3.5 place-items-center rounded-[3px]", stan === "gotowe" ? "bg-[#3f7350] text-white" : "border border-[#8a8a86] text-transparent")}>
            <Check className="size-2.5" strokeWidth={3} />
          </span>
          {STAN[stan]}
          <span className="ml-auto text-muted-foreground">Turnstile</span>
        </div>
      )}
    </div>
  );
}
