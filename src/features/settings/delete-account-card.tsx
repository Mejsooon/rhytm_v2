"use client";

// The delete account card: a three-stage timeline and a dialog confirmed with the word "USUŃ". The account can be
// restored for 30 days (decision C2).
import * as React from "react";
import { unstable_rethrow } from "next/navigation";

import { matchesWord } from "@/components/controls";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { FERR, FLD, LBL_12, INPUT, SportDialog } from "@/features/sport/sport-dialog";
import { cn } from "@/lib/utils";
import { requestAccountDeletion } from "./account-actions";
import { BTN_DNG, Foot, Section } from "./section";

const STAGES = [
  { when: "Od razu", note: "Konto wyłączone. Wylogujemy Cię wszędzie i usuniemy zdjęcie profilowe." },
  { when: "Przez 30 dni", note: "Zaloguj się, a konto wróci ze wszystkimi danymi." },
  { when: "Po 30 dniach", note: "Strony, sejf i dane modułów znikną na stałe." },
];

export function DeleteAccountCard() {
  const [dialogOpen, setDialogOpen] = React.useState(false);
  // The dialog lies above the route, and Next hides the route with its state, so it is closed here when the screen is
  // left
  React.useLayoutEffect(() => () => setDialogOpen(false), []);
  const [word, setWord] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);
  const [pending, startTransition] = React.useTransition();
  const id = React.useId();
  // As in the mockup: trimmed and upper case (" usuń " passes too)
  const matches = matchesWord(word, "USUŃ");

  function remove() {
    if (!matches || pending) return;
    setError(null);
    startTransition(async () => {
      try {
        // Success ends with a redirect to `/logowanie?konto=usuniete`
        const result = await requestAccountDeletion(word);
        if (result && !result.ok) setError(result.message);
      } catch (e) {
        // Next handles the redirect from the action; what is left here is a network error
        unstable_rethrow(e);
        setError("Nie udało się usunąć konta. Spróbuj ponownie.");
      }
    });
  }

  return (
    <Section testId="delete-account-card" nr="06" title="Usuń konto" description="Masz 30 dni na zmianę decyzji. Potem danych nie da się odzyskać.">
      <ol aria-label="Co się stanie po usunięciu konta" className="m-0 grid list-none grid-cols-3 gap-4 border-t border-black/[.07] px-6 py-5">
        {STAGES.map((e, i) => (
          <li
            key={e.when}
            className={cn(
              "relative flex min-w-0 flex-col gap-1 border-t-2 border-[#e4e4e7] pt-4 before:absolute before:-top-2 before:left-0 before:size-3.5 before:rounded-[2px] before:border-2 before:border-[#a1a1aa] before:bg-white before:content-['']",
              i === 0 && "border-[#b42318] before:border-[#b42318]",
            )}
          >
            <span className="kk-12">
              <b>{e.when}</b>
            </span>
            <span className="text-[12.5px] leading-[17px] text-muted-foreground">{e.note}</span>
          </li>
        ))}
      </ol>
      <Foot danger text="najpierw pobierz eksport danych, jeśli chcesz je zachować">
        <Button
          variant="outline"
          className={BTN_DNG}
          onClick={() => {
            setWord("");
            setError(null);
            setDialogOpen(true);
          }}
        >
          Usuń konto…
        </Button>
      </Foot>
      {dialogOpen && (
        <SportDialog
          kkClass="kk-12"
          kk=":: Konto · usunięcie"
          title="Usunąć konto?"
          description="Konto zostanie wyłączone od razu. Przez 30 dni możesz je przywrócić, logując się."
          narrow
          closable={false}
          pending={pending}
          onClose={() => setDialogOpen(false)}
          actions={
            <Button variant="destructive" className="bg-[#b42318] hover:bg-[#912018]" disabled={!matches || pending} onClick={remove}>
              Usuń konto
            </Button>
          }
        >
          <form
            className={FLD}
            onSubmit={(e) => {
              e.preventDefault();
              remove();
            }}
          >
            <label htmlFor={id} className={LBL_12}>
              Wpisz USUŃ, żeby potwierdzić
            </label>
            <Input
              id={id}
              autoComplete="off"
              value={word}
              aria-invalid={(word !== "" && !matches) || undefined}
              aria-describedby={error ? `${id}-b` : undefined}
              onChange={(e) => {
                setWord(e.target.value);
                setError(null);
              }}
              className={cn(INPUT, "w-full")}
            />
            {error && (
              <p id={`${id}-b`} role="alert" className={FERR}>
                {error}
              </p>
            )}
          </form>
        </SportDialog>
      )}
    </Section>
  );
}
