"use client";

import Link from "next/link";
import { useActionState, useState } from "react";

import { useAuthScene } from "@/components/auth/auth-frame";
import { Alert, BACK, BackLabel, Field, Head, ResetProgress, Submit } from "@/components/auth/parts";
import { FreshOnReturn } from "@/components/auth/fresh-on-return";
import { resetScene } from "@/components/auth/scenes";
import { TurnstileWidget } from "@/components/auth/turnstile-widget";
import { APP_NAME } from "@/lib/brand";

import { requestPasswordReset, resendLink, type AuthFormState } from "./actions";
import { ResendForm } from "./resend-form";

const INITIAL: AuthFormState = { status: "idle" };

const BackToLogin = () => (
  <Link href="/logowanie" className={BACK}>
    <BackLabel>Wróć do logowania</BackLabel>
  </Link>
);

// Steps 1 and 2 of the password reset. Step 3 is a separate page, /nowe-haslo.
export function ResetSteps() {
  return <FreshOnReturn>{() => <Steps />}</FreshOnReturn>;
}

function Steps() {
  const [state, formAction, pending] = useActionState(requestPasswordReset, INITIAL);
  const [email, setEmail] = useState("");
  const sent = state.status === "success";
  useAuthScene(resetScene(sent, /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.trim())));

  if (sent) {
    return (
      <div className="flex flex-col gap-4">
        <ResetProgress step={2} />
        <Head name="reset hasła" meta="krok 2 z 3" title="Sprawdź skrzynkę">
          Jeśli konto z tym adresem istnieje, wysłaliśmy link. Ten sam komunikat widzi każdy, więc nikt nie sprawdzi, czy masz konto.
        </Head>
        {/* A preview of the message to look for in the inbox; the link itself is only in the e-mail */}
        <div className="flex flex-col gap-2 rounded-lg border border-black/[.07] bg-[#fafaf9] px-4 py-3.5 text-[13px] leading-[18px]">
          <div className="kk-12 flex items-center justify-between">
            <b>{APP_NAME}</b>
            <span>teraz</span>
          </div>
          <b className="font-semibold">Ustaw nowe hasło w {APP_NAME}</b>
          <span className="text-[#52525b]">Ktoś (pewnie Ty) poprosił o reset hasła. Link wygasa po godzinie.</span>
        </div>
        <span className="kk-12 text-center">Nie widzisz wiadomości? Zajrzyj do spamu.</span>
        <ResendForm onResend={(token) => resendLink("recovery", state.email ?? "", token)} />
        <BackToLogin />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <ResetProgress step={1} />
      <Head name="reset hasła" meta="krok 1 z 3" title="Nie pamiętasz hasła?">
        Podaj e-mail konta, a wyślemy link do ustawienia nowego hasła. Działa godzinę i tylko raz.
      </Head>
      <form action={formAction} noValidate className="flex flex-col gap-4">
        <Field
          label="E-mail"
          name="email"
          type="email"
          autoComplete="email"
          placeholder="ty@przyklad.pl"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          error={state.fieldErrors?.email}
        />
        {state.status === "error" && state.message && <Alert tone="bad">{state.message}</Alert>}
        {/* The widget is usually empty, so it shares a box with the button and adds no gap */}
        <div>
          <TurnstileWidget resetKey={state} />
          <Submit disabled={pending}>Wyślij link</Submit>
        </div>
      </form>
      <BackToLogin />
    </div>
  );
}
