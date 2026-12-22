"use client";

// The content of the screen of an account scheduled for deletion (/konto-usuniete): the date of final deletion,
// "Przywróć konto" and the data download. "Wyloguj się" is in the header of the account frame.
import { Check, Download } from "lucide-react";
import { unstable_rethrow } from "next/navigation";
import { useState, useTransition } from "react";

import { useAuthScene } from "@/components/auth/auth-frame";
import { BTN_L, BTN_WHITE, FieldError, Head, HeadIcon } from "@/components/auth/parts";
import { deletionScene, restoredScene } from "@/components/auth/scenes";
import { Button } from "@/components/ui/button";
import { restoreAccount } from "./account-actions";
import { deletionDate } from "./deletion-date";

export function RestoreAccount({ email, requestedAt, timeZone }: { email: string; requestedAt: string; timeZone: string }) {
  const [error, setError] = useState<string | null>(null);
  const [restored, setRestored] = useState(false);
  const [pending, startTransition] = useTransition();

  // Dates in Polish in the profile's time zone: "25.12.2026" and "25.12"; null on a read error
  const deletion = deletionDate(requestedAt);
  const dateText =
    deletion === null
      ? null
      : new Intl.DateTimeFormat("pl-PL", { day: "2-digit", month: "2-digit", year: "numeric", timeZone }).format(new Date(deletion));
  const dayText = dateText?.slice(0, 5) ?? null;
  useAuthScene(restored ? restoredScene() : deletionScene(dayText));

  function restore() {
    setError(null);
    startTransition(async () => {
      try {
        const result = await restoreAccount();
        if (result.ok) setRestored(true);
        else setError(result.message);
      } catch (e) {
        unstable_rethrow(e);
        setError("Nie udało się przywrócić konta. Spróbuj ponownie.");
      }
    });
  }

  if (restored) {
    return (
      <div className="flex flex-col gap-4">
        <HeadIcon tone="ok">
          <Check aria-hidden="true" />
        </HeadIcon>
        <Head name="konto" meta="przywrócone" title="Konto przywrócone">
          Usunięcie anulowane. Strony, treningi, nawyki i sejf są na miejscu.
        </Head>
        <Button asChild className={BTN_L}>
          {/* A full reload: the browser's memory from the time the account was blocked is dropped */}
          <a href="/dzis">Przejdź do aplikacji</a>
        </Button>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <Head name="konto" meta="zaplanowane usunięcie" title="Konto zaplanowane do usunięcia">
        Konto <b className="break-all">{email}</b> zostanie usunięte na stałe
        {dateText && (
          <>
            {" "}
            <b className="font-mono tabular-nums">{dateText}</b>
          </>
        )}
        . Do tego czasu nic nie znika i możesz je przywrócić jednym kliknięciem.
      </Head>
      <div role="list" aria-label="Co dzieje się z danymi" className="rounded-lg border border-black/[.07] text-[13px]">
        {["Strony, kalendarz, sport, nawyki", "Sejf z hasłami"].map((t) => (
          <div key={t} role="listitem" className="flex min-h-10 items-center justify-between gap-3 border-t border-black/[.07] px-3 py-2 first:border-t-0">
            <span>{t}</span>
            <span className="kk-12 inline-flex h-[22px] items-center rounded-[4px] border border-black/10 px-2 whitespace-nowrap text-[#52525b]">
              {dayText ? `do ${dayText}` : "zachowane"}
            </span>
          </div>
        ))}
      </div>
      {error && <FieldError>{error}</FieldError>}
      <Button className={BTN_L} disabled={pending} onClick={restore}>
        Przywróć konto
      </Button>
      <Button asChild variant="outline" className={BTN_WHITE}>
        {/* An API route, not a page: a plain link that downloads the file */}
        <a href="/api/eksport" download>
          <Download aria-hidden="true" />
          Eksportuj dane (JSON)
        </a>
      </Button>
    </div>
  );
}
