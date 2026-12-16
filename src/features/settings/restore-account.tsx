"use client";

// Treść ekranu konta zaplanowanego do usunięcia (/konto-usuniete, CMAccountDeletionBoard): data trwałego usunięcia,
// „Przywróć konto” i pobranie danych. „Wyloguj się” jest w nagłówku ramki konta.
import { Check, Download } from "lucide-react";
import { unstable_rethrow } from "next/navigation";
import { useState, useTransition } from "react";

import { useAuthScene } from "@/components/auth/auth-frame";
import { BTN_L, BTN_WHITE, FieldError, Head, HeadIcon } from "@/components/auth/parts";
import { deletionScene, restoredScene } from "@/components/auth/scenes";
import { Button } from "@/components/ui/button";
import { restoreAccount } from "./account-actions";
import { terminUsuniecia } from "./deletion-date";

export function RestoreAccount({ email, requestedAt, timeZone }: { email: string; requestedAt: string; timeZone: string }) {
  const [blad, setBlad] = useState<string | null>(null);
  const [przywrocone, setPrzywrocone] = useState(false);
  const [trwa, startTransition] = useTransition();

  // Daty po polsku w strefie z profilu: „25.12.2026” i „25.12”; null przy błędzie odczytu
  const usuniecie = terminUsuniecia(requestedAt);
  const data =
    usuniecie === null
      ? null
      : new Intl.DateTimeFormat("pl-PL", { day: "2-digit", month: "2-digit", year: "numeric", timeZone }).format(new Date(usuniecie));
  const dzien = data?.slice(0, 5) ?? null;
  useAuthScene(przywrocone ? restoredScene() : deletionScene(dzien));

  function przywroc() {
    setBlad(null);
    startTransition(async () => {
      try {
        const wynik = await restoreAccount();
        if (wynik.ok) setPrzywrocone(true);
        else setBlad(wynik.message);
      } catch (e) {
        unstable_rethrow(e);
        setBlad("Nie udało się przywrócić konta. Spróbuj ponownie.");
      }
    });
  }

  if (przywrocone) {
    return (
      <div className="flex flex-col gap-4">
        <HeadIcon tone="ok">
          <Check aria-hidden="true" />
        </HeadIcon>
        <Head name="konto" meta="przywrócone" title="Konto przywrócone">
          Usunięcie anulowane. Strony, treningi, nawyki i sejf są na miejscu.
        </Head>
        <Button asChild className={BTN_L}>
          {/* Pełne przeładowanie: pamięć przeglądarki z czasu blokady konta odpada */}
          <a href="/dzis">Przejdź do aplikacji</a>
        </Button>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <Head name="konto" meta="zaplanowane usunięcie" title="Konto zaplanowane do usunięcia">
        Konto <b className="break-all">{email}</b> zostanie usunięte na stałe
        {data && (
          <>
            {" "}
            <b className="font-mono tabular-nums">{data}</b>
          </>
        )}
        . Do tego czasu nic nie znika i możesz je przywrócić jednym kliknięciem.
      </Head>
      <div role="list" aria-label="Co dzieje się z danymi" className="rounded-lg border border-black/[.07] text-[13px]">
        {["Strony, kalendarz, sport, nawyki", "Sejf z hasłami"].map((t) => (
          <div key={t} role="listitem" className="flex min-h-10 items-center justify-between gap-3 border-t border-black/[.07] px-3 py-2 first:border-t-0">
            <span>{t}</span>
            <span className="kk inline-flex h-[22px] items-center rounded-[4px] border border-black/10 px-2 whitespace-nowrap text-[#52525b]">
              {dzien ? `do ${dzien}` : "zachowane"}
            </span>
          </div>
        ))}
      </div>
      {blad && <FieldError>{blad}</FieldError>}
      <Button className={BTN_L} disabled={trwa} onClick={przywroc}>
        Przywróć konto
      </Button>
      <Button asChild variant="outline" className={BTN_WHITE}>
        {/* Trasa API, nie strona — zwykły link z pobraniem pliku */}
        <a href="/api/eksport" download>
          <Download aria-hidden="true" />
          Eksportuj dane (JSON)
        </a>
      </Button>
    </div>
  );
}
