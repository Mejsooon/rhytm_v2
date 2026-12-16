"use client";

import { Lock } from "lucide-react";
import { useActionState, useState, type FormEvent } from "react";

import { useAuthScene } from "@/components/auth/auth-frame";
import { Alert, Head, ResetProgress, StrengthBar, Submit } from "@/components/auth/parts";
import { PasswordInput } from "@/components/auth/password-input";
import { newPasswordScene } from "@/components/auth/scenes";
import { checkPasswordRules, withoutEmailName } from "@/lib/auth/password-rules";

import { updatePassword, type AuthFormState } from "./actions";

const POCZATKOWY: AuthFormState = { status: "idle" };

// Krok 3 resetu hasła (CMForgotBoard): nowe hasło, powtórzenie i notka o sejfie
export function NewPasswordForm({ email }: { email: string }) {
  const [state, formAction, pending] = useActionState(updatePassword, POCZATKOWY);
  const [haslo, setHaslo] = useState("");
  const [powtorz, setPowtorz] = useState("");
  const [proba, setProba] = useState(false);
  const reguly = checkPasswordRules(haslo);
  const bezNazwy = withoutEmailName(haslo, email);
  const zgodne = powtorz !== "" && powtorz === haslo;
  const hasloOk = reguly.minLength && reguly.lettersAndDigits && bezNazwy;
  useAuthScene(newPasswordScene([reguly.minLength, reguly.lettersAndDigits, bezNazwy, zgodne]));

  function sprawdz(e: FormEvent<HTMLFormElement>) {
    setProba(true);
    if (hasloOk && zgodne) return;
    e.preventDefault();
    e.currentTarget.querySelector<HTMLInputElement>(`input[name="${hasloOk ? "confirm" : "password"}"]`)?.focus();
  }

  return (
    <div className="flex flex-col gap-4">
      <ResetProgress step={3} />
      <Head name="reset hasła" meta="krok 3 z 3" title="Ustaw nowe hasło">
        Po zmianie wylogujemy Cię z pozostałych urządzeń.
      </Head>
      <form action={formAction} noValidate onSubmit={sprawdz} className="flex flex-col gap-4">
        <PasswordInput
          name="password"
          label="Nowe hasło"
          autoComplete="new-password"
          placeholder="min. 10 znaków"
          value={haslo}
          onChange={setHaslo}
          error={proba && !hasloOk ? "Co najmniej 10 znaków, litera i cyfra, bez nazwy z e-maila." : state.fieldErrors?.password}
        />
        <StrengthBar password={haslo} email={email} />
        <PasswordInput
          name="confirm"
          label="Powtórz hasło"
          autoComplete="new-password"
          value={powtorz}
          onChange={setPowtorz}
          error={proba && !zgodne ? "Hasła się różnią." : state.fieldErrors?.confirm}
        />
        <Alert icon={<Lock aria-hidden="true" />} title="Sejf z hasłami bez zmian">
          Hasło do konta nie otwiera sejfu. Otworzysz go jak dotąd, swoim hasłem głównym.
        </Alert>
        {state.status === "error" && state.message && <Alert tone="bad">{state.message}</Alert>}
        <Submit hint={false} disabled={pending}>
          Zapisz i zaloguj się
        </Submit>
      </form>
    </div>
  );
}
