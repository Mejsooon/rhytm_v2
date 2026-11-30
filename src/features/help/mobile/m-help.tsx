"use client";

// „Pomoc i opinie” na telefonie (CMHelp): „Co nowego”, „Pierwsze kroki”, formularz i stopka.
// „Centrum pomocy” z makiety pomijamy, bo aplikacja nie ma artykułów. Akcje i nowości te same co w menu webu.
import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronRight } from "lucide-react";
import { toast } from "sonner";

import { Button, Card, FormDialog, Segment, StatusBadge } from "@/components/controls";
import { ModuleHeader } from "@/components/shell/module-header";
import { setFirstStepsHidden } from "@/features/today/actions";
import { firstStepsCount, sendFeedback } from "../actions";
import { przegladarka, type FeedbackKind } from "../feedback-dialog";
import { KLUCZ_NOWOSCI, NOWOSCI } from "../help-menu";
import { WERSJA } from "../version";

const ETYKIETY: Record<FeedbackKind, string> = { idea: "Twój pomysł", bug: "Co nie działa?", other: "Wiadomość" };
const WIERSZ = "m-row flex min-h-14 w-full cursor-pointer items-center gap-3 border-x-0 border-t-0 bg-transparent text-left text-sm text-foreground";

export function MHelp({ email }: { email: string }) {
  const router = useRouter();
  const [kroki, setKroki] = React.useState<number | null>(null);
  const [nowe, setNowe] = React.useState(false);
  const [okno, setOkno] = React.useState(false);
  const [kind, setKind] = React.useState<FeedbackKind>("idea");
  const [tekst, setTekst] = React.useState("");
  const [wysylanie, setWysylanie] = React.useState(false);
  const [wyslane, setWyslane] = React.useState(false);
  const wTrakcie = React.useRef(false);
  // Next 16 trzyma ekran w pamięci (Activity): po udanym wysłaniu wyjście czyści formularz
  const doWyczyszczenia = React.useRef(false);
  React.useLayoutEffect(
    () => () => {
      if (!doWyczyszczenia.current) return;
      doWyczyszczenia.current = false;
      setWyslane(false);
      setTekst("");
    },
    [],
  );

  React.useEffect(() => {
    try {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- magazyn przeglądarki jest znany dopiero po zamontowaniu
      setNowe(localStorage.getItem(KLUCZ_NOWOSCI) !== NOWOSCI[0].data);
    } catch {
      setNowe(false);
    }
    void firstStepsCount()
      .then(setKroki)
      .catch(() => setKroki(null));
  }, []);

  function otworzNowosci() {
    setOkno(true);
    setNowe(false);
    try {
      localStorage.setItem(KLUCZ_NOWOSCI, NOWOSCI[0].data);
    } catch {
      // Bez magazynu plakietka wróci przy następnym wejściu
    }
  }

  async function pierwszeKroki() {
    const wynik = await setFirstStepsHidden(false).catch(() => null);
    if (!wynik?.ok) toast.error("Nie udało się zapisać. Spróbuj ponownie.");
    router.push("/dzis");
    router.refresh();
  }

  async function wyslij() {
    if (wTrakcie.current) return;
    wTrakcie.current = true;
    setWysylanie(true);
    const wynik = await sendFeedback({
      kind,
      message: tekst,
      contact: true,
      context: { screen: "Pomoc i opinie", browser: przegladarka(navigator.userAgent), version: WERSJA },
    }).catch(() => null);
    wTrakcie.current = false;
    setWysylanie(false);
    // Przy błędzie treść zostaje w formularzu
    if (wynik?.ok) {
      doWyczyszczenia.current = true;
      setWyslane(true);
    }
    else toast.error(wynik?.message ?? "Nie udało się wysłać. Spróbuj ponownie.");
  }

  return (
    <div className="flex flex-1 flex-col">
      <ModuleHeader title="Pomoc i opinie" phoneOnly phoneCenterTitle phoneBack={{ href: "/ustawienia", label: "Wstecz" }} />
      <div className="mx-auto flex w-full max-w-[640px] flex-col gap-4 px-4 py-4">
        <Card className="py-1">
          <button type="button" className={WIERSZ} onClick={otworzNowosci}>
            <span className="min-w-0 flex-1">
              <span className="block font-medium">Co nowego</span>
              <span className="text-xs text-muted-foreground">Zmiany z ostatnich tygodni</span>
            </span>
            {nowe && <StatusBadge tone="blue">Nowe</StatusBadge>}
            <ChevronRight size={16} aria-hidden="true" className="text-faint-foreground" />
          </button>
          <button type="button" className={`${WIERSZ} border-b-0`} onClick={() => void pierwszeKroki()}>
            <span className="min-w-0 flex-1">
              <span className="block font-medium">Pierwsze kroki</span>
              {kroki !== null && <span className="text-xs text-muted-foreground tabular-nums">{`${kroki} / 6 zrobione`}</span>}
            </span>
            <ChevronRight size={16} aria-hidden="true" className="text-faint-foreground" />
          </button>
        </Card>

        <div className="px-2 text-xs font-medium text-muted-foreground">Napisz do nas</div>
        {wyslane ? (
          <div role="status" className="rounded-lg border border-success-border bg-success/[.04] px-3.5 py-3 text-sm">
            {`Dzięki, dostaliśmy to. Odpiszemy na ${email}.`}
          </div>
        ) : (
          <Card className="flex flex-col gap-3 p-4">
            <Segment
              ariaLabel="Rodzaj"
              value={kind}
              onChange={setKind}
              options={[
                { value: "idea", label: "Pomysł" },
                { value: "bug", label: "Błąd" },
                { value: "other", label: "Inne" },
              ]}
            />
            <label className="flex flex-col gap-1.5 text-sm font-medium">
              {ETYKIETY[kind]}
              <textarea
                rows={4}
                maxLength={4000}
                value={tekst}
                onChange={(e) => setTekst(e.target.value)}
                placeholder="Opisz, co się stało albo czego brakuje"
                className="box-border w-full rounded-md border border-field-border bg-white px-3 py-2.5 text-base font-normal outline-none focus-visible:shadow-focus"
              />
            </label>
            <span className="text-xs text-muted-foreground">Dołączymy ekran, model telefonu i wersję aplikacji.</span>
            <Button variant="primary" className="h-11 w-full" disabled={tekst.trim() === "" || wysylanie} onClick={() => void wyslij()}>
              Wyślij
            </Button>
          </Card>
        )}

        <p className="m-0 text-center text-xs text-muted-foreground tabular-nums">
          rhytm · wersja {WERSJA} ·{" "}
          <Link href="/regulamin" className="underline">
            Regulamin
          </Link>{" "}
          ·{" "}
          <Link href="/prywatnosc" className="underline">
            Prywatność
          </Link>
        </p>
      </div>

      {okno && (
        <FormDialog open onOpenChange={(o) => !o && setOkno(false)} title="Co nowego">
          <div className="pb-3">
            {NOWOSCI.map((n) => (
              <div key={n.data} className="border-t border-border-soft py-2.5 first:border-t-0">
                <div className="text-xs text-muted-foreground tabular-nums">{n.data}</div>
                <b className="font-medium">{n.tytul}</b>
                <p className="m-0 text-muted-foreground">{n.opis}</p>
              </div>
            ))}
          </div>
        </FormDialog>
      )}
    </div>
  );
}
