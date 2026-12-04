import { ChevronLeft } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

import { RhytmLogo } from "@/components/brand/rhytm-logo";
import { Button, Card, StatusBadge } from "@/components/controls";
import { cn } from "@/lib/utils";

// Wspólny układ ekranów konta.
// Od 800 px: tło panel (#fafafa) bez siatki, nagłówek z logo i akcją, karta na środku (CLogin.dc.html).
// Poniżej 800 px (CMLogin, CMRegister, CMForgot…): białe tło, treść `px-5`, logo 40 px nad treścią albo
// nagłówek „Wstecz”. Kartę (`m-auth-card`) rysuje na telefonie sam formularz, bo stopka strony („Nie masz konta?”)
// leży poza nią; powłoka jest wtedy płaska.
// Przełączanie wyłącznie klasami CSS — bez matchMedia, żeby hydratacja nie migotała.
export function AuthShell({
  headerAction,
  headerSlot,
  headerNote,
  footer,
  footerWebOnly = false,
  progress,
  phoneBack,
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
  // Stopka tylko na webie (makiety telefonu jej nie mają albo ma ją sam formularz)
  footerWebOnly?: boolean;
  // Web: segmenty postępu nad kartą (CForgot); aria-hidden — krok mówi headerNote
  progress?: { step: number; total: number };
  // Telefon: zamiast logo nagłówek ze strzałką „Wstecz” (CMRegister.dc.html)
  phoneBack?: string;
  // Web: panel podglądu w prawej kolumnie (NWLogin / NWRegister); poniżej 1100 px chowa się sam, a układ ma jedną kolumnę
  aside?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div
      className={cn(
        "flex min-h-dvh flex-1 flex-col bg-white text-sm leading-[1.21] text-foreground",
        aside
          ? "min-[800px]:grid min-[800px]:grid-cols-2 min-[800px]:bg-white max-[1100px]:min-[800px]:grid-cols-1"
          : "min-[800px]:bg-panel",
      )}
    >
      <div className="flex min-w-0 flex-1 flex-col">
      <header
        className={cn(
          "flex items-center justify-between px-6 py-4 max-[799px]:hidden",
          aside && "min-[800px]:px-8 min-[800px]:py-5",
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

      {phoneBack && (
        <header className="m-head flex-none border-b-0 min-[800px]:hidden">
          <Link
            href={phoneBack}
            aria-label="Wstecz"
            className="inline-flex size-11 items-center justify-center rounded-md text-foreground hover:bg-accent"
          >
            <ChevronLeft
              aria-hidden="true"
              className="size-5"
              strokeWidth={2}
            />
          </Link>
        </header>
      )}

      <main
        className={cn(
          "flex flex-1 items-center justify-center p-6 max-[799px]:items-stretch max-[799px]:px-5 max-[799px]:pb-6",
          phoneBack ? "max-[799px]:pt-0" : "max-[799px]:pt-6",
        )}
      >
        <div
          className={cn(
            "flex w-full flex-col gap-3 max-[799px]:flex-1",
            aside ? "min-[800px]:max-w-[380px]" : "min-[800px]:max-w-[400px]",
            phoneBack ? "max-[799px]:gap-4" : "max-[799px]:gap-5",
          )}
        >
          {!phoneBack && (
            <RhytmLogo
              size={40}
              className="justify-center min-[800px]:hidden"
            />
          )}
          {progress && (
            <div
              data-testid="auth-progress"
              aria-hidden="true"
              className="flex gap-1 max-[799px]:hidden"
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
              // Telefon: powłoka płaska (karta w formularzu, patrz komentarz na górze)
              "max-[799px]:flex-1 max-[799px]:gap-0 max-[799px]:rounded-none max-[799px]:border-0 max-[799px]:bg-transparent max-[799px]:p-0 max-[799px]:shadow-none",
              // Z panelem karta jest bez ramki i cienia (.au-l .card z makiety)
              aside &&
                "min-[800px]:border-0 min-[800px]:bg-transparent min-[800px]:px-0 min-[800px]:shadow-none",
            )}
          >
            {children}
            {footer && (
              <div
                className={cn(
                  "-mx-6 -mb-7 flex items-center justify-center rounded-b-[15px] border-t border-border bg-black/[.025] px-6 py-3.5 text-center text-[13px] text-muted-foreground max-[799px]:mx-0 max-[799px]:mb-0 max-[799px]:mt-4 max-[799px]:rounded-none max-[799px]:border-0 max-[799px]:bg-transparent max-[799px]:p-0",
                  // Z panelem stopka jest bez tła i ramki (.au-l .foot z makiety)
                  aside &&
                    "min-[800px]:mx-0 min-[800px]:mb-0 min-[800px]:border-0 min-[800px]:bg-transparent min-[800px]:p-0 min-[800px]:pt-1",
                  footerWebOnly && "max-[799px]:hidden",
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
