"use client";

// Treść ekranu „Konto czeka na usunięcie” (/konto-usuniete, decyzja C3): data trwałego usunięcia,
// „Przywróć konto”, pobranie danych (decyzja C18) i „Wyloguj”. Ramkę konta (AuthShell) dokłada strona.
import { Download } from "lucide-react";
import { unstable_rethrow } from "next/navigation";
import { useState, useTransition } from "react";

import { Button } from "@/components/controls/button";
import { StatusBadge } from "@/components/controls/status-badge";
import { restoreAccount } from "./account-actions";
import { terminUsuniecia } from "./deletion-date";

export function RestoreAccount({
  email,
  requestedAt,
  timeZone,
}: {
  email: string;
  requestedAt: string;
  timeZone: string;
}) {
  const [blad, setBlad] = useState<string | null>(null);
  const [trwa, startTransition] = useTransition();

  // Daty po polsku w strefie z profilu: „25.12.2026” i „25.12” (NWAccountDeletion)
  const usuniecie = terminUsuniecia(requestedAt);
  let dataWeb: string | null = null;
  let dzienMiesiac: string | null = null;
  if (usuniecie !== null) {
    dataWeb = new Intl.DateTimeFormat("pl-PL", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      timeZone,
    }).format(new Date(usuniecie));
    dzienMiesiac = dataWeb.slice(0, 5);
  }

  function przywroc() {
    setBlad(null);
    startTransition(async () => {
      try {
        // Sukces kończy się przekierowaniem na /dzis
        const wynik = await restoreAccount();
        if (wynik && !wynik.ok) setBlad(wynik.message);
      } catch (e) {
        unstable_rethrow(e);
        setBlad("Nie udało się przywrócić konta. Spróbuj ponownie.");
      }
    });
  }

  return (
    <div className="flex flex-col gap-4 items-start text-left">
      {/* Web (NWAccountDeletion): plakietka, tytuł 24 px, lista danych */}
      <StatusBadge tone="red" size="lg">
        Zaplanowane usunięcie
      </StatusBadge>
      <h1 className="m-0 text-2xl leading-8 font-semibold tracking-[-0.02em]">
        Konto zaplanowane do usunięcia
      </h1>
      <p className="m-0 leading-[1.55] text-[#52525b]">
        Konto <span className="font-medium text-foreground">{email}</span>{" "}
        zostanie usunięte na stałe
        {dataWeb ? (
          <>
            {" "}
            <span className="font-medium text-foreground tabular-nums">{dataWeb}</span>
          </>
        ) : null}
        . Do tego czasu nic nie znika i możesz je przywrócić jednym kliknięciem.
      </p>
      <div
        role="list"
        aria-label="Co dzieje się z danymi"
        className="w-full overflow-hidden rounded-xl border border-black/[.08]"
      >
        <div role="listitem" className="flex items-center justify-between gap-3 px-3.5 py-[11px]">
          <span>Strony, kalendarz, sport, nawyki</span>
          <StatusBadge tone="green">
            {dzienMiesiac ? `zachowane do ${dzienMiesiac}` : "zachowane"}
          </StatusBadge>
        </div>
        <div role="listitem" className="flex items-center justify-between gap-3 border-t border-black/[.06] px-3.5 py-[11px]">
          <span>Sejf z hasłami</span>
          <StatusBadge tone="green">
            {dzienMiesiac ? `zachowany do ${dzienMiesiac}` : "zachowany"}
          </StatusBadge>
        </div>
      </div>

      {blad && (
        <p role="alert" className="m-0 text-[13px] text-destructive-foreground">
          {blad}
        </p>
      )}
      <div className="flex w-full gap-2">
        <Button
          size="lg"
          aria-disabled={trwa}
          onClick={() => {
            if (!trwa) przywroc();
          }}
          className="leading-[1.21] flex-1"
        >
          Przywróć konto
        </Button>
        <Button
          asChild
          variant="secondary"
          size="lg"
          className="leading-[1.21]"
        >
          {/* Trasa API, nie strona — zwykły link z pobraniem pliku */}
          <a href="/api/eksport" download>
            <Download aria-hidden="true" className="size-3.5" strokeWidth={2} />
            <span>Eksport danych</span>
          </a>
        </Button>
      </div>
    </div>
  );
}
