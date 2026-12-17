"use client";

// Karta „E-mail” (Ustawienia → Konto i bezpieczeństwo): adres i zmiana przez link
import * as React from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { FERR, FLD, LBL, POLE } from "@/features/sport/sport-dialog";
import { cn } from "@/lib/utils";
import { requestEmailChange } from "./account-actions";
import { BTN_S, Pill, Row, Section } from "./section";

// Ten sam wzorzec co w makiecie; dokładną walidację robi serwer
const WZORZEC_EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

export function AccountCard({
  email,
  newEmail,
  hasPassword,
  emailConfirmed,
}: {
  email: string;
  newEmail: string | null;
  hasPassword: boolean;
  emailConfirmed: boolean;
}) {
  const [edytuje, setEdytuje] = React.useState(false);
  const [adres, setAdres] = React.useState("");
  const [probowal, setProbowal] = React.useState(false);
  const [bladSerwera, setBladSerwera] = React.useState<string | null>(null);
  const [wysylam, setWysylam] = React.useState(false);
  // Adres, na który wysłaliśmy link w tej wizycie (zanim serwer odświeży new_email)
  const [wyslanoNa, setWyslanoNa] = React.useState<string | null>(null);
  const id = React.useId();
  // Znacznik z linku znika z adresu: komunikat zostaje do wyjścia ze strony, a nie wraca po odświeżeniu
  React.useEffect(() => {
    if (emailConfirmed) window.history.replaceState(null, "", window.location.pathname);
  }, [emailConfirmed]);

  const oczekujacy = wyslanoNa ?? newEmail;
  const blad = probowal && !WZORZEC_EMAIL.test(adres.trim()) ? "To nie wygląda na adres e-mail." : bladSerwera;

  let podpis = "Zmiana wymaga potwierdzenia na nowym adresie";
  if (!hasPassword) podpis = "Konto Google — adres zmienisz w Google";
  if (oczekujacy) podpis = `Wysłaliśmy link na ${oczekujacy}. Adres zmieni się po kliknięciu w link.`;
  if (wyslanoNa) podpis = `Kliknij link w obu wiadomościach: na obecnym adresie i na ${wyslanoNa}.`;

  async function wyslij() {
    setProbowal(true);
    setBladSerwera(null);
    if (!WZORZEC_EMAIL.test(adres.trim())) return;
    setWysylam(true);
    try {
      const wynik = await requestEmailChange(adres);
      if (wynik.ok) {
        setWyslanoNa(adres.trim().toLowerCase());
        zamknij();
      } else {
        setBladSerwera(wynik.message);
      }
    } catch {
      setBladSerwera("Nie udało się wysłać linku. Spróbuj ponownie.");
    } finally {
      setWysylam(false);
    }
  }

  function zamknij() {
    setEdytuje(false);
    setAdres("");
    setProbowal(false);
    setBladSerwera(null);
  }

  return (
    <Section
      testId="karta-email"
      nr="02"
      title="E-mail"
      description="Na ten adres logujesz się. Tu przychodzą też linki do zmiany hasła i adresu."
      meta={
        <Pill tone={oczekujacy ? "warn" : "ok"} dot>
          {oczekujacy ? "czeka na potwierdzenie" : "potwierdzony"}
        </Pill>
      }
    >
      <Row title={email} description={podpis}>
        {hasPassword && !edytuje && (
          <Button variant="outline" className={BTN_S} onClick={() => setEdytuje(true)}>
            Zmień e-mail
          </Button>
        )}
      </Row>
      {emailConfirmed && (
        <p role="status" className="m-0 border-t border-black/[.07] px-6 py-2.5 text-[13px] text-[#2f5239]">
          {newEmail ? "Link potwierdzony. Kliknij jeszcze link na drugim adresie." : "Link potwierdzony."}
        </p>
      )}
      {edytuje && (
        <form
          className="flex flex-col gap-2.5 rounded-b-[12px] border-t border-black/[.07] bg-[#fcfcfb] px-6 py-4"
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            void wyslij();
          }}
        >
          <div className={FLD}>
            <label htmlFor={id} className={LBL}>
              Nowy e-mail
            </label>
            <Input
              id={id}
              autoFocus
              type="email"
              autoComplete="email"
              placeholder="np. jan@domena.pl"
              value={adres}
              aria-invalid={blad ? true : undefined}
              aria-describedby={blad ? `${id}-b` : undefined}
              onChange={(e) => {
                setAdres(e.target.value);
                setBladSerwera(null);
              }}
              className={cn(POLE, "w-full font-sans")}
            />
            {blad && (
              <p id={`${id}-b`} role="alert" className={FERR}>
                {blad}
              </p>
            )}
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" className={BTN_S} onClick={zamknij}>
              Anuluj
            </Button>
            <Button type="submit" size="sm" className="text-[13.5px]" disabled={wysylam}>
              Wyślij link potwierdzający
            </Button>
          </div>
        </form>
      )}
    </Section>
  );
}
