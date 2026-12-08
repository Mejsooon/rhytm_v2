import Link from "next/link";

import { Button } from "@/components/controls";
import { NotFoundSearch } from "@/components/errors/not-found-search";
import { AppShell } from "@/components/shell/app-shell";
import { HeaderSidebarToggle } from "@/components/shell/header-tools";
import { NotificationBell } from "@/features/notifications/inbox";
import { SearchButton } from "@/features/search/search-button";

// 404 wg NWNotFound (web: dwie kolumny z kartą „Czego szukasz?”) i CNotFound (telefon: bez zmian).
// Poza grupą (app), więc powłokę dokładamy sami — tylko dla zalogowanego
// (requireUser=false: gość widzi samą treść).
// Nagłówek to .topbar + .crumb z makiety (jak ModuleHeader, ale z <nav>,
// bo ModuleHeader dawałby drugie <h1> obok tytułu 404).
export default function NotFound() {
  return (
    <AppShell requireUser={false}>
      <header className="box-content flex min-h-9 flex-wrap items-center justify-between gap-3 border-b border-border px-6 py-2.5">
        <nav
          aria-label="Okruszki"
          className="flex items-center gap-1.5 text-sm text-muted-foreground"
        >
          <HeaderSidebarToggle />
          <span>rhytm</span>
          <span aria-hidden="true">/</span>
          <b aria-current="page" className="font-medium text-foreground">
            404
          </b>
        </nav>
        <NotificationBell />
      </header>
      <div className="mx-auto flex w-full flex-1 items-center justify-center px-6 py-12 min-[800px]:grid min-[800px]:max-w-[1180px] min-[800px]:grid-cols-1 min-[800px]:gap-10 min-[800px]:py-8 min-[1101px]:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] min-[1101px]:px-14 min-[1101px]:py-12">
        <div className="flex max-w-[440px] flex-col items-center gap-2 px-6 py-8 text-center min-[800px]:block min-[800px]:max-w-none min-[800px]:p-0 min-[800px]:text-left">
          <span className="text-[64px] leading-none font-semibold tracking-[-0.04em] text-foreground tabular-nums min-[800px]:inline-block min-[800px]:text-[96px] min-[800px]:tracking-[-0.05em] min-[800px]:bg-[linear-gradient(transparent_72%,#fde68a_72%,#fde68a_92%,transparent_92%)]">
            404
          </span>
          <h1 className="m-0 mt-2 text-[22px] font-semibold tracking-[-0.015em] min-[800px]:mt-[18px] min-[800px]:text-[26px] min-[800px]:leading-[34px] min-[800px]:tracking-[-0.02em]">
            Tej strony nie ma
          </h1>
          <p className="m-0 leading-normal text-muted-foreground min-[800px]:mt-2.5 min-[800px]:max-w-[460px] min-[800px]:text-[15px] min-[800px]:leading-[1.55] min-[800px]:text-[#52525b]">
            Mogła zostać usunięta albo link jest niepełny. Strony usunięte w
            ciągu 30 dni możesz przywrócić z{" "}
            <Link
              href="/ustawienia/kosz"
              className="text-foreground underline underline-offset-2"
            >
              kosza
            </Link>
            .
          </p>
          <div className="mt-3 flex flex-wrap gap-2 min-[800px]:mt-6">
            <Button asChild variant="primary" size="md">
              <Link href="/dzis">Wróć do Dziś</Link>
            </Button>
            {/* Telefon ma „Szukaj”, web ma kartę obok i „Otwórz kosz” */}
            <span className="min-[800px]:hidden">
              <SearchButton />
            </span>
            <Button asChild size="md" className="max-[799px]:hidden">
              <Link href="/ustawienia/kosz">Otwórz kosz</Link>
            </Button>
          </div>
        </div>
        <NotFoundSearch />
      </div>
    </AppShell>
  );
}
