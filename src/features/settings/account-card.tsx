"use client";

import * as React from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { FERR, FLD, LBL, INPUT } from "@/features/sport/sport-dialog";
import { cn } from "@/lib/utils";
import { requestEmailChange } from "./account-actions";
import { BTN_S, Pill, Row, Section } from "./section";

// The same pattern as in the mockup; the server does the exact validation
const EMAIL_PATTERN = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

export function AccountCard({
  email,
  newEmail,
  hasPassword,
  hasGoogle,
  emailConfirmed,
}: {
  email: string;
  newEmail: string | null;
  hasPassword: boolean;
  hasGoogle: boolean;
  emailConfirmed: boolean;
}) {
  const [editing, setEditing] = React.useState(false);
  const [address, setAddress] = React.useState("");
  const [tried, setTried] = React.useState(false);
  const [serverError, setServerError] = React.useState<string | null>(null);
  const [sending, setSending] = React.useState(false);
  // The address the link was sent to in this visit (before the server refreshes new_email)
  const [sentTo, setSentTo] = React.useState<string | null>(null);
  const id = React.useId();
  // The marker from the link leaves the address: the message stays until the page is left and does not return after a
  // refresh
  React.useEffect(() => {
    if (emailConfirmed) window.history.replaceState(null, "", window.location.pathname);
  }, [emailConfirmed]);

  const pendingEmail = sentTo ?? newEmail;
  const error = tried && !EMAIL_PATTERN.test(address.trim()) ? "To nie wygląda na adres e-mail." : serverError;

  let caption = "Zmiana wymaga potwierdzenia na nowym adresie";
  if (!hasPassword) caption = "Konto Google — adres zmienisz w Google";
  if (pendingEmail) caption = `Wysłaliśmy link na ${pendingEmail}. Adres zmieni się po kliknięciu w link.`;
  if (sentTo) caption = `Kliknij link w obu wiadomościach: na obecnym adresie i na ${sentTo}.`;

  async function submit() {
    setTried(true);
    setServerError(null);
    if (!EMAIL_PATTERN.test(address.trim())) return;
    setSending(true);
    try {
      const result = await requestEmailChange(address);
      if (result.ok) {
        setSentTo(address.trim().toLowerCase());
        close();
      } else {
        setServerError(result.message);
      }
    } catch {
      setServerError("Nie udało się wysłać linku. Spróbuj ponownie.");
    } finally {
      setSending(false);
    }
  }

  function close() {
    setEditing(false);
    setAddress("");
    setTried(false);
    setServerError(null);
  }

  return (
    <Section
      testId="email-card"
      nr="02"
      title="E-mail"
      description="Na ten adres logujesz się. Tu przychodzą też linki do zmiany hasła i adresu."
      meta={
        <Pill tone={pendingEmail ? "warn" : "ok"} dot>
          {pendingEmail ? "czeka na potwierdzenie" : "potwierdzony"}
        </Pill>
      }
    >
      <Row title={email} description={caption}>
        {hasPassword && !editing && (
          <Button variant="outline" className={BTN_S} onClick={() => setEditing(true)}>
            Zmień e-mail
          </Button>
        )}
      </Row>
      {emailConfirmed && (
        <p role="status" className="m-0 border-t border-black/[.07] px-6 py-2.5 text-[13px] text-[#2f5239]">
          {newEmail ? "Link potwierdzony. Kliknij jeszcze link na drugim adresie." : "Link potwierdzony."}
        </p>
      )}
      {editing && (
        <form
          className="flex flex-col gap-2.5 rounded-b-[12px] border-t border-black/[.07] bg-[#fcfcfb] px-6 py-4"
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            void submit();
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
              value={address}
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? `${id}-b` : undefined}
              onChange={(e) => {
                setAddress(e.target.value);
                setServerError(null);
              }}
              className={cn(INPUT, "w-full font-sans")}
            />
            {error && (
              <p id={`${id}-b`} role="alert" className={FERR}>
                {error}
              </p>
            )}
          </div>
          {hasGoogle && (
            <p className="m-0 text-[13px] text-[#52525b]">Po zmianie logowanie przez Google z obecnym adresem przestanie działać. Zalogujesz się nowym adresem i hasłem.</p>
          )}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" className={BTN_S} onClick={close}>
              Anuluj
            </Button>
            <Button type="submit" size="sm" className="text-[13.5px]" disabled={sending}>
              Wyślij link potwierdzający
            </Button>
          </div>
        </form>
      )}
    </Section>
  );
}
