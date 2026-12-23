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

const INITIAL: AuthFormState = { status: "idle" };

export function RegisterForm() {
  const [visit, setVisit] = useState(0);
  return <AccountFields key={visit} onLeaveCode={() => setVisit((n) => n + 1)} />;
}

// Leaving the code screen clears the registration (Next keeps the hidden route with its state). The form itself stays
// filled in, so that reading the terms does not erase it; only the password goes.
function CodeScreen({ email, password, onBack, onLeave }: { email: string; password: string; onBack: () => void; onLeave: () => void }) {
  const goingBack = useRef(false);
  const leave = useRef(onLeave);
  useLayoutEffect(
    () => () => {
      if (!goingBack.current) leave.current();
    },
    [],
  );
  return (
    <CodeStep
      email={email}
      password={password}
      onBack={() => {
        goingBack.current = true;
        onBack();
      }}
    />
  );
}

function AccountFields({ onLeaveCode }: { onLeaveCode: () => void }) {
  const termsId = useId();
  const [state, formAction, pending] = useActionState(signUp, INITIAL);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  useLayoutEffect(() => () => setPassword(""), []);
  const [terms, setTerms] = useState(false);
  // After the first attempt to send, errors show live
  const [tried, setTried] = useState(false);
  // "Zmień adres e-mail" returns to the form from the same result
  const [returnedFrom, setReturnedFrom] = useState<AuthFormState | null>(null);

  const address = email.trim();
  const addressOk = /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(address);
  const rules = checkPasswordRules(password);
  const withoutName = withoutEmailName(password, address);
  const passwordOk = rules.minLength && rules.lettersAndDigits && withoutName;

  if (state.status === "success" && returnedFrom !== state) {
    return <CodeScreen email={state.email ?? address} password={password} onBack={() => setReturnedFrom(state)} onLeave={onLeaveCode} />;
  }

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setTried(true);
    if (addressOk && passwordOk && terms) {
      if (pending) return;
      // No `action` on the form: React resets the fields after it, and Radix then unchecks the checkboxes.
      // method="post": a click before hydration does not put the password in the URL
      const formData = new FormData(e.currentTarget);
      startTransition(() => formAction(formData));
      return;
    }
    const field = !addressOk ? "email" : !passwordOk ? "password" : null;
    if (field) e.currentTarget.querySelector<HTMLInputElement>(`input[name="${field}"]`)?.focus();
    else document.getElementById(termsId)?.focus();
  }

  return (
    <div className="flex flex-col gap-4">
      <Scene rows={[addressOk, rules.minLength, rules.lettersAndDigits, terms]} />
      <Head name="nowe konto" meta="plan free · bez karty" title="Załóż konto">
        Konfiguracja zajmie około 2 minut.
      </Head>
      <GoogleButton />
      <Separator>albo e-mailem</Separator>

      <form method="post" noValidate onSubmit={submit} className="flex flex-col gap-4">
        <Field
          label="E-mail"
          name="email"
          type="email"
          autoComplete="email"
          placeholder="ty@przyklad.pl"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          error={tried && !addressOk ? (address ? "To nie wygląda na adres e-mail." : "Wpisz adres e-mail.") : state.fieldErrors?.email}
        />
        <PasswordInput
          name="password"
          label="Hasło"
          autoComplete="new-password"
          placeholder="min. 10 znaków"
          value={password}
          onChange={setPassword}
          error={tried && !passwordOk ? "Hasło nie spełnia wymagań poniżej." : state.fieldErrors?.password}
        />
        <StrengthBar password={password} email={address} />
        <Requirements
          items={[
            ["Co najmniej 10 znaków", rules.minLength],
            ["Litera i cyfra", rules.lettersAndDigits],
            ["Nie zawiera nazwy z e-maila", withoutName],
          ]}
        />
        <div className="flex flex-col gap-2">
          <div className="flex items-center gap-2.5">
            <Checkbox
              id={termsId}
              checked={terms}
              aria-invalid={tried && !terms ? true : undefined}
              aria-describedby={tried && !terms ? `${termsId}-error` : undefined}
              onCheckedChange={(v) => setTerms(v === true)}
            />
            <label htmlFor={termsId} className="text-[13px] leading-[18px]">
              Akceptuję{" "}
              <Link href="/regulamin" className="text-[#2f5239] underline">
                regulamin
              </Link>
            </label>
            {terms && <input type="hidden" name="tos" value="on" />}
          </div>
          {tried && !terms && <FieldError id={`${termsId}-error`}>Zaakceptuj regulamin, żeby założyć konto.</FieldError>}
          <p className="m-0 text-[12.5px] leading-[17px] text-[#52525b]">
            Co robimy z danymi, opisuje{" "}
            <Link href="/prywatnosc" className="text-[#2f5239] underline">
              polityka prywatności
            </Link>
            .
          </p>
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

// Separate, so that on the code step only CodeStep sets the scene
function Scene({ rows }: { rows: boolean[] }) {
  useAuthScene(registerScene(rows));
  return null;
}
