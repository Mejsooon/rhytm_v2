"use client";

// Treść ekranu „Konto czeka na usunięcie” (/konto-usuniete, decyzja C3): data trwałego usunięcia,
// „Przywróć konto”, pobranie danych (decyzja C18) i „Wyloguj”. Ramkę konta (AuthShell) dokłada strona.
import { Clock, Download } from "lucide-react";
import { unstable_rethrow } from "next/navigation";
import { useState, useTransition } from "react";

import { Button } from "@/components/controls/button";
import { StatusBadge } from "@/components/controls/status-badge";
import { signOut } from "@/features/auth/actions";
import { restoreAccount } from "./account-actions";
import { DZIEN_MS, terminUsuniecia } from "./deletion-date";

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

  // Daty po polsku w strefie z profilu: telefon „25 grudnia 2026”, web „25.12.2026” i „25.12” (NWAccountDeletion)
  const usuniecie = terminUsuniecia(requestedAt);
  let dataUsuniecia: string | null = null;
  let ostatniDzien: string | null = null;
  let dataWeb: string | null = null;
  let dzienMiesiac: string | null = null;
  if (usuniecie !== null) {
    const format = new Intl.DateTimeFormat("pl-PL", {
      day: "numeric",
      month: "long",
      year: "numeric",
      timeZone,
    });
    dataUsuniecia = format.format(new Date(usuniecie));
    ostatniDzien = format.format(new Date(usuniecie - DZIEN_MS));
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
    <div className="flex flex-col items-center gap-4 text-center max-[799px]:mt-6 min-[800px]:items-start min-[800px]:text-left">
      {/* Web (NWAccountDeletion): plakietka, tytuł 24 px, lista danych */}
      <StatusBadge tone="red" size="lg" className="max-[799px]:hidden">
        Zaplanowane usunięcie
      </StatusBadge>
      <h1 className="m-0 text-2xl leading-8 font-semibold tracking-[-0.02em] max-[799px]:hidden">
        Konto zaplanowane do usunięcia
      </h1>
      <p className="m-0 leading-[1.55] text-[#52525b] max-[799px]:hidden">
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
        className="w-full overflow-hidden rounded-xl border border-black/[.08] max-[799px]:hidden"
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

      {/* Telefon: bez zmian */}
      <span className="flex size-10 items-center justify-center rounded-md border border-destructive-border bg-destructive-soft text-destructive-foreground shadow-xs min-[800px]:hidden">
        <Clock aria-hidden="true" className="size-5" strokeWidth={2} />
      </span>
      <h1 className="m-0 text-xl font-semibold min-[800px]:hidden">Konto czeka na usunięcie</h1>
      <p className="m-0 leading-normal text-muted-foreground min-[800px]:hidden">
        Konto <span className="font-medium text-foreground">{email}</span>{" "}
        zostanie trwale usunięte
        {dataUsuniecia ? (
          <>
            {" "}
            <span className="font-medium text-foreground">{dataUsuniecia}</span>
          </>
        ) : null}{" "}
        (30 dni od prośby o usunięcie).{" "}
        {ostatniDzien ? (
          <>
            Możesz je przywrócić do{" "}
            <span className="font-medium text-foreground">{ostatniDzien}</span>{" "}
            włącznie.
          </>
        ) : (
          "Do tego czasu możesz je przywrócić."
        )}
      </p>
      {blad && (
        <p role="alert" className="m-0 text-[13px] text-destructive-foreground">
          {blad}
        </p>
      )}
      <div className="flex w-full gap-2 max-[799px]:flex-col">
        <Button
          size="lg"
          aria-disabled={trwa}
          onClick={() => {
            if (!trwa) przywroc();
          }}
          className="leading-[1.21] max-[799px]:w-full max-[799px]:text-[15px] min-[800px]:flex-1"
        >
          Przywróć konto
        </Button>
        <Button
          asChild
          variant="secondary"
          size="lg"
          className="leading-[1.21] max-[799px]:w-full max-[799px]:text-[15px]"
        >
          {/* Trasa API, nie strona — zwykły link z pobraniem pliku */}
          <a href="/api/eksport" download>
            <Download aria-hidden="true" className="size-3.5 max-[799px]:hidden" strokeWidth={2} />
            <span className="max-[799px]:hidden">Eksport danych</span>
            <span className="min-[800px]:hidden">Pobierz dane (.json)</span>
          </a>
        </Button>
        {/* Na webie „Wyloguj się” jest w nagłówku strony */}
        <form action={signOut} className="w-full min-[800px]:hidden">
          <Button
            type="submit"
            variant="ghost"
            size="lg"
            className="w-full leading-[1.21] max-[799px]:text-[15px]"
          >
            Wyloguj
          </Button>
        </form>
      </div>
    </div>
  );
}
