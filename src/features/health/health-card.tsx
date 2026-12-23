"use client";

// Settings → Konto: the consent to health data, its withdrawal and return
import * as React from "react";
import { unstable_rethrow } from "next/navigation";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/controls";
import { deletionDate } from "@/features/settings/deletion-date";
import { BTN_DNG, BTN_S, Foot, Pill, Row, RowError, Section } from "@/features/settings/section";
import { setHealthConsent } from "./actions";
import { CONSENT_TEXT } from "./consent";

const SAVE_ERROR = "Nie udało się zapisać. Spróbuj ponownie.";

export function HealthCard({
  consent,
  decidedAt,
  waiting,
  timeZone,
}: {
  consent: boolean;
  decidedAt: string | null;
  // The data from before the withdrawal still waits for deletion
  waiting: boolean;
  timeZone: string;
}) {
  const [confirming, setConfirming] = React.useState(false);
  // The dialog lies above the route, and Next hides the route with its state
  React.useLayoutEffect(() => () => setConfirming(false), []);
  const [error, setError] = React.useState<string>();
  const [pending, startTransition] = React.useTransition();
  const day = (at: number) => new Intl.DateTimeFormat("pl-PL", { day: "2-digit", month: "2-digit", year: "numeric", timeZone }).format(new Date(at));
  const deletion = deletionDate(decidedAt ?? "");

  function save(on: boolean) {
    setError(undefined);
    startTransition(async () => {
      try {
        const result = await setHealthConsent(on);
        if (!result.ok) return setError(result.message);
        setConfirming(false);
        toast(on ? "Dane o zdrowiu włączone" : "Zgoda cofnięta. Dane o zdrowiu ukryte.");
      } catch (e) {
        unstable_rethrow(e);
        setError(SAVE_ERROR);
      }
    });
  }

  return (
    <Section
      testId="health-card"
      nr="06"
      title="Dane o zdrowiu"
      description="Sen, treningi, posiłki, waga i wzrost. Zapisujemy je tylko za Twoją zgodą."
      meta={<Pill tone={consent ? "ok" : "gray"}>{consent ? "Zgoda udzielona" : "Bez zgody"}</Pill>}
    >
      <p className="m-0 border-t border-black/[.07] px-6 py-4 text-[13.5px] leading-5 text-[#3f3f46]">{CONSENT_TEXT}</p>
      {!consent && waiting && deletion !== null && (
        <Row title={`Wcześniejsze zapisy skasujemy ${day(deletion)}`} description="Włącz zgodę przed tym dniem, a wrócą na swoje miejsce. Są też w eksporcie danych." />
      )}
      <Foot text={decidedAt && !Number.isNaN(Date.parse(decidedAt)) ? `${consent ? "zgoda" : "wyłączone"} od ${day(Date.parse(decidedAt))}` : ""}>
        {consent ? (
          <Button
            variant="outline"
            className={BTN_DNG}
            onClick={() => {
              setError(undefined);
              setConfirming(true);
            }}
          >
            Cofnij zgodę…
          </Button>
        ) : (
          <Button variant="outline" className={BTN_S} disabled={pending} onClick={() => save(true)}>
            Włącz
          </Button>
        )}
      </Foot>
      <RowError>{!confirming && error}</RowError>
      <ConfirmDialog
        open={confirming}
        onOpenChange={setConfirming}
        title="Cofnąć zgodę na dane o zdrowiu?"
        description="Sport, sen, Odżywianie, waga i wzrost znikną od razu, a po 30 dniach skasujemy je na stałe. Do tego czasu możesz je pobrać w eksporcie danych albo włączyć zgodę i wrócą. Asystent przestanie korzystać z pamięci. Rozmowy z nim zostają, usuniesz je osobno."
        error={error}
        pending={pending}
        confirmLabel="Cofnij zgodę"
        onConfirm={() => save(false)}
      />
    </Section>
  );
}
