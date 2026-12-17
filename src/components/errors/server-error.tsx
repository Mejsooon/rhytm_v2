"use client";

// The code is error.digest, the same as in the Vercel logs. Only the digest goes to the clipboard, never the error
// message or stack.
import * as React from "react";
import Link from "next/link";

import { Button } from "@/components/controls";
import { HeaderSidebarToggle } from "@/components/shell/header-tools";
import { FeedbackDialog } from "@/features/help/feedback-dialog";
import { NotificationBell } from "@/features/notifications/inbox";

export function ServerError({ error, retry }: { error: unknown; retry: () => void }) {
  const [reporting, setReporting] = React.useState(false);
  const [copyState, setCopyState] = React.useState<"" | "ok" | "error">("");
  const [checking, setChecking] = React.useState(false);
  const [attempts, setAttempts] = React.useState(0);
  const code = (error as { digest?: string } | null)?.digest;

  const timer = React.useRef<number>(undefined);
  React.useEffect(() => () => window.clearTimeout(timer.current), []);

  async function copy() {
    if (!code) return;
    try {
      await navigator.clipboard.writeText(code);
      setCopyState("ok");
    } catch {
      setCopyState("error");
    }
  }

  function refresh() {
    if (checking) return;
    setChecking(true);
    retry();
    // If the error comes back, this screen stays, so show the result of the attempt
    timer.current = window.setTimeout(() => {
      setChecking(false);
      setAttempts((n) => n + 1);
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
            Coś poszło nie tak <span className="text-[#8a8a86]">po naszej stronie</span>
          </h1>
          <p className="m-0 mt-1.5 max-w-[560px] text-[15px] text-[#52525b]">
            Twoje dane są bezpieczne. Odśwież stronę za chwilę. Jeśli błąd wróci, zgłoś go, a dołączymy kod błędu.
          </p>
        </div>
        <section aria-labelledby="error-next-steps" className="max-w-[560px] rounded-[12px] border border-black/[.07] bg-white shadow-xs">
          <div className="flex items-center justify-between gap-3 border-b border-black/[.07] px-6 py-4 font-mono text-[11px] leading-[14px] tracking-[.07em] text-muted-foreground uppercase">
            <span id="error-next-steps">
              :: 01 · <b className="font-medium text-foreground">Co teraz</b>
            </span>
            <span>
              próby: <b className="font-medium text-foreground tabular-nums">{attempts}</b>
            </span>
          </div>
          <div className="flex flex-col gap-3.5 px-6 py-4">
            {code && (
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-[11px] tracking-[.07em] text-muted-foreground uppercase">kod błędu</span>
                <span className="inline-flex items-center gap-2.5 rounded-[6px] border border-black/[.07] bg-black/[.02] py-1.5 pr-1.5 pl-3">
                  <b className="font-mono text-[13px] font-semibold tabular-nums">{code}</b>
                  <Button size="xs" variant="secondary" aria-label="Kopiuj kod błędu" onClick={copy}>
                    {copyState === "ok" ? "Skopiowano" : copyState === "error" ? "Nie udało się" : "Kopiuj"}
                  </Button>
                </span>
              </div>
            )}
            <div className="flex flex-wrap gap-2">
              <Button
                variant="primary"
                onClick={refresh}
                aria-disabled={checking}
                className={checking ? "cursor-progress opacity-60" : undefined}
              >
                {checking ? "Sprawdzam…" : "Odśwież"}
              </Button>
              <Button asChild variant="secondary">
                <Link href="/dzis">Wróć do Dziś</Link>
              </Button>
              <Button variant="ghost" onClick={() => setReporting(true)}>
                Zgłoś błąd
              </Button>
            </div>
            <div
              role="status"
              className={
                !checking && attempts > 0
                  ? "rounded-[8px] border border-[#d08a2a]/35 bg-[#d08a2a]/[.07] px-3 py-2.5 text-[13.5px] text-[#3f3f46]"
                  : "sr-only"
              }
            >
              {!checking && attempts > 0 ? `Nadal nie działa (próba ${attempts}). Spróbuj za chwilę.` : ""}
            </div>
            <div className="rounded-[8px] border border-black/[.07] bg-black/[.02] px-3 py-2.5 text-[13.5px] text-[#3f3f46]">
              To, co zapisałeś przed błędem, jest bezpieczne. Zmiany z tego widoku, których nie zdążyłeś zapisać, mogły
              przepaść.
            </div>
          </div>
        </section>
      </div>
      {reporting && <FeedbackDialog kind="bug" code={code} onClose={() => setReporting(false)} />}
    </div>
  );
}
