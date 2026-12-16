"use client";

// Karta „Hasło do konta”. Konto tylko z Google dostaje zamiast okna link do ustawienia hasła.
import * as React from "react";
import { KeyRound } from "lucide-react";

import { TurnstileWidget } from "@/components/auth/turnstile-widget";
import { Button } from "@/components/ui/button";
import { changePassword, sendSetPasswordLink } from "./account-actions";
import { PasswordDialog } from "./password-dialog";
import { BTN_S, Foot, Row, Section } from "./section";

// Siła wg makiety: długość, wielkie i małe litery, cyfra, znak specjalny albo 16 znaków
export const accountPasswordStrength = (p: string) =>
  Number(p.length >= 10) + Number(/[A-Z]/.test(p) && /[a-z]/.test(p)) + Number(/\d/.test(p)) + Number(/[^A-Za-z0-9]/.test(p) || p.length >= 16);
const SILA = ["Słabe", "Słabe", "Średnie", "Dobre", "Silne"];
const OPIS = "Hasło do konta nie otwiera sejfu — sejf ma osobne hasło główne.";

export function PasswordCard({ hasPassword, email }: { hasPassword: boolean; email: string }) {
  const [okno, setOkno] = React.useState(false);
  // Next chowa opuszczoną trasę razem ze stanem, a okno leży nad trasą, więc przy wyjściu zamykamy je sami
  React.useLayoutEffect(() => () => setOkno(false), []);
  const [zmienione, setZmienione] = React.useState(false);
  // Wariant Google: wynik wysyłki linku
  const [link, setLink] = React.useState<{ ok: boolean; tekst: string } | null>(null);
  const [wysylam, setWysylam] = React.useState(false);
  // Token Turnstile jest jednorazowy: po każdej próbie widżet bierze nowy
  const [proby, setProby] = React.useState(0);

  if (!hasPassword) {
    const wyslijLink = async (token: string | null) => {
      setWysylam(true);
      setLink(null);
      try {
        const wynik = await sendSetPasswordLink(token);
        setLink(wynik.ok ? { ok: true, tekst: `Link wysłany na ${wynik.email}.` } : { ok: false, tekst: wynik.message });
      } catch {
        setLink({ ok: false, tekst: "Nie udało się wysłać linku. Spróbuj ponownie." });
      } finally {
        setWysylam(false);
        setProby((n) => n + 1);
      }
    };
    return (
      <Section testId="karta-haslo" nr="03" title="Hasło do konta" description={OPIS}>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const token = new FormData(e.currentTarget).get("cf-turnstile-response");
            if (!wysylam) void wyslijLink(typeof token === "string" ? token : null);
          }}
        >
          <Row title="Ustaw hasło do konta" description={`Logujesz się przez Google. Wyślemy link do ustawienia hasła na ${email}.`}>
            <Button type="submit" variant="outline" className={BTN_S} disabled={wysylam}>
              Wyślij link
            </Button>
          </Row>
          <div className="px-6 [&:not(:empty)]:pb-3">
            <TurnstileWidget resetKey={proby} />
          </div>
          {link && <Foot text={link.tekst} tone={link.ok ? "ok" : "bad"} />}
        </form>
      </Section>
    );
  }

  return (
    <Section testId="karta-haslo" nr="03" title="Hasło do konta" description={OPIS}>
      <Row title="Hasło" description={zmienione ? "Ostatnia zmiana: przed chwilą" : "Po zmianie wylogujemy inne urządzenia"}>
        <Button
          variant="outline"
          className={BTN_S}
          onClick={() => {
            setZmienione(false);
            setOkno(true);
          }}
        >
          <KeyRound aria-hidden="true" className="size-3.5" />
          Zmień hasło…
        </Button>
      </Row>
      <Foot
        text={zmienione ? "Hasło zmienione. Wylogowaliśmy inne urządzenia." : "min. 10 znaków · po zmianie wylogujemy inne urządzenia"}
        tone={zmienione ? "ok" : undefined}
      />
      {okno && (
        <PasswordDialog
          texts={{
            kk: ":: Konto · hasło",
            title: "Zmień hasło do konta",
            description: "Hasło do konta nie otwiera sejfu. Po zmianie wylogujemy Cię na innych urządzeniach.",
            current: "Obecne hasło",
            next: "Nowe hasło",
            repeat: "Powtórz nowe",
            submit: "Zmień hasło",
          }}
          min={10}
          strength={accountPasswordStrength}
          strengthLabels={SILA}
          onSubmit={async (current, next) => {
            const w = await changePassword({ current, next, repeat: next });
            return w.ok ? { ok: true } : { ok: false, message: w.message, current: /^Obecne hasło/.test(w.message) };
          }}
          onDone={() => {
            setOkno(false);
            setZmienione(true);
          }}
          onClose={() => setOkno(false)}
        />
      )}
    </Section>
  );
}
