"use client";

// „Pytaj o hasło przy podglądzie”: hasło główne przed pokazaniem albo skopiowaniem sekretu.
// To bramka na ekranie (ktoś przy odblokowanym komputerze), nie dodatkowe szyfrowanie.
import { useId, useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ETYKIETA, FERR, FLD, POLE, SportDialog } from "@/features/sport/sport-dialog";
import { cn } from "@/lib/utils";
import type { Wynik } from "./vault-provider";

export function VaultConfirmDialog({ verify, onDone }: { verify: (password: string) => Promise<Wynik>; onDone: (ok: boolean) => void }) {
  const [haslo, setHaslo] = useState("");
  const [blad, setBlad] = useState<string | null>(null);
  const [trwa, setTrwa] = useState(false);
  const id = useId();

  return (
    <SportDialog
      narrow
      kk=":: sejf · potwierdzenie"
      title="Potwierdź hasłem głównym"
      description="To hasło główne sejfu, nie hasło do konta."
      // Anulować można także w trakcie sprawdzania
      pending={false}
      onClose={() => onDone(false)}
      actions={
        <Button type="submit" form={id} className="px-4" disabled={haslo === "" || trwa}>
          Potwierdź
        </Button>
      }
    >
      <form
        id={id}
        className={FLD}
        onSubmit={(e) => {
          e.preventDefault();
          if (haslo === "" || trwa) return;
          const wpisane = haslo;
          setHaslo("");
          setBlad(null);
          setTrwa(true);
          void verify(wpisane).then((wynik) => {
            setTrwa(false);
            if (wynik.ok) onDone(true);
            else setBlad(wynik.message);
          });
        }}
      >
        <input type="text" autoComplete="username" value="Sejf rhytm (hasło główne)" readOnly hidden aria-hidden="true" tabIndex={-1} />
        <label htmlFor={`${id}-haslo`} className={ETYKIETA}>
          Hasło główne
        </label>
        <Input
          id={`${id}-haslo`}
          type="password"
          autoComplete="current-password"
          value={haslo}
          aria-invalid={blad !== null}
          aria-describedby={`${id}-blad`}
          onChange={(e) => setHaslo(e.target.value)}
          className={cn(POLE, "font-sans")}
        />
        {blad && (
          <span id={`${id}-blad`} role="alert" className={FERR}>
            {blad}
          </span>
        )}
      </form>
    </SportDialog>
  );
}
