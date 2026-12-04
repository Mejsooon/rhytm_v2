"use client";

import * as React from "react";
import { KeyRound, Lock } from "lucide-react";

import { Button } from "@/components/controls";
import { czasBlokady, DOMYSLNE_USTAWIENIA } from "./settings";
import { VaultResetDialog } from "./vault-reset-dialog";
import { useVault } from "./vault-provider";

// Okno „Odblokuj sejf” (S2Vault.dc.html; pozycję i szerokość nadaje rodzic): hasło główne, „Odblokuj”, podpowiedź i link do resetu.
// Hasło żyje tylko w stanie pola i jest czyszczone zaraz po wysłaniu.
// `ekran` (telefon, MNVault.dc.html): zamiast karty pełny ekran — kłódka, pole, „Odblokuj”, link do resetu i czas blokady.
// Oba warianty mają tę samą logikę wysyłania; wybiera je rodzic (CSS przełącza układ przy 800 px).
export function VaultUnlockCard({ ekran = false }: { ekran?: boolean }) {
  const { unlock, settings = DOMYSLNE_USTAWIENIA } = useVault();
  const [haslo, setHaslo] = React.useState("");
  const [blad, setBlad] = React.useState<string | null>(null);
  const [trwa, setTrwa] = React.useState(false);
  const [reset, setReset] = React.useState(false);
  const id = React.useId();
  const poIlu = czasBlokady(settings.lockMin);

  function wyslij(e: React.FormEvent) {
    e.preventDefault();
    if (trwa) return;
    if (haslo === "") {
      setBlad("Wpisz hasło główne.");
      return;
    }
    // Hasło trafia tylko do providera; pole czyścimy od razu po wysłaniu
    const wpisane = haslo;
    setHaslo("");
    setBlad(null);
    setTrwa(true);
    void unlock(wpisane).then((wynik) => {
      setTrwa(false);
      if (!wynik.ok) setBlad(wynik.message);
    });
  }

  // Telefon: pełny ekran według MNVault (bez Face ID — aplikacja nie ma WebAuthn; liczby haseł nie pokazujemy,
  // bo zablokowany sejf jej nie zna, a osobne zapytanie tylko dla napisu nie jest warte kosztu)
  if (ekran) {
    return (
      <form
        className="flex min-h-0 flex-1 flex-col items-center gap-4 overflow-y-auto px-4 pt-[30px] pb-10 text-center [&>*]:flex-none"
        onSubmit={wyslij}
      >
        {/* Ukryta nazwa użytkownika: menedżer haseł zapisze hasło główne pod osobnym wpisem, nie pod kontem */}
        <input
          type="text"
          autoComplete="username"
          value="Sejf rhytm (hasło główne)"
          readOnly
          hidden
          aria-hidden="true"
          tabIndex={-1}
        />
        <span aria-hidden="true" className="grid size-[84px] place-items-center rounded-[26px] bg-[#18181b] text-[#fde68a]">
          <Lock className="size-9" />
        </span>
        <div>
          <h1 className="m-0 text-[28px] font-bold tracking-[-.025em]">Sejf jest zablokowany</h1>
          <p className="mx-0 mt-2 mb-0 text-[15px] text-[#52525b]">Zaszyfrowane na tym urządzeniu. Nawet my ich nie widzimy.</p>
        </div>
        <div className="mt-3 flex w-full flex-col gap-1.5 text-left">
          {/* .mn-in: ikona klucza i pole 50 px w jednej ramce */}
          <div className="flex h-[50px] w-full items-center gap-2.5 rounded-[14px] border border-black/[.14] bg-white px-3.5 text-foreground focus-within:border-[#6b9a78] focus-within:shadow-[0_0_0_3px_#e3ede5] has-[input[aria-invalid=true]]:border-[#dc2626]">
            <KeyRound aria-hidden="true" className="size-[18px] flex-none" />
            <input
              id={`${id}-haslo`}
              type="password"
              aria-label="Hasło główne"
              placeholder="Hasło główne"
              // Po „Zablokuj sejf” przycisk znika razem z listą: fokus ląduje w polu hasła na ekranie blokady
              autoFocus
              autoComplete="current-password"
              value={haslo}
              onChange={(e) => {
                setHaslo(e.target.value);
                setBlad(null);
              }}
              aria-invalid={blad ? true : undefined}
              aria-describedby={blad ? `${id}-blad` : undefined}
              className="h-full w-0 min-w-0 flex-1 border-0 bg-transparent p-0 text-base outline-none"
            />
          </div>
          {blad && (
            <p id={`${id}-blad`} role="alert" className="m-0 text-[13px] text-[#b91c1c]">
              {blad}
            </p>
          )}
        </div>
        <Button variant="primary" type="submit" disabled={trwa} className="h-[50px] w-full rounded-[14px] text-base font-semibold max-[799px]:h-[50px]">
          Odblokuj
        </Button>
        <Button
          variant="ghost"
          onClick={() => setReset(true)}
          className="mt-2 text-[15px] text-[#3f7350] hover:text-[#3f7350]"
        >
          Nie pamiętasz hasła głównego?
        </Button>
        <span className="mt-auto text-xs text-[#6b6b73]">Sejf zablokuje się sam po {poIlu} bezczynności.</span>
        <VaultResetDialog open={reset} onOpenChange={setReset} />
      </form>
    );
  }

  return (
    <div
      role="dialog"
      aria-labelledby={`${id}-t`}
      className="w-full rounded-xl border border-border bg-white bg-clip-padding text-sm shadow-pop"
    >
      <form
        className="flex flex-col gap-4 px-6 pt-6 pb-5"
        onSubmit={wyslij}
      >
        {/* Ukryta nazwa użytkownika: menedżer haseł zapisze hasło główne pod osobnym wpisem, nie pod kontem */}
        <input
          type="text"
          autoComplete="username"
          value="Sejf rhytm (hasło główne)"
          readOnly
          hidden
          aria-hidden="true"
          tabIndex={-1}
        />
        <span className="grid size-10 place-items-center rounded-lg border border-border bg-panel shadow-xs">
          <Lock aria-hidden="true" className="size-[18px]" />
        </span>
        <div>
          <h2
            id={`${id}-t`}
            className="m-0 text-lg leading-[1.3] font-semibold"
          >
            Odblokuj sejf
          </h2>
          <p className="m-0 mt-1 text-sm text-muted-foreground">
            Hasło główne sejfu, nie hasło do konta.
          </p>
        </div>
        <div className="flex flex-col gap-1.5 text-[13px] font-medium">
          <label htmlFor={`${id}-haslo`}>Hasło główne</label>
          {/* .igroup: ikona i pole w jednej ramce */}
          <div className="flex h-8 items-center gap-2 rounded-md border border-field-border bg-white px-[11px] text-muted-foreground shadow-xs transition-[box-shadow,border-color] duration-150 focus-within:border-ring focus-within:shadow-halo has-[input[aria-invalid=true]]:border-destructive-strong max-[799px]:h-11">
            <Lock aria-hidden="true" className="size-4 flex-none" />
            <input
              id={`${id}-haslo`}
              type="password"
              autoFocus
              autoComplete="current-password"
              value={haslo}
              onChange={(e) => {
                setHaslo(e.target.value);
                setBlad(null);
              }}
              aria-invalid={blad ? true : undefined}
              aria-describedby={blad ? `${id}-blad` : undefined}
              className="h-full min-w-0 flex-1 border-0 bg-transparent p-0 text-sm font-normal text-foreground outline-none max-[799px]:text-[15px]"
            />
          </div>
          {blad && (
            <p
              id={`${id}-blad`}
              className="m-0 text-xs font-normal text-destructive-foreground"
            >
              {blad}
            </p>
          )}
        </div>
        <Button
          variant="primary"
          type="submit"
          disabled={trwa}
          className="w-full"
        >
          Odblokuj
        </Button>
        <p className="m-0 text-xs leading-normal text-muted-foreground">
          Blokada po {poIlu} bezczynności.
        </p>
      </form>
      <div className="flex border-t border-border bg-black/[.025] px-4 py-3 min-[800px]:rounded-b-[11px]">
        <Button
          variant="ghost"
          size="sm"
          onClick={() => setReset(true)}
          className="text-destructive-foreground hover:text-destructive-foreground max-[799px]:h-11"
        >
          Nie pamiętam hasła — zresetuj sejf
        </Button>
      </div>
      <VaultResetDialog open={reset} onOpenChange={setReset} />
    </div>
  );
}
