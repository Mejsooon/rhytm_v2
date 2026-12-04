"use client";

import * as React from "react";
import { TriangleAlert } from "lucide-react";

import { Button, Checkbox, TextField } from "@/components/controls";
import { cn } from "@/lib/utils";
import { masterPasswordStrength, MASTER_MIN_STRENGTH } from "./strength";
import { useVault } from "./vault-provider";

const ETYKIETY = ["Za krótkie", "Słabe", "Średnie", "Mocne", "Bardzo mocne"] as const;

// Ustawienie hasła głównego sejfu (S2VaultSetup.dc.html) jako okno; pozycję i przyciemnienie nadaje rodzic.
// Hasła istnieją tylko w stanie pól i są czyszczone zaraz po wysłaniu.
// `ekran` (telefon, MNVaultSetup.dc.html): pełny ekran pod nagłówkiem „Nowy sejf” — pasek kroków, tytuł i opis,
// pola, pasek siły, zgoda i „Dalej” („Wstecz” jest w nagłówku). Obie wersje mają tę samą logikę
// i te same progi (min. „Mocne”, 12+ znaków); wybiera je rodzic, a CSS przełącza układ przy 800 px.
export function VaultSetup({ onCancel, ekran = false }: { onCancel: () => void; ekran?: boolean }) {
  const { setup } = useVault();
  const [haslo, setHaslo] = React.useState("");
  const [powtorz, setPowtorz] = React.useState("");
  const [zgoda, setZgoda] = React.useState(false);
  const [trwa, setTrwa] = React.useState(false);
  const [blad, setBlad] = React.useState<string | null>(null);
  const id = React.useId();

  const sila = masterPasswordStrength(haslo);
  const roznia = powtorz.length > 0 && powtorz !== haslo;
  const mozna = sila >= MASTER_MIN_STRENGTH && haslo === powtorz && zgoda && !trwa;
  // Kolor miernika: Za krótkie i Słabe czerwone, Średnie bursztynowe, wyżej zielone
  const kolorPaska = sila <= 1 ? "bg-destructive" : sila === 2 ? "bg-warning" : "bg-success";
  const kolorTekstu =
    sila <= 1 ? "text-destructive-foreground" : sila === 2 ? "text-warning-foreground" : "text-success";

  function wyslij(e: React.FormEvent) {
    e.preventDefault();
    if (!mozna) return;
    // Hasło trafia tylko do providera; pola czyścimy od razu po wysłaniu
    const wpisane = haslo;
    setHaslo("");
    setPowtorz("");
    setBlad(null);
    setTrwa(true);
    void setup(wpisane).then((wynik) => {
      setTrwa(false);
      if (!wynik.ok) setBlad(wynik.message);
    });
  }

  // Telefon: pełny ekran według MNVaultSetup (bez karty klucza odzyskiwania i przełącznika Face ID — tego jeszcze nie ma)
  if (ekran) {
    return (
      <form aria-labelledby={`${id}-t`} className="flex flex-col gap-[18px] text-[15px] text-foreground" onSubmit={wyslij}>
        {/* Ukryta nazwa użytkownika: menedżer haseł zapisze hasło główne pod osobnym wpisem, nie pod kontem */}
        <input type="text" autoComplete="username" value="Sejf rhytm (hasło główne)" readOnly hidden aria-hidden="true" tabIndex={-1} />
        {/* .mn-ob: pasek kroków liczy prawdziwe kroki — ustawienie hasła głównego to jedyny krok */}
        <div aria-hidden="true" className="flex gap-1.5">
          <i data-krok="" className="h-1 flex-1 rounded-sm bg-[#18181b]" />
        </div>
        <div>
          {/* Nazwa dla czytnika jak na webie (nagłówek ekranu to „Nowy sejf”) */}
          <h2 id={`${id}-t`} aria-label="Ustaw hasło główne sejfu" className="m-0 text-[26px] font-bold tracking-[-.02em]">
            Ustaw hasło główne
          </h2>
          <p className="mx-0 mt-1.5 mb-0 text-[15px] text-[#6b6b73]">
            To jedyny klucz do sejfu. Nie wyślemy go nigdzie i nie zresetujemy go e-mailem.
          </p>
        </div>
        <div className="flex flex-col gap-1.5">
          <TextField
            label="Hasło główne"
            type="password"
            autoComplete="new-password"
            value={haslo}
            onChange={(e) => setHaslo(e.target.value)}
            aria-describedby={`${id}-sila`}
          />
          {/* Pasek siły: 4 kreski pod polem i podpis z strength.ts (puste pole: wymaganie) */}
          <div id={`${id}-sila`} className="flex flex-col gap-1.5">
            <div className="flex gap-1" aria-hidden="true">
              {[0, 1, 2, 3].map((i) => (
                <span key={i} data-segment="" className={cn("h-1 flex-1 rounded-sm", i < sila ? kolorPaska : "bg-black/[.08]")} />
              ))}
            </div>
            <div aria-live="polite" className={cn("text-xs", haslo === "" ? "text-muted-foreground" : kolorTekstu)}>
              {haslo === "" ? "Min. „Mocne”, 12+ znaków." : ETYKIETY[sila]}
            </div>
          </div>
        </div>
        <TextField
          label="Powtórz"
          type="password"
          autoComplete="new-password"
          value={powtorz}
          onChange={(e) => setPowtorz(e.target.value)}
          error={roznia ? "Hasła się różnią." : undefined}
        />
        <Checkbox
          checked={zgoda}
          onChange={setZgoda}
          label="Rozumiem, że zapomnianego hasła głównego nie da się odzyskać."
        />
        {blad && (
          <p role="alert" className="m-0 text-[13px] text-destructive-foreground">
            {blad}
          </p>
        )}
        <Button variant="primary" type="submit" disabled={!mozna} className="h-[50px] w-full rounded-[14px] text-base font-semibold max-[799px]:h-[50px]">
          Dalej
        </Button>
      </form>
    );
  }

  // Web (S2VaultSetup): okno 460 px — tytuł i opis, ostrzeżenie, pola z miernikiem (paski i podpis obok), zgoda,
  // stopka „Anuluj” / „Utwórz sejf”. Pozycję i przyciemnienie nadaje rodzic
  return (
    <form
      aria-labelledby={`${id}-t`}
      className="mx-auto flex w-full max-w-[460px] flex-col rounded-2xl border border-border bg-white bg-clip-padding text-sm text-foreground shadow-pop"
      onSubmit={wyslij}
    >
      {/* Ukryta nazwa użytkownika: menedżer haseł zapisze hasło główne pod osobnym wpisem, nie pod kontem */}
      <input type="text" autoComplete="username" value="Sejf rhytm (hasło główne)" readOnly hidden aria-hidden="true" tabIndex={-1} />
      <div className="px-6 pt-6 pb-4">
        <h2 id={`${id}-t`} className="m-0 text-lg leading-[1.3] font-semibold">
          Ustaw hasło główne sejfu
        </h2>
        <p className="m-0 mt-1 text-sm text-muted-foreground">
          Szyfruje hasła i notatki w przeglądarce. My go nie znamy i nie widzimy Twoich sekretów.
        </p>
      </div>

      <div className="flex flex-col gap-4 px-6 pb-5">
        {/* Ostrzeżenie (#fff7ed / #9a3412) przed polami */}
        <div className="flex items-start gap-2 rounded-md bg-[#fff7ed] px-3 py-2.5 text-[13px] leading-[1.45] text-[#9a3412]">
          <TriangleAlert aria-hidden="true" className="mt-px size-4 flex-none" />
          <span>
            Użyj innego hasła niż do konta. Zapomnianego hasła głównego <b>nie da się odzyskać</b>.
          </span>
        </div>
        <TextField
          label="Hasło główne"
          type="password"
          autoComplete="new-password"
          autoFocus
          value={haslo}
          onChange={(e) => setHaslo(e.target.value)}
          aria-describedby={`${id}-sila`}
        />
        {/* Miernik: 4 paski i podpis po prawej (80 px) */}
        <div id={`${id}-sila`} className="-mt-1 flex items-center gap-2">
          <div className="grid flex-1 grid-cols-4 gap-1">
            {[0, 1, 2, 3].map((i) => (
              <span
                key={i}
                data-segment=""
                className={cn("h-1 rounded-sm", i < sila ? kolorPaska : "bg-black/[.08]")}
              />
            ))}
          </div>
          <div aria-live="polite" className={cn("w-20 text-right text-xs", kolorTekstu)}>
            {ETYKIETY[sila]}
          </div>
        </div>
        <TextField
          label="Powtórz"
          type="password"
          autoComplete="new-password"
          value={powtorz}
          onChange={(e) => setPowtorz(e.target.value)}
          error={roznia ? "Hasła się różnią." : undefined}
        />
        <Checkbox
          checked={zgoda}
          onChange={setZgoda}
          label="Rozumiem, że zapomnianego hasła głównego nie da się odzyskać."
        />
        {blad && (
          <p role="alert" className="m-0 text-[13px] text-destructive-foreground">
            {blad}
          </p>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-end gap-2 rounded-b-[15px] border-t border-border bg-black/[.025] px-6 py-4">
        <Button variant="ghost" onClick={onCancel}>
          Anuluj
        </Button>
        <Button variant="primary" type="submit" disabled={!mozna}>
          Utwórz sejf
        </Button>
      </div>
    </form>
  );
}
