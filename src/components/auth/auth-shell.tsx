import Link from "next/link";
import type { ReactNode } from "react";

import { RhytmLogo } from "@/components/brand/rhytm-logo";
import { Button, Card, StatusBadge } from "@/components/controls";
import { cn } from "@/lib/utils";

// Wspólny układ ekranów konta: tło panel (#fafafa) bez siatki, nagłówek z logo i akcją, karta na środku (CLogin.dc.html).
export function AuthShell({
  headerAction,
  headerSlot,
  headerNote,
  footer,
  progress,
  aside,
  children,
}: {
  headerAction?: { href: string; label: string };
  // Web: własna akcja w nagłówku zamiast `headerAction` (np. formularz „Wyloguj się”, NWAccountDeletion)
  headerSlot?: ReactNode;
  // Web: szara odznaka po prawej zamiast akcji, np. „krok 1 / 3” (CForgot.dc.html)
  headerNote?: string;
  // Web: szary pasek stopki na dole karty (.foot z CForgot / CEmailConfirmed)
  footer?: ReactNode;
  // Web: segmenty postępu nad kartą (CForgot); aria-hidden — krok mówi headerNote
  progress?: { step: number; total: number };
  // Web: panel podglądu w prawej kolumnie (NWLogin / NWRegister); poniżej 1100 px chowa się sam, a układ ma jedną kolumnę
  aside?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div
      className={cn(
        "flex min-h-dvh flex-1 flex-col bg-white text-sm leading-[1.21] text-foreground",
        aside
          ? "grid grid-cols-2 bg-white max-[1100px]:grid-cols-1"
          : "bg-panel",
      )}
    >
      <div className="flex min-w-0 flex-1 flex-col">
      <header
        className={cn(
          "flex items-center justify-between px-6 py-4",
          aside && "px-8 py-5",
        )}
      >
        <RhytmLogo size={26} withWordmark />
        {headerSlot}
        {!headerSlot && headerAction && (
          <Button asChild variant="secondary" size="md">
            <Link href={headerAction.href}>{headerAction.label}</Link>
          </Button>
        )}
        {headerNote && (
          <StatusBadge tone="gray" size="lg" className="tabular-nums">
            {headerNote}
          </StatusBadge>
        )}
      </header>

      <main className="flex flex-1 items-center justify-center p-6">
        <div
          className={cn(
            "flex w-full flex-col gap-3",
            aside ? "max-w-[380px]" : "max-w-[400px]",
          )}
        >
          {progress && (
            <div
              data-testid="auth-progress"
              aria-hidden="true"
              className="flex gap-1"
            >
              {Array.from({ length: progress.total }, (_, i) => (
                <span
                  key={i}
                  className={cn(
                    "h-1 flex-1 rounded-full",
                    i < progress.step ? "bg-foreground" : "bg-border",
                  )}
                />
              ))}
            </div>
          )}
          <Card
            className={cn(
              "box-border w-full gap-4 px-6 py-7",
              // Z panelem karta jest bez ramki i cienia (.au-l .card z makiety)
              aside && "border-0 bg-transparent px-0 shadow-none",
            )}
          >
            {children}
            {footer && (
              <div
                className={cn(
                  "-mx-6 -mb-7 flex items-center justify-center rounded-b-[15px] border-t border-border bg-black/[.025] px-6 py-3.5 text-center text-[13px] text-muted-foreground",
                  // Z panelem stopka jest bez tła i ramki (.au-l .foot z makiety)
                  aside && "mx-0 mb-0 border-0 bg-transparent p-0 pt-1",
                )}
              >
                {footer}
              </div>
            )}
          </Card>
        </div>
      </main>
      </div>
      {aside}
    </div>
  );
}
