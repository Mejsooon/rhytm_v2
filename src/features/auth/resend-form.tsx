"use client";

import { useState, type FormEvent } from "react";

import { clock, FieldError, LINK, Submit, useCountdown } from "@/components/auth/parts";
import { TurnstileWidget } from "@/components/auth/turnstile-widget";

import type { AuthFormState } from "./actions";

const BLAD = "Nie udało się wysłać. Spróbuj ponownie.";

// Ponowna wysyłka maila: własny formularz z tokenem Turnstile i przerwą 60 s. Pierwszy mail właśnie poszedł, więc
// odliczanie startuje od razu; przy błędzie nie zaczyna się od nowa. `big`: główny przycisk z tym tekstem, bez przerwy.
export function ResendForm({
  onResend,
  onSent,
  big,
}: {
  onResend: (token: string | null) => Promise<AuthFormState>;
  onSent?: () => void;
  big?: string;
}) {
  const [przerwa, odlicz] = useCountdown(big ? 0 : 60);
  const [wysylanie, setWysylanie] = useState(false);
  const [blad, setBlad] = useState<string | null>(null);
  // Token jest jednorazowy: po każdej próbie widżet bierze nowy
  const [proby, setProby] = useState(0);

  async function ponownie(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (wysylanie || przerwa > 0) return;
    const token = new FormData(e.currentTarget).get("cf-turnstile-response");
    setWysylanie(true);
    setBlad(null);
    try {
      const wynik = await onResend(typeof token === "string" ? token : null);
      if (wynik.status === "success") {
        odlicz(60);
        onSent?.();
      } else setBlad(wynik.message ?? wynik.fieldErrors?.email ?? BLAD);
    } catch {
      setBlad(BLAD);
    } finally {
      setWysylanie(false);
      setProby((n) => n + 1);
    }
  }

  return (
    <form onSubmit={ponownie} className="flex flex-col">
      <TurnstileWidget resetKey={proby} />
      {big ? (
        <Submit hint={false} disabled={wysylanie}>
          {big}
        </Submit>
      ) : (
        <p className="m-0 text-[13px] text-[#52525b]">
          Nie dostałeś wiadomości?{" "}
          <button type="submit" disabled={przerwa > 0 || wysylanie} className={`${LINK} tabular-nums`}>
            {przerwa > 0 ? `Wyślij ponownie za ${clock(przerwa)}` : "Wyślij ponownie"}
          </button>
        </p>
      )}
      {blad && (
        <div className="mt-2">
          <FieldError>{blad}</FieldError>
        </div>
      )}
    </form>
  );
}
