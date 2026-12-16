"use client";

import Link from "next/link";
import { startTransition, useActionState, useId, useLayoutEffect, useRef, useState, type FormEvent } from "react";

import { useAuthScene } from "@/components/auth/auth-frame";
import { GoogleButton } from "@/components/auth/google-button";
import { Alert, Field, FieldError, Head, LINK, Requirements, Separator, StrengthBar, Submit } from "@/components/auth/parts";
import { PasswordInput } from "@/components/auth/password-input";
import { registerScene } from "@/components/auth/scenes";
import { TurnstileWidget } from "@/components/auth/turnstile-widget";
import { Checkbox } from "@/components/ui/checkbox";
import { checkPasswordRules, withoutEmailName } from "@/lib/auth/password-rules";

import { signUp, type AuthFormState } from "./actions";
import { CodeStep } from "./code-step";

const POCZATKOWY: AuthFormState = { status: "idle" };

// Rejestracja w dwóch krokach: dane konta, potem kod z e-maila (CMRegisterBoard, CMRegisterCodeBoard)
export function RegisterForm() {
  const [wizyta, setWizyta] = useState(0);
  return <Formularz key={wizyta} onLeaveCode={() => setWizyta((n) => n + 1)} />;
}

// Wyjście z ekranu z kodem czyści rejestrację (Next trzyma ukrytą trasę ze stanem). Sam formularz zostaje wypełniony,
// żeby przeczytanie regulaminu niczego nie kasowało.
function Kod({ email, onBack, onLeave }: { email: string; onBack: () => void; onLeave: () => void }) {
  const wraca = useRef(false);
  const wyjdz = useRef(onLeave);
  useLayoutEffect(
    () => () => {
      if (!wraca.current) wyjdz.current();
    },
    [],
  );
  return (
    <CodeStep
      email={email}
      onBack={() => {
        wraca.current = true;
        onBack();
      }}
    />
  );
}

function Formularz({ onLeaveCode }: { onLeaveCode: () => void }) {
  const regulaminId = useId();
  const [state, formAction, pending] = useActionState(signUp, POCZATKOWY);
  const [email, setEmail] = useState("");
  const [haslo, setHaslo] = useState("");
  const [regulamin, setRegulamin] = useState(false);
  // Po pierwszej próbie wysłania błędy widać na bieżąco
  const [proba, setProba] = useState(false);
  // „Zmień adres e-mail” wraca do formularza z tego samego wyniku
  const [powrot, setPowrot] = useState<AuthFormState | null>(null);

  const adres = email.trim();
  const adresOk = /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(adres);
  const reguly = checkPasswordRules(haslo);
  const bezNazwy = withoutEmailName(haslo, adres);
  const hasloOk = reguly.minLength && reguly.lettersAndDigits && bezNazwy;

  if (state.status === "success" && powrot !== state) {
    return <Kod email={state.email ?? adres} onBack={() => setPowrot(state)} onLeave={onLeaveCode} />;
  }

  function sprawdz(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setProba(true);
    if (adresOk && hasloOk && regulamin) {
      if (pending) return;
      // Bez `action` na formularzu: po niej React resetuje pola, a Radix odznacza wtedy checkboxy.
    // method="post": klik przed hydratacją nie wstawi hasła do adresu
      const dane = new FormData(e.currentTarget);
      startTransition(() => formAction(dane));
      return;
    }
    const pole = !adresOk ? "email" : !hasloOk ? "password" : null;
    if (pole) e.currentTarget.querySelector<HTMLInputElement>(`input[name="${pole}"]`)?.focus();
    else document.getElementById(regulaminId)?.focus();
  }

  return (
    <div className="flex flex-col gap-4">
      <Scena rows={[adresOk, reguly.minLength, reguly.lettersAndDigits, regulamin]} />
      <Head name="nowe konto" meta="plan free · bez karty" title="Załóż konto">
        Konfiguracja zajmie około 2 minut.
      </Head>
      <GoogleButton />
      <Separator>albo e-mailem</Separator>

      <form method="post" noValidate onSubmit={sprawdz} className="flex flex-col gap-4">
        <Field
          label="E-mail"
          name="email"
          type="email"
          autoComplete="email"
          placeholder="ty@przyklad.pl"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          error={proba && !adresOk ? (adres ? "To nie wygląda na adres e-mail." : "Wpisz adres e-mail.") : state.fieldErrors?.email}
        />
        <PasswordInput
          name="password"
          label="Hasło"
          autoComplete="new-password"
          placeholder="min. 10 znaków"
          value={haslo}
          onChange={setHaslo}
          error={proba && !hasloOk ? "Hasło nie spełnia wymagań poniżej." : state.fieldErrors?.password}
        />
        <StrengthBar password={haslo} email={adres} />
        <Requirements
          items={[
            ["Co najmniej 10 znaków", reguly.minLength],
            ["Litera i cyfra", reguly.lettersAndDigits],
            ["Nie zawiera nazwy z e-maila", bezNazwy],
          ]}
        />
        <div className="flex flex-col gap-2">
          <div className="flex items-center gap-2.5">
            <Checkbox
              id={regulaminId}
              checked={regulamin}
              aria-invalid={proba && !regulamin ? true : undefined}
              aria-describedby={proba && !regulamin ? `${regulaminId}-blad` : undefined}
              onCheckedChange={(v) => setRegulamin(v === true)}
            />
            <label htmlFor={regulaminId} className="text-[13px] leading-[18px]">
              Akceptuję{" "}
              <Link href="/regulamin" className="text-[#2f5239] underline">
                regulamin
              </Link>{" "}
              i{" "}
              <Link href="/prywatnosc" className="text-[#2f5239] underline">
                politykę prywatności
              </Link>
            </label>
            {regulamin && <input type="hidden" name="tos" value="on" />}
          </div>
          {proba && !regulamin && <FieldError id={`${regulaminId}-blad`}>Zaakceptuj regulamin, żeby założyć konto.</FieldError>}
        </div>
        <TurnstileWidget status resetKey={state} />
        {state.status === "error" && state.message && <Alert tone="bad">{state.message}</Alert>}
        <Submit disabled={pending}>Utwórz konto</Submit>
      </form>

      <p className="m-0 text-[13px] text-[#52525b]">
        Masz już konto?{" "}
        <Link href="/logowanie" className={LINK}>
          Zaloguj się
        </Link>
      </p>
    </div>
  );
}

// Osobno, żeby w kroku z kodem scenę podawał tylko CodeStep
function Scena({ rows }: { rows: boolean[] }) {
  useAuthScene(registerScene(rows));
  return null;
}
