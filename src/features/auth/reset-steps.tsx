"use client";

import Link from "next/link";
import { useActionState, useState } from "react";

import { useAuthScene } from "@/components/auth/auth-frame";
import { Alert, BACK, BackLabel, Field, Head, ResetProgress, Submit } from "@/components/auth/parts";
import { FreshOnReturn } from "@/components/auth/fresh-on-return";
import { resetScene } from "@/components/auth/scenes";
import { TurnstileWidget } from "@/components/auth/turnstile-widget";

import { requestPasswordReset, resendLink, type AuthFormState } from "./actions";
import { ResendForm } from "./resend-form";

const POCZATKOWY: AuthFormState = { status: "idle" };

const DoLogowania = () => (
  <Link href="/logowanie" className={BACK}>
    <BackLabel>Wróć do logowania</BackLabel>
  </Link>
);

// Kroki 1–2 resetu hasła (CMForgotBoard). Krok 3 to osobna strona /nowe-haslo.
export function ResetSteps() {
  return <FreshOnReturn>{() => <Kroki />}</FreshOnReturn>;
}

function Kroki() {
  const [state, formAction, pending] = useActionState(requestPasswordReset, POCZATKOWY);
  const [email, setEmail] = useState("");
  const wyslano = state.status === "success";
  useAuthScene(resetScene(wyslano));

  if (wyslano) {
    return (
      <div className="flex flex-col gap-4">
        <ResetProgress step={2} />
        <Head name="reset hasła" meta="krok 2 z 3" title="Sprawdź skrzynkę">
          Jeśli konto z tym adresem istnieje, wysłaliśmy link. Ten sam komunikat widzi każdy, więc nikt nie sprawdzi, czy masz konto.
        </Head>
        {/* Podgląd wiadomości, której szukać w skrzynce; sam link jest tylko w mailu */}
        <div className="flex flex-col gap-2 rounded-lg border border-black/[.07] bg-[#fafaf9] px-4 py-3.5 text-[13px] leading-[18px]">
          <div className="kk flex items-center justify-between">
            <b>rhytm</b>
            <span>teraz</span>
          </div>
          <b className="font-semibold">Ustaw nowe hasło w rhytm</b>
          <span className="text-[#52525b]">Ktoś (pewnie Ty) poprosił o reset hasła. Link wygasa po godzinie.</span>
        </div>
        <span className="kk text-center">Nie widzisz wiadomości? Zajrzyj do spamu.</span>
        <ResendForm onResend={(token) => resendLink("recovery", state.email ?? "", token)} />
        <DoLogowania />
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
        {/* Widżet jest zwykle pusty — razem z przyciskiem, żeby nie dodawał odstępu */}
        <div>
          <TurnstileWidget resetKey={state} />
          <Submit disabled={pending}>Wyślij link</Submit>
        </div>
      </form>
      <DoLogowania />
    </div>
  );
}
