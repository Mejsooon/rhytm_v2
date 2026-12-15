import * as React from "react";
import Link from "next/link";

import { NotificationBell } from "@/features/notifications/inbox";
import { HeaderSidebarToggle } from "./header-tools";

// Nagłówek modułu (.nw-top z okruszkami „[przełącznik paska] rhytm / [webParent /] tytuł”; tytuł to h1, 14 px / 500)
// z dzwonkiem powiadomień po prawej (przed webAction).
export function ModuleHeader({
  title,
  webParent,
  webParentHref,
  webMeta,
  webBefore,
  webAction,
}: {
  title: string;
  // Człon okruszków między „rhytm” a tytułem („Moduły”, „Ustawienia”)
  webParent?: string;
  // Gdy podany, człon nadrzędny jest linkiem (Sport / Bieg)
  webParentHref?: string;
  // Dopiski tuż za tytułem (CToday: odznaka z datą i „tydz. N”)
  webMeta?: React.ReactNode;
  // Węzły po prawej przed dzwonkiem (CToday: zegar ze strefą)
  webBefore?: React.ReactNode;
  // Akcje po prawej stronie nagłówka, za dzwonkiem (np. „Nowy blok”)
  webAction?: React.ReactNode;
}) {
  return (
    // .nw-top i .nw-crumb z northwind-2.css: wysokość 56 px, tło białe
    <header className="flex min-h-14 items-center justify-between gap-3 border-b border-border bg-white px-8 py-2">
      {/* Długi tytuł kończy się wielokropkiem, a przyciski po prawej zostają w jednym wierszu */}
      <div className="flex min-w-0 items-center gap-2.5 whitespace-nowrap">
        <nav aria-label="Okruszki" className="flex min-w-0 items-center gap-2 text-sm text-muted-foreground">
          <HeaderSidebarToggle />
          <Link
            href="/dzis"
            className="rounded-sm text-muted-foreground no-underline outline-none hover:text-foreground focus-visible:shadow-focus"
          >
            rhytm
          </Link>
          <span aria-hidden="true">/</span>
          {webParent && (
            <>
              {webParentHref ? (
                <Link href={webParentHref} className="rounded-sm text-muted-foreground no-underline outline-none hover:text-foreground focus-visible:shadow-focus">
                  {webParent}
                </Link>
              ) : (
                <span>{webParent}</span>
              )}
              <span aria-hidden="true">/</span>
            </>
          )}
          <h1 title={title} className="m-0 truncate text-sm font-medium text-foreground">{title}</h1>
        </nav>
        {webMeta}
      </div>
      <div className="flex flex-none items-center gap-2">
        {webBefore}
        <NotificationBell />
        {webAction}
      </div>
    </header>
  );
}

// Prosty pusty stan modułu — treść dopiszą kolejne etapy
export function EmptyModule({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex flex-1 items-center justify-center px-6 py-12 text-center text-sm text-muted-foreground">
      {children}
    </div>
  );
}
