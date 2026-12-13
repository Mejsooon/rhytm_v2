"use client";

import { useRouter } from "next/navigation";
import * as React from "react";

import { Button, FormDialog, matchesWord, WordConfirm } from "@/components/controls";
import { rowsForm } from "@/features/pages/rows-label";
import { countSecrets } from "./actions";
import { useVault } from "./vault-provider";

// Okno resetu sejfu (CVaultReset.dc.html): ile sekretów zniknie, co zostaje i potwierdzenie słowem
// RESETUJ. Po udanym resecie zamyka się; status sejfu zmienia się wtedy na „brak”.
export function VaultResetDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { reset } = useVault();
  const router = useRouter();
  // Liczba niepustych sekretów (null — jeszcze nieznana lub błąd odczytu)
  const [liczba, setLiczba] = React.useState<number | null>(null);
  const [blad, setBlad] = React.useState<string | null>(null);
  // Wpisane słowo potwierdzenia (przycisk jest w stopce, więc stan trzymamy tutaj)
  const [wpisane, setWpisane] = React.useState("");
  const zgodne = matchesWord(wpisane, "RESETUJ");
  // Chroni przed podwójnym wysłaniem resetu
  const trwa = React.useRef(false);

  // Liczba sekretów jest pobierana przy każdym otwarciu; po zamknięciu stara wartość znika
  React.useEffect(() => {
    if (!open) return;
    let aktualne = true;
    void countSecrets()
      .then((res) => {
        if (aktualne) setLiczba(res.ok ? res.passwords + res.notes : null);
      })
      .catch(() => {
        if (aktualne) setLiczba(null);
      });
    return () => {
      aktualne = false;
      setLiczba(null);
      setBlad(null);
      setWpisane("");
    };
  }, [open]);

  const forma = liczba === null ? "many" : rowsForm(liczba);
  const odmiana = forma === "one" ? "sekret" : forma === "few" ? "sekrety" : "sekretów";

  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      title="Zresetować sejf?"
      description="Tej operacji nie da się cofnąć."
      footer={
        <>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            Anuluj
          </Button>
          <Button
            variant="destructive"
            aria-disabled={!zgodne}
            onClick={() => {
              if (!zgodne || trwa.current) return;
              trwa.current = true;
              setBlad(null);
              void reset().then((wynik) => {
                trwa.current = false;
                if (wynik.ok) {
                  onOpenChange(false);
                  // Dane strony z serwera są sprzed resetu (np. tabela Haseł bez wierszy dodanych w tej wizycie
                  // i ze starymi szyfrogramami); tabela montuje się od nowa po ustawieniu sejfu, więc odświeżamy je
                  router.refresh();
                } else setBlad(wynik.message);
              });
            }}
          >
            Zresetuj sejf
          </Button>
        </>
      }
    >
      {/* Jedna karta z dwoma wierszami: web (S2VaultReset) siatka 140 px | reszta, telefon (CMVaultReset) wiersze 48 px
          z etykietą po lewej i wartością po prawej */}
      <div className="grid grid-cols-[140px_1fr] gap-x-3 gap-y-2 rounded-md border border-black/[.08] p-3 text-sm">
        <div className="contents">
          <div className="text-[13px] text-muted-foreground">
            Zostanie usunięte
          </div>
          <div className="font-medium text-destructive-foreground tabular-nums">
            {liczba === null ? "—" : `${liczba} ${odmiana}`}
          </div>
        </div>
        <div className="contents">
          <div className="text-[13px] text-muted-foreground">
            Zostaje
          </div>
          <div>serwisy, loginy, URL-e i kategorie</div>
        </div>
      </div>
      <p className="m-0 text-[13px] leading-normal text-muted-foreground">
        Pola „Sekret” zostaną wyczyszczone, a potem ustawisz nowe hasło główne.
      </p>
      <WordConfirm
        word="RESETUJ"
        label="Wpisz RESETUJ, żeby potwierdzić"
        confirmLabel="Zresetuj sejf"
        destructive
        hideButton
        value={wpisane}
        onValueChange={setWpisane}
        onConfirm={() => {}}
      />
      {blad && (
        <p role="alert" className="m-0 text-[13px] text-destructive-foreground">
          {blad}
        </p>
      )}
    </FormDialog>
  );
}
