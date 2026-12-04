"use client";

import { useRouter } from "next/navigation";
import * as React from "react";
import { Dialog } from "radix-ui";
import { ChevronLeft } from "lucide-react";

import { Button, FormDialog, matchesWord, WordConfirm } from "@/components/controls";
import { rowsForm } from "@/features/pages/rows-label";
import { countSecrets } from "./actions";
import { useVault } from "./vault-provider";

// Okno resetu sejfu (CVaultReset.dc.html): ile sekretów zniknie, co zostaje i potwierdzenie słowem
// RESETUJ. Po udanym resecie zamyka się; status sejfu zmienia się wtedy na „brak”.
// Telefon (MNVaultReset, <800 px wg matchMedia przy otwarciu): pełny ekran „Reset sejfu” z „Wstecz”, bez sekcji klucza
// odzyskiwania (jeszcze go nie ma) — od razu karta z liczbą usuwanych sekretów i potwierdzeniem słowem USUŃ.
// Oba warianty liczą sekrety i resetują tą samą drogą.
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
  // Okno otwiera dopiero klik, więc serwer (bez window) zawsze renderuje wariant webu (zamknięty)
  const telefon = open && typeof window !== "undefined" && typeof window.matchMedia === "function" && window.matchMedia("(max-width: 799px)").matches;
  const zgodne = matchesWord(wpisane, telefon ? "USUŃ" : "RESETUJ");
  // Chroni przed podwójnym wysłaniem resetu
  const trwa = React.useRef(false);

  // Liczba sekretów jest pobierana przy każdym otwarciu; po zamknięciu stara wartość znika
  React.useEffect(() => {
    if (!open) return;
    let aktualne = true;
    void countSecrets()
      .then((res) => {
        if (aktualne) setLiczba(res.ok ? res.count : null);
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

  function wyczysc() {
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
  }

  if (telefon) {
    // Liczba to niepuste pola Sekret (hasła i np. notatki), więc „sekrety”, nie „hasła”: 1 sekret zostanie usunięty,
    // 2–4 sekrety zostaną usunięte, 0 i 5+ sekretów zostanie usuniętych
    const usuniete =
      liczba === null
        ? "Sekrety zostaną usunięte na zawsze."
        : forma === "one"
          ? `${liczba} sekret zostanie usunięty na zawsze.`
          : forma === "few"
            ? `${liczba} sekrety zostaną usunięte na zawsze.`
            : `${liczba} sekretów zostanie usuniętych na zawsze.`;
    return (
      <Dialog.Root open={open} onOpenChange={onOpenChange}>
        <Dialog.Portal>
          <Dialog.Content aria-describedby={undefined} className="fixed inset-0 z-50 flex flex-col bg-white text-[15px] text-foreground outline-none">
            <div className="relative flex h-[52px] flex-none items-center px-2">
              <Button variant="ghost" icon aria-label="Wstecz" onClick={() => onOpenChange(false)} className="rounded-xl">
                <ChevronLeft size={22} aria-hidden="true" />
              </Button>
              <Dialog.Title className="pointer-events-none absolute inset-x-[72px] m-0 truncate text-center text-base font-semibold">Reset sejfu</Dialog.Title>
            </div>
            <div className="flex min-h-0 flex-1 flex-col gap-[18px] overflow-y-auto px-4 pt-3 pb-10 [&>*]:flex-none">
              {/* Karta .mn-c w czerwieni: od razu wariant bez klucza */}
              <div className="flex flex-col gap-2.5 rounded-2xl border border-[#fecaca] bg-[#fffafa] px-4 py-3.5">
                <b className="text-[#991b1b]">Nie pamiętasz hasła głównego?</b>
                <span className="text-sm text-[#52525b]">
                  Możesz wyczyścić sejf i zacząć od nowa. <b>{usuniete}</b>
                </span>
                <WordConfirm
                  word="USUŃ"
                  label="Wpisz USUŃ, żeby potwierdzić"
                  labelClassName="text-xs font-normal text-[#6b6b73]"
                  confirmLabel="Wyczyść sejf"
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
                <Button variant="destructive" aria-disabled={!zgodne} onClick={wyczysc} className="h-[50px] w-full rounded-[14px] text-base font-semibold max-[799px]:h-[50px]">
                  Wyczyść sejf
                </Button>
              </div>
            </div>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    );
  }

  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      title="Zresetować sejf?"
      description="Tej operacji nie da się cofnąć."
      // Telefon (CMVaultReset): tytuł 20 px, opis pod tytułem, przyciski w dwóch równych kolumnach bez szarej stopki
      titleClassName="max-[799px]:text-xl"
      descriptionClassName="max-[799px]:block"
      phoneClose={false}
      footerClassName="max-[799px]:grid max-[799px]:grid-cols-2 max-[799px]:gap-2.5 max-[799px]:border-t-0 max-[799px]:bg-transparent max-[799px]:px-5 max-[799px]:pt-0"
      footer={
        <>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            Anuluj
          </Button>
          <Button
            variant="destructive"
            aria-disabled={!zgodne}
            onClick={wyczysc}
          >
            Zresetuj sejf
          </Button>
        </>
      }
    >
      {/* Jedna karta z dwoma wierszami: web (S2VaultReset) siatka 140 px | reszta, telefon (CMVaultReset) wiersze 48 px
          z etykietą po lewej i wartością po prawej */}
      <div className="grid grid-cols-[140px_1fr] gap-x-3 gap-y-2 rounded-md border border-black/[.08] p-3 text-sm max-[799px]:flex max-[799px]:flex-col max-[799px]:gap-0 max-[799px]:overflow-hidden max-[799px]:rounded-xl max-[799px]:border-border max-[799px]:px-0 max-[799px]:py-1">
        <div className="contents max-[799px]:flex max-[799px]:min-h-12 max-[799px]:items-center max-[799px]:gap-3 max-[799px]:px-4">
          <div className="text-[13px] text-muted-foreground max-[799px]:flex-1 max-[799px]:text-sm max-[799px]:text-foreground">
            Zostanie usunięte
          </div>
          <div className="font-medium text-destructive-foreground tabular-nums">
            {liczba === null ? "—" : `${liczba} ${odmiana}`}
          </div>
        </div>
        <div className="contents max-[799px]:flex max-[799px]:min-h-12 max-[799px]:items-center max-[799px]:gap-3 max-[799px]:px-4">
          <div className="text-[13px] text-muted-foreground max-[799px]:flex-1 max-[799px]:text-sm max-[799px]:text-foreground">
            Zostaje
          </div>
          <div className="max-[799px]:text-muted-foreground">serwisy, loginy, URL-e i kategorie</div>
        </div>
      </div>
      <p className="m-0 text-[13px] leading-normal text-muted-foreground max-[799px]:text-xs">
        Pola „Sekret” zostaną wyczyszczone, a potem ustawisz nowe hasło główne.
      </p>
      <WordConfirm
        word="RESETUJ"
        label="Wpisz RESETUJ, żeby potwierdzić"
        labelClassName="max-[799px]:text-destructive-foreground"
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
