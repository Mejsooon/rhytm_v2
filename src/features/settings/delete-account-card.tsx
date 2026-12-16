"use client";

// Karta „Usuń konto”: oś trzech etapów i okno z potwierdzeniem słowem USUŃ. Konto da się przywrócić przez 30 dni (decyzja C2).
import * as React from "react";
import { unstable_rethrow } from "next/navigation";

import { matchesWord } from "@/components/controls";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { FERR, FLD, LBL, POLE, SportDialog } from "@/features/sport/sport-dialog";
import { cn } from "@/lib/utils";
import { requestAccountDeletion } from "./account-actions";
import { BTN_DNG, Foot, Section } from "./section";

const ETAPY = [
  { kiedy: "Od razu", opis: "Konto wyłączone. Wylogujemy Cię wszędzie i usuniemy zdjęcie profilowe." },
  { kiedy: "Przez 30 dni", opis: "Zaloguj się, a konto wróci ze wszystkimi danymi." },
  { kiedy: "Po 30 dniach", opis: "Strony, sejf i dane modułów znikną na stałe." },
];

export function DeleteAccountCard() {
  const [okno, setOkno] = React.useState(false);
  // Okno leży nad trasą, a Next chowa trasę razem ze stanem, więc przy wyjściu zamykamy je sami
  React.useLayoutEffect(() => () => setOkno(false), []);
  const [slowo, setSlowo] = React.useState("");
  const [blad, setBlad] = React.useState<string | null>(null);
  const [trwa, startTransition] = React.useTransition();
  const id = React.useId();
  // Jak w makiecie: trim + wielkie litery („ usuń ” też przechodzi)
  const zgodne = matchesWord(slowo, "USUŃ");

  function usun() {
    if (!zgodne || trwa) return;
    setBlad(null);
    startTransition(async () => {
      try {
        // Sukces kończy się przekierowaniem na /logowanie?konto=usuniete
        const wynik = await requestAccountDeletion(slowo);
        if (wynik && !wynik.ok) setBlad(wynik.message);
      } catch (e) {
        // Przekierowanie z akcji obsługuje Next; tu zostaje błąd sieci
        unstable_rethrow(e);
        setBlad("Nie udało się usunąć konta. Spróbuj ponownie.");
      }
    });
  }

  return (
    <Section testId="karta-usun-konto" nr="06" title="Usuń konto" description="Masz 30 dni na zmianę decyzji. Potem danych nie da się odzyskać.">
      <ol aria-label="Co się stanie po usunięciu konta" className="m-0 grid list-none grid-cols-3 gap-4 border-t border-black/[.07] px-6 py-5">
        {ETAPY.map((e, i) => (
          <li
            key={e.kiedy}
            className={cn(
              "relative flex min-w-0 flex-col gap-1 border-t-2 border-[#e4e4e7] pt-4 before:absolute before:-top-2 before:left-0 before:size-3.5 before:rounded-[2px] before:border-2 before:border-[#a1a1aa] before:bg-white before:content-['']",
              i === 0 && "border-[#b42318] before:border-[#b42318]",
            )}
          >
            <span className="kk">
              <b>{e.kiedy}</b>
            </span>
            <span className="text-[12.5px] leading-[17px] text-muted-foreground">{e.opis}</span>
          </li>
        ))}
      </ol>
      <Foot danger text="najpierw pobierz eksport danych, jeśli chcesz je zachować">
        <Button
          variant="outline"
          className={BTN_DNG}
          onClick={() => {
            setSlowo("");
            setBlad(null);
            setOkno(true);
          }}
        >
          Usuń konto…
        </Button>
      </Foot>
      {okno && (
        <SportDialog
          kk=":: Konto · usunięcie"
          title="Usunąć konto?"
          description="Konto zostanie wyłączone od razu. Przez 30 dni możesz je przywrócić, logując się."
          narrow
          closable={false}
          pending={trwa}
          onClose={() => setOkno(false)}
          actions={
            <Button variant="destructive" className="bg-[#b42318] hover:bg-[#912018]" disabled={!zgodne || trwa} onClick={usun}>
              Usuń konto
            </Button>
          }
        >
          <form
            className={FLD}
            onSubmit={(e) => {
              e.preventDefault();
              usun();
            }}
          >
            <label htmlFor={id} className={LBL}>
              Wpisz USUŃ, żeby potwierdzić
            </label>
            <Input
              id={id}
              autoComplete="off"
              value={slowo}
              aria-invalid={(slowo !== "" && !zgodne) || undefined}
              aria-describedby={blad ? `${id}-b` : undefined}
              onChange={(e) => {
                setSlowo(e.target.value);
                setBlad(null);
              }}
              className={cn(POLE, "w-full")}
            />
            {blad && (
              <p id={`${id}-b`} role="alert" className={FERR}>
                {blad}
              </p>
            )}
          </form>
        </SportDialog>
      )}
    </Section>
  );
}
