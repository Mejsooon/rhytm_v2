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
      <div className="mx-auto flex w-full max-w-[1180px] flex-1 flex-col gap-4 px-6 py-8 min-[1101px]:px-14 min-[1101px]:py-12">
        <div>
          <span className="font-mono text-[11px] leading-[14px] tracking-[.07em] text-muted-foreground uppercase">
            :: błąd 500
          </span>
          <h1 className="m-0 mt-1.5 text-[44px] leading-[46px] font-medium tracking-[-0.04em]">
            Coś poszło nie tak <span className="text-[#b4b4b0]">po naszej stronie</span>
          </h1>
          <p className="m-0 mt-1.5 max-w-[560px] text-[15px] text-[#52525b]">
            Twoje dane są bezpieczne. Odśwież stronę za chwilę. Jeśli błąd wróci, zgłoś go, a dołączymy kod błędu.
          </p>
        </div>
        <section aria-labelledby="blad-co-teraz" className="max-w-[560px] rounded-[12px] border border-black/[.07] bg-white shadow-xs">
          <div className="flex items-center justify-between gap-3 border-b border-black/[.07] px-6 py-4 font-mono text-[11px] leading-[14px] tracking-[.07em] text-muted-foreground uppercase">
            <span id="blad-co-teraz">
              :: 01 · <b className="font-medium text-foreground">Co teraz</b>
            </span>
            <span>
              próby: <b className="font-medium text-foreground tabular-nums">{proby}</b>
            </span>
          </div>
          <div className="flex flex-col gap-3.5 px-6 py-4">
            {kod && (
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-[11px] tracking-[.07em] text-muted-foreground uppercase">kod błędu</span>
                <span className="inline-flex items-center gap-2.5 rounded-[6px] border border-black/[.07] bg-black/[.02] py-1.5 pr-1.5 pl-3">
                  <b className="font-mono text-[13px] font-semibold tabular-nums">{kod}</b>
                  <Button size="xs" variant="secondary" aria-label="Kopiuj kod błędu" onClick={kopiuj}>
                    {kopiowanie === "ok" ? "Skopiowano" : kopiowanie === "blad" ? "Nie udało się" : "Kopiuj"}
                  </Button>
                </span>
              </div>
            )}
            <div className="flex flex-wrap gap-2">
              <Button
                variant="primary"
                onClick={odswiez}
                aria-disabled={sprawdzam}
                className={sprawdzam ? "cursor-progress opacity-60" : undefined}
              >
                {sprawdzam ? "Sprawdzam…" : "Odśwież"}
              </Button>
              <Button asChild variant="secondary">
                <Link href="/dzis">Wróć do Dziś</Link>
              </Button>
              <Button variant="ghost" onClick={() => setZgloszenie(true)}>
                Zgłoś błąd
              </Button>
            </div>
            <div
              role="status"
              className={
                !sprawdzam && proby > 0
                  ? "rounded-[8px] border border-[#d08a2a]/35 bg-[#d08a2a]/[.07] px-3 py-2.5 text-[13.5px] text-[#3f3f46]"
                  : "sr-only"
              }
            >
              {!sprawdzam && proby > 0 ? `Nadal nie działa (próba ${proby}). Spróbuj za chwilę.` : ""}
            </div>
            <div className="rounded-[8px] border border-black/[.07] bg-black/[.02] px-3 py-2.5 text-[13.5px] text-[#3f3f46]">
              To, co zapisałeś przed błędem, jest bezpieczne. Zmiany z tego widoku, których nie zdążyłeś zapisać, mogły
              przepaść.
            </div>
          </div>
        </section>
      </div>
      {zgloszenie && <FeedbackDialog kind="bug" code={kod} onClose={() => setZgloszenie(false)} />}
    </div>
  );
}
