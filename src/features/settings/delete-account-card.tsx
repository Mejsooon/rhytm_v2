"use client";

// Karta „Usuń konto” (Ustawienia → Konto i bezpieczeństwo, NWSettingsAccount): czerwona ramka, oś trzech etapów,
// potwierdzenie słowem USUŃ. Teksty mówią o 30 dniach na przywrócenie zamiast trwałego usunięcia (decyzja C2).
// Oś, ikona i krótki opis tylko na webie; telefon zachowuje dotychczasowy dłuższy opis.
import * as React from "react";
import { unstable_rethrow } from "next/navigation";
import { Trash2 } from "lucide-react";

import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
  FIELD,
  Kbd,
  matchesWord,
} from "@/components/controls";
import { cn } from "@/lib/utils";
import { requestAccountDeletion } from "./account-actions";

// Etapy po usunięciu konta (NWSettingsAccount .dz-steps); ostatni z czerwoną kreską
const ETAPY = [
  {
    kiedy: "Od razu",
    tytul: "Konto wyłączone",
    opis: "Wylogujemy Cię wszędzie i usuniemy zdjęcie profilowe.",
  },
  {
    kiedy: "Przez 30 dni",
    tytul: "Możesz wrócić",
    opis: "Zaloguj się, a konto wróci z wszystkimi danymi.",
  },
  {
    kiedy: "Po 30 dniach",
    tytul: "Usunięcie na stałe",
    opis: "Strony, sejf i dane modułów znikną bez możliwości odzyskania.",
  },
];

// Stopka karty w czerwonym tonie (makieta: tło rgba(239,68,68,.04), linia rgba(239,68,68,.16))
const STOPKA = "border-destructive/[.16] bg-destructive/[.04] min-[800px]:!bg-destructive/[.04]";

export function DeleteAccountCard() {
  const [pyta, setPyta] = React.useState(false);
  const [slowo, setSlowo] = React.useState("");
  const [blad, setBlad] = React.useState<string | null>(null);
  const [trwa, startTransition] = React.useTransition();
  const poleId = React.useId();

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
        // Przekierowanie z akcji obsługuje Next — przepuszczamy je; tu zostaje błąd sieci
        unstable_rethrow(e);
        setBlad("Nie udało się usunąć konta. Spróbuj ponownie.");
      }
    });
  }

  return (
    <Card data-testid="karta-usun-konto" className="border-destructive/[.24]">
      <CardHeader className="pb-5 min-[800px]:gap-3">
        <div className="flex items-start gap-3">
          <span
            aria-hidden="true"
            className="grid size-8 flex-none place-items-center rounded-lg bg-[#fef2f2] text-[#b91c1c] max-[799px]:hidden"
          >
            <Trash2 size={16} />
          </span>
          <div>
            <CardTitle as="h2">Usuń konto</CardTitle>
            <CardDescription className="max-[799px]:hidden">
              Masz 30 dni na zmianę decyzji. Potem danych nie da się odzyskać.
            </CardDescription>
            <CardDescription className="min-[800px]:hidden">
              Konto zostanie wyłączone od razu i usunięte na stałe po 30 dniach —
              razem ze stronami, sejfem i danymi modułów. Do tego czasu możesz je
              przywrócić, logując się. Przed usunięciem pobierz eksport. Zdjęcie
              profilowe usuwamy od razu.
            </CardDescription>
          </div>
        </div>
      </CardHeader>
      <CardContent className="flex flex-col gap-3.5 max-[799px]:hidden">
        <ol
          aria-label="Co się stanie po usunięciu konta"
          className="m-0 grid list-none grid-cols-3 overflow-hidden rounded-xl border border-black/[.08] p-0 max-[900px]:grid-cols-1"
        >
          {ETAPY.map((e, i) => (
            <li
              key={e.kiedy}
              className={cn(
                "relative flex flex-col gap-1 px-4 py-3.5 before:absolute before:inset-x-0 before:top-0 before:h-[3px] before:content-['']",
                i === 0 ? "before:bg-[#18181b]" : i === 2 ? "before:bg-[#ef4444]" : "before:bg-[#e4e4e7]",
                i > 0 && "border-l border-black/[.07] max-[900px]:border-t max-[900px]:border-l-0",
              )}
            >
              <span
                className={cn(
                  "text-xs font-semibold tracking-[.03em] uppercase",
                  i === 2 ? "text-[#b91c1c]" : "text-[#6b6b73]",
                )}
              >
                {e.kiedy}
              </span>
              <b className="text-sm font-semibold">{e.tytul}</b>
              <span className="text-[13px] leading-[1.45] text-[#52525b]">{e.opis}</span>
            </li>
          ))}
        </ol>
        <p className="m-0 text-[13px] text-muted-foreground">
          Eksport danych pobierzesz wyżej, w sekcji „Eksport danych”.
        </p>
      </CardContent>
      {!pyta ? (
        <CardFooter className={cn("justify-end max-[799px]:flex-col max-[799px]:items-stretch", STOPKA)}>
          <Button
            variant="destructive"
            onClick={() => {
              setPyta(true);
              setSlowo("");
              setBlad(null);
            }}
          >
            Usuń konto
          </Button>
        </CardFooter>
      ) : (
        <CardFooter className={cn("items-end max-[799px]:flex-col max-[799px]:items-stretch", STOPKA)}>
          <div className="flex min-w-0 flex-[1_1_240px] flex-col gap-2 text-sm font-medium text-[#b91c1c]">
            <label htmlFor={poleId}>
              Wpisz{" "}
              <Kbd className="bg-white text-[#b91c1c] shadow-[inset_0_0_0_1px_rgba(239,68,68,.24)]">
                USUŃ
              </Kbd>
              , żeby potwierdzić
            </label>
            <input
              id={poleId}
              type="text"
              value={slowo}
              onChange={(e) => {
                setSlowo(e.target.value);
                setBlad(null);
              }}
              placeholder="USUŃ"
              autoComplete="off"
              autoFocus
              aria-describedby={blad ? `${poleId}-blad` : undefined}
              className={FIELD}
            />
            {blad && (
              <p
                id={`${poleId}-blad`}
                role="alert"
                className="m-0 text-xs font-normal text-destructive-foreground"
              >
                {blad}
              </p>
            )}
          </div>
          <span className="flex gap-2 max-[799px]:[&>*]:flex-1">
            <Button
              variant="ghost"
              onClick={() => {
                setPyta(false);
                setSlowo("");
                setBlad(null);
              }}
            >
              Anuluj
            </Button>
            <Button
              variant="destructive"
              aria-disabled={!zgodne || trwa}
              onClick={usun}
            >
              Usuń konto
            </Button>
          </span>
        </CardFooter>
      )}
    </Card>
  );
}
