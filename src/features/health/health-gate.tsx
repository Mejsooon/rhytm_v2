"use client";

// Without the consent to health data Sport, Odżywianie and sleep show a short explanation instead of their screens.
import * as React from "react";
import Link from "next/link";
import { unstable_rethrow, usePathname } from "next/navigation";
import { HeartPulse } from "lucide-react";
import { toast } from "sonner";

import { Button, EmptyState } from "@/components/controls";
import { setHealthConsent } from "./actions";
import { CONSENT_TEXT, isHealthHref } from "./consent";

// true also outside the shell
const HealthContext = React.createContext(true);
export function HealthProvider({ value, children }: { value: boolean; children: React.ReactNode }) {
  return <HealthContext value={value}>{children}</HealthContext>;
}
export const useHealthConsent = () => React.useContext(HealthContext);

// `part`: what is closed, such as "Sport"
export function HealthClosed({ part, titleAs = "h2", children }: { part: string; titleAs?: "h1" | "h2"; children?: React.ReactNode }) {
  const [pending, startTransition] = React.useTransition();

  function enable() {
    startTransition(async () => {
      try {
        const result = await setHealthConsent(true);
        if (result.ok) toast("Dane o zdrowiu włączone");
        else toast.error(result.message);
      } catch (e) {
        unstable_rethrow(e);
        toast.error("Nie udało się zapisać. Spróbuj ponownie.");
      }
    });
  }

  return (
    <EmptyState
      titleAs={titleAs}
      descriptionClassName="max-w-[460px]"
      icon={<HeartPulse size={18} aria-hidden="true" />}
      title={`${part}: potrzebna Twoja zgoda`}
      description={`To dane o zdrowiu. Klikając „Włącz”, potwierdzasz: ${CONSENT_TEXT} Zgodę cofniesz w Ustawieniach, w zakładce Konto.`}
    >
      <div className="mt-2 flex gap-2">
        <Button variant="primary" disabled={pending} onClick={enable}>
          Włącz
        </Button>
        {children}
      </div>
    </EmptyState>
  );
}

export function HealthGate({ children }: { children: React.ReactNode }) {
  const consent = useHealthConsent();
  const pathname = usePathname();
  if (consent || !isHealthHref(pathname)) return children;
  return (
    <div className="grid flex-1 place-items-center p-6">
      <HealthClosed part={pathname.startsWith("/sport") ? "Sport" : "Odżywianie"} titleAs="h1">
        <Button asChild variant="ghost">
          <Link href="/dzis">Wróć do Dziś</Link>
        </Button>
      </HealthClosed>
    </div>
  );
}
