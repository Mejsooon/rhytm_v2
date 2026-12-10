"use client";

// Ekran 500 wg NWServerError. Kod = error.digest, ten sam co w logach Vercel.
// Do schowka trafia wyłącznie digest — nigdy komunikat ani stos błędu.
import * as React from "react";
import Link from "next/link";

import { Button } from "@/components/controls";
import { HeaderSidebarToggle } from "@/components/shell/header-tools";
import { FeedbackDialog } from "@/features/help/feedback-dialog";
import { NotificationBell } from "@/features/notifications/inbox";

export function ServerError({ error, retry }: { error: unknown; retry: () => void }) {
  const [zgloszenie, setZgloszenie] = React.useState(false);
  const [kopiowanie, setKopiowanie] = React.useState<"" | "ok" | "blad">("");
  const [sprawdzam, setSprawdzam] = React.useState(false);
  const [proby, setProby] = React.useState(0);
  const kod = (error as { digest?: string } | null)?.digest;

  const timer = React.useRef<number>(undefined);
  React.useEffect(() => () => window.clearTimeout(timer.current), []);

  async function kopiuj() {
    if (!kod) return;
    try {
      await navigator.clipboard.writeText(kod);
      setKopiowanie("ok");
    } catch {
      setKopiowanie("blad");
    }
  }

  function odswiez() {
    if (sprawdzam) return;
    setSprawdzam(true);
    retry();
    // Jeśli błąd wróci, ekran zostaje: pokazujemy wynik próby
    timer.current = window.setTimeout(() => {
      setSprawdzam(false);
      setProby((n) => n + 1);
    }, 900);
  }

  return (
    <div className="flex min-w-0 flex-1 flex-col">
      <header className="box-content flex min-h-9 items-center justify-between gap-3 border-b border-border px-6 py-2.5">
        <nav aria-label="Okruszki" className="flex items-center gap-1.5 text-sm text-muted-foreground">
          <HeaderSidebarToggle />
          <span>rhytm</span>
          <span aria-hidden="true">/</span>
          <b aria-current="page" className="font-medium text-foreground">
            Błąd
          </b>
        </nav>
        <NotificationBell />
      </header>
      <div className="mx-auto flex w-full flex-1 items-center px-6 max-w-[1180px] justify-start py-8 min-[1101px]:px-14 min-[1101px]:py-12">
        <div className="flex-col items-center gap-2 block max-w-none p-0 text-left">
          <span className="leading-none font-semibold text-foreground tabular-nums inline-block text-[96px] tracking-[-0.05em] bg-[linear-gradient(transparent_72%,#fde68a_72%,#fde68a_92%,transparent_92%)]">
            500
          </span>
          <h1 className="m-0 font-semibold mt-[18px] text-[26px] leading-[34px] tracking-[-0.02em]">
            Coś poszło nie tak po naszej stronie
          </h1>
          <p className="m-0 mt-2.5 max-w-[460px] text-[15px] leading-[1.55] text-[#52525b]">
            Twoje dane są bezpieczne. Odśwież stronę za chwilę. Jeśli błąd wróci, zgłoś go, a dołączymy kod błędu.
          </p>
          <div className="flex flex-wrap items-center gap-2 mt-[18px] justify-start">
            {kod && (
              <span className="inline-flex items-center gap-2 px-2.5 py-0.5 tabular-nums h-[30px] rounded-lg bg-subtle pr-1 pl-2.5 text-[13px] font-normal text-[#3f3f46]">
                kod: {kod}
                <Button size="xs" variant="ghost" aria-label="Kopiuj kod błędu" onClick={kopiuj}>
                  {kopiowanie === "ok" ? "Skopiowano" : kopiowanie === "blad" ? "Nie udało się" : "Kopiuj"}
                </Button>
              </span>
            )}
            <span role="status" className="text-sm text-muted-foreground">
              {!sprawdzam && proby > 0 ? `Nadal nie działa (próba ${proby}). Spróbuj za chwilę.` : ""}
            </span>
          </div>
          <div className="flex flex-wrap gap-2 mt-6 justify-start">
            <Button
              variant="primary"
              onClick={odswiez}
              aria-disabled={sprawdzam}
              className={sprawdzam ? "cursor-progress opacity-60" : undefined}
            >
              {sprawdzam ? "Sprawdzam…" : "Odśwież"}
            </Button>
            <Button onClick={() => setZgloszenie(true)}>Zgłoś błąd</Button>
            <Button asChild variant="ghost">
              <Link href="/dzis">Wróć do Dziś</Link>
            </Button>
          </div>
        </div>
      </div>
      {zgloszenie && <FeedbackDialog kind="bug" code={kod} onClose={() => setZgloszenie(false)} />}
    </div>
  );
}
