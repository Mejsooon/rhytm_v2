"use client";

import { Clock, MailCheck } from "lucide-react";
import { useState, useTransition } from "react";

import { useAuthScene } from "@/components/auth/auth-frame";
import { Alert, Field, Head, HeadIcon, Submit } from "@/components/auth/parts";
import { expiredScene } from "@/components/auth/scenes";
import { TurnstileWidget } from "@/components/auth/turnstile-widget";

import { resendLink, type AuthFormState } from "./actions";

// The address is unknown here, so the screen asks for the e-mail. After sending, the text is always the same, so that
// it does not reveal whether the address has an account.
export function LinkExpired({ type }: { type: "signup" | "recovery" }) {
  const [email, setEmail] = useState("");
  const [pending, startTransition] = useTransition();
  const [result, setResult] = useState<AuthFormState>({ status: "idle" });
  const sent = result.status === "success";
  useAuthScene(expiredScene(sent));

  return (
    <div className="flex flex-col gap-4">
      <HeadIcon tone={sent ? "ok" : "warn"}>{sent ? <MailCheck aria-hidden="true" /> : <Clock aria-hidden="true" />}</HeadIcon>
      <Head
        name={type === "recovery" ? "reset hasła" : "potwierdzenie e-maila"}
        meta={sent ? "nowy link wysłany" : "link wygasł"}
        title={sent ? "Sprawdź skrzynkę" : "Link wygasł"}
      >
        {sent
          ? "Jeśli konto z tym adresem istnieje, wysłaliśmy nowy link."
          : "Ten link jest za stary albo został już użyty. Wyślemy nowy na Twój adres."}
      </Head>
      {!sent && (
        <>
          <Alert tone="warn" title="Link ważny godzinę">
            Nowy link unieważni poprzedni.
          </Alert>
          <form
            noValidate
            className="flex flex-col gap-4"
            onSubmit={(e) => {
              e.preventDefault();
              const token = new FormData(e.currentTarget).get("cf-turnstile-response");
              startTransition(async () => {
                setResult(
                  await resendLink(type, email, typeof token === "string" ? token : null).catch(
                    (): AuthFormState => ({ status: "error", message: "Nie udało się wysłać. Spróbuj ponownie." }),
                  ),
                );
              });
            }}
          >
            <Field
              label="E-mail"
              name="email"
              type="email"
              autoComplete="email"
              placeholder="ty@przyklad.pl"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              error={result.fieldErrors?.email}
            />
            {result.message && <Alert tone="bad">{result.message}</Alert>}
            <div>
              <TurnstileWidget resetKey={result} />
              <Submit hint={false} disabled={pending}>
                Wyślij nowy link
              </Submit>
            </div>
          </form>
        </>
      )}
    </div>
  );
}
