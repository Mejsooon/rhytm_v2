"use client";

import { Lock } from "lucide-react";
import { useActionState, useState, type FormEvent } from "react";

import { useAuthScene } from "@/components/auth/auth-frame";
import { FreshOnReturn } from "@/components/auth/fresh-on-return";
import { Alert, Head, ResetProgress, StrengthBar, Submit } from "@/components/auth/parts";
import { PasswordInput } from "@/components/auth/password-input";
import { newPasswordScene } from "@/components/auth/scenes";
import { checkPasswordRules, withoutEmailName } from "@/lib/auth/password-rules";

import { updatePassword, type AuthFormState } from "./actions";

const INITIAL: AuthFormState = { status: "idle" };

export function NewPasswordForm({ email }: { email: string }) {
  return <FreshOnReturn>{() => <NewPasswordFields email={email} />}</FreshOnReturn>;
}

function NewPasswordFields({ email }: { email: string }) {
  const [state, formAction, pending] = useActionState(updatePassword, INITIAL);
  const [password, setPassword] = useState("");
  const [repeated, setRepeated] = useState("");
  const [tried, setTried] = useState(false);
  const rules = checkPasswordRules(password);
  const withoutName = withoutEmailName(password, email);
  const matches = repeated !== "" && repeated === password;
  const passwordOk = rules.minLength && rules.lettersAndDigits && withoutName;
  useAuthScene(newPasswordScene([rules.minLength, rules.lettersAndDigits, withoutName, matches]));

  function submit(e: FormEvent<HTMLFormElement>) {
    setTried(true);
    if (passwordOk && matches) return;
    e.preventDefault();
    e.currentTarget.querySelector<HTMLInputElement>(`input[name="${passwordOk ? "confirm" : "password"}"]`)?.focus();
  }

  return (
    <div className="flex flex-col gap-4">
      <ResetProgress step={3} />
      <Head name="reset hasła" meta="krok 3 z 3" title="Ustaw nowe hasło">
        Konto <b className="break-all">{email}</b>. Po zmianie wylogujemy Cię z pozostałych urządzeń.
      </Head>
      <form action={formAction} noValidate onSubmit={submit} className="flex flex-col gap-4">
        <PasswordInput
          name="password"
          label="Nowe hasło"
          autoComplete="new-password"
          placeholder="min. 10 znaków"
          value={password}
          onChange={setPassword}
          error={tried && !passwordOk ? "Co najmniej 10 znaków, litera i cyfra, bez nazwy z e-maila." : state.fieldErrors?.password}
        />
        <StrengthBar password={password} email={email} />
        <PasswordInput
          name="confirm"
          label="Powtórz hasło"
          autoComplete="new-password"
          value={repeated}
          onChange={setRepeated}
          error={tried && !matches ? "Hasła się różnią." : state.fieldErrors?.confirm}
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
