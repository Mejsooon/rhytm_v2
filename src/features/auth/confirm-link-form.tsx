"use client";

import { MailCheck } from "lucide-react";
import { useActionState, useState } from "react";

import { Alert, Head, HeadIcon, Submit } from "@/components/auth/parts";
import { PasswordInput } from "@/components/auth/password-input";
import { isSignupLink, type LinkType } from "@/lib/auth/link-types";
import { APP_NAME } from "@/lib/brand";

import { confirmLink, type AuthFormState } from "./actions";

const INITIAL: AuthFormState = { status: "idle" };

const TEXTS = {
  signup: {
    name: "potwierdzenie e-maila",
    title: "Potwierdź e-mail",
    text: `Wpisz hasło, którym będziesz logować się do ${APP_NAME}, i potwierdź adres.`,
    button: "Potwierdź e-mail",
  },
  recovery: {
    name: "reset hasła",
    title: "Reset hasła",
    text: "Kliknij przycisk, a na następnym ekranie ustawisz nowe hasło.",
    button: "Dalej",
  },
  email_change: {
    name: "zmiana adresu",
    title: "Zmiana adresu e-mail",
    text: "Potwierdzasz zmianę adresu konta opisaną w wiadomości. Jeśli to nie Ty o nią prosisz, nie klikaj przycisku i zmień hasło.",
    button: "Potwierdź zmianę",
  },
} as const;

export function ConfirmLinkForm({ tokenHash, type, signedInAs }: { tokenHash: string; type: LinkType; signedInAs: string | null }) {
  const [state, formAction, pending] = useActionState(confirmLink, INITIAL);
  const [password, setPassword] = useState("");
  const signup = isSignupLink(type);
  const texts = isSignupLink(type) ? TEXTS.signup : TEXTS[type];

  return (
    <div className="flex flex-col gap-4">
      <HeadIcon tone="ok">
        <MailCheck aria-hidden="true" />
      </HeadIcon>
      <Head name={texts.name} title={texts.title}>
        {texts.text}
      </Head>
      {signedInAs && type !== "email_change" && (
        <Alert tone="warn" title="Masz już otwarte konto">
          To {signedInAs}. Link może przełączyć Cię na inne konto, więc klikaj tylko wtedy, gdy to Ty o niego prosisz.
        </Alert>
      )}
      <form action={formAction} noValidate className="flex flex-col gap-4">
        <input type="hidden" name="token_hash" value={tokenHash} />
        <input type="hidden" name="type" value={type} />
        {signup && (
          <PasswordInput
            name="password"
            label="Hasło"
            autoComplete="new-password"
            placeholder="min. 10 znaków"
            value={password}
            onChange={setPassword}
            error={state.fieldErrors?.password}
          />
        )}
        {state.message && <Alert tone="bad">{state.message}</Alert>}
        <Submit hint={false} disabled={pending}>
          {texts.button}
        </Submit>
      </form>
    </div>
  );
}
