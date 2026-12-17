"use client";

import { useState, type FormEvent } from "react";

import { clock, FieldError, LINK, Submit, useCountdown } from "@/components/auth/parts";
import { TurnstileWidget } from "@/components/auth/turnstile-widget";

import type { AuthFormState } from "./actions";

const SEND_ERROR = "Nie udało się wysłać. Spróbuj ponownie.";

// Sends the e-mail again: its own form with a Turnstile token and a 60 s wait. The first e-mail has just gone out, so
// the countdown starts at once; an error does not start it over. `big`: the main button with this text, without the
// wait.
export function ResendForm({
  onResend,
  onSent,
  big,
}: {
  onResend: (token: string | null) => Promise<AuthFormState>;
  onSent?: () => void;
  big?: string;
}) {
  const [wait, startWait] = useCountdown(big ? 0 : 60);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // The token works once: after every attempt the widget takes a new one
  const [attempts, setAttempts] = useState(0);

  async function resend(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (sending || wait > 0) return;
    const token = new FormData(e.currentTarget).get("cf-turnstile-response");
    setSending(true);
    setError(null);
    try {
      const result = await onResend(typeof token === "string" ? token : null);
      if (result.status === "success") {
        startWait(60);
        onSent?.();
      } else setError(result.message ?? result.fieldErrors?.email ?? SEND_ERROR);
    } catch {
      setError(SEND_ERROR);
    } finally {
      setSending(false);
      setAttempts((n) => n + 1);
    }
  }

  return (
    <form onSubmit={resend} className="flex flex-col">
      <TurnstileWidget resetKey={attempts} />
      {big ? (
        <Submit hint={false} disabled={sending}>
          {big}
        </Submit>
      ) : (
        <p className="m-0 text-[13px] text-[#52525b]">
          Nie dostałeś wiadomości?{" "}
          <button type="submit" disabled={wait > 0 || sending} className={`${LINK} tabular-nums`}>
            {wait > 0 ? `Wyślij ponownie za ${clock(wait)}` : "Wyślij ponownie"}
          </button>
        </p>
      )}
      {error && (
        <div className="mt-2">
          <FieldError>{error}</FieldError>
        </div>
      )}
    </form>
  );
}
