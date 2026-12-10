import Link from "next/link";

import { Button } from "@/components/controls";
import { NotFoundSearch } from "@/components/errors/not-found-search";
import { AppShell } from "@/components/shell/app-shell";
import { HeaderSidebarToggle } from "@/components/shell/header-tools";
import { NotificationBell } from "@/features/notifications/inbox";

// 404 wg NWNotFound: dwie kolumny z kartą „Czego szukasz?”.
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
      <div className="mx-auto w-full flex-1 items-center justify-center px-6 grid max-w-[1180px] grid-cols-1 gap-10 py-8 min-[1101px]:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] min-[1101px]:px-14 min-[1101px]:py-12">
        <div className="flex-col items-center gap-2 block max-w-none p-0 text-left">
          <span className="leading-none font-semibold text-foreground tabular-nums inline-block text-[96px] tracking-[-0.05em] bg-[linear-gradient(transparent_72%,#fde68a_72%,#fde68a_92%,transparent_92%)]">
            404
          </span>
          <h1 className="m-0 font-semibold mt-[18px] text-[26px] leading-[34px] tracking-[-0.02em]">
            Tej strony nie ma
          </h1>
          <p className="m-0 mt-2.5 max-w-[460px] text-[15px] leading-[1.55] text-[#52525b]">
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
          <div className="flex flex-wrap gap-2 mt-6">
            <Button asChild variant="primary" size="md">
              <Link href="/dzis">Wróć do Dziś</Link>
            </Button>
            <Button asChild size="md">
              <Link href="/ustawienia/kosz">Otwórz kosz</Link>
            </Button>
          </div>
        </div>
        <NotFoundSearch />
      </div>
    </AppShell>
  );
}
