"use client";

// The account password card. A Google-only account gets a link to set a password instead of the dialog.
import * as React from "react";
import { KeyRound } from "lucide-react";

import { TurnstileWidget } from "@/components/auth/turnstile-widget";
import { Button } from "@/components/ui/button";
import { changePassword, sendSetPasswordLink } from "./account-actions";
import { PasswordDialog } from "./password-dialog";
import { BTN_S, Foot, Row, Section } from "./section";

// Strength as in the mockup: length, upper and lower case, a digit, a special character or 16 characters
export const accountPasswordStrength = (p: string) =>
  Number(p.length >= 10) + Number(/[A-Z]/.test(p) && /[a-z]/.test(p)) + Number(/\d/.test(p)) + Number(/[^A-Za-z0-9]/.test(p) || p.length >= 16);
const STRENGTH_LABELS = ["Słabe", "Słabe", "Średnie", "Dobre", "Silne"];
const DESCRIPTION = "Hasło do konta nie otwiera sejfu — sejf ma osobne hasło główne.";

export function PasswordCard({ hasPassword, email }: { hasPassword: boolean; email: string }) {
  const [dialogOpen, setDialogOpen] = React.useState(false);
  // Next hides a left route with its state, and the dialog lies above the route, so it is closed here when the screen
  // is left
  React.useLayoutEffect(() => () => setDialogOpen(false), []);
  const [changed, setChanged] = React.useState(false);
  // The Google variant: the result of sending the link
  const [linkResult, setLinkResult] = React.useState<{ ok: boolean; text: string } | null>(null);
  const [sending, setSending] = React.useState(false);
  // The Turnstile token works once: after every attempt the widget takes a new one
  const [attempts, setAttempts] = React.useState(0);

  if (!hasPassword) {
    const sendLink = async (token: string | null) => {
      setSending(true);
      setLinkResult(null);
      try {
        const result = await sendSetPasswordLink(token);
        setLinkResult(result.ok ? { ok: true, text: `Link wysłany na ${result.email}.` } : { ok: false, text: result.message });
      } catch {
        setLinkResult({ ok: false, text: "Nie udało się wysłać linku. Spróbuj ponownie." });
      } finally {
        setSending(false);
        setAttempts((n) => n + 1);
      }
    };
    return (
      <Section testId="password-card" nr="03" title="Hasło do konta" description={DESCRIPTION}>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const token = new FormData(e.currentTarget).get("cf-turnstile-response");
            if (!sending) void sendLink(typeof token === "string" ? token : null);
          }}
        >
          <Row title="Ustaw hasło do konta" description={`Logujesz się przez Google. Wyślemy link do ustawienia hasła na ${email}.`}>
            <Button type="submit" variant="outline" className={BTN_S} disabled={sending}>
              Wyślij link
            </Button>
          </Row>
          <div className="px-6 [&:not(:empty)]:pb-3">
            <TurnstileWidget resetKey={attempts} />
          </div>
          {linkResult && <Foot text={linkResult.text} tone={linkResult.ok ? "ok" : "bad"} />}
        </form>
      </Section>
    );
  }

  return (
    <Section testId="password-card" nr="03" title="Hasło do konta" description={DESCRIPTION}>
      <Row title="Hasło" description={changed ? "Ostatnia zmiana: przed chwilą" : "Po zmianie wylogujemy inne urządzenia"}>
        <Button
          variant="outline"
          className={BTN_S}
          onClick={() => {
            setChanged(false);
            setDialogOpen(true);
          }}
        >
          <KeyRound aria-hidden="true" className="size-3.5" />
          Zmień hasło…
        </Button>
      </Row>
      <Foot
        text={changed ? "Hasło zmienione. Wylogowaliśmy inne urządzenia." : "min. 10 znaków · po zmianie wylogujemy inne urządzenia"}
        tone={changed ? "ok" : undefined}
      />
      {dialogOpen && (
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
          strengthLabels={STRENGTH_LABELS}
          onSubmit={async (current, next) => {
            const result = await changePassword({ current, next, repeat: next });
            return result.ok ? { ok: true } : { ok: false, message: result.message, current: /^Obecne hasło/.test(result.message) };
          }}
          onDone={() => {
            setDialogOpen(false);
            setChanged(true);
          }}
          onClose={() => setDialogOpen(false)}
        />
      )}
    </Section>
  );
}
