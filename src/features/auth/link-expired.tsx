"use client";

import { Clock, MailCheck } from "lucide-react";
import { useState, useTransition } from "react";

import { useAuthScene } from "@/components/auth/auth-frame";
import { Alert, Field, Head, HeadIcon, Submit } from "@/components/auth/parts";
import { expiredScene } from "@/components/auth/scenes";
import { TurnstileWidget } from "@/components/auth/turnstile-widget";

import { resendLink, type AuthFormState } from "./actions";

// „Link wygasł” (CMEmailConfirmedBoard, stan wygasły). Adresu nie znamy, więc pytamy o e-mail.
// Po wysłaniu zawsze ten sam tekst — nie zdradzamy, czy adres ma konto.
export function LinkExpired({ type }: { type: "signup" | "recovery" }) {
  const [email, setEmail] = useState("");
  const [pending, startTransition] = useTransition();
  const [wynik, setWynik] = useState<AuthFormState>({ status: "idle" });
  const wyslano = wynik.status === "success";
  useAuthScene(expiredScene(wyslano));

  return (
    <div className="flex flex-col gap-4">
      <HeadIcon tone={wyslano ? "ok" : "warn"}>{wyslano ? <MailCheck aria-hidden="true" /> : <Clock aria-hidden="true" />}</HeadIcon>
      <Head
        name={type === "recovery" ? "reset hasła" : "potwierdzenie e-maila"}
        meta={wyslano ? "nowy link wysłany" : "link wygasł"}
        title={wyslano ? "Sprawdź skrzynkę" : "Link wygasł"}
      >
        {wyslano
          ? "Jeśli konto z tym adresem istnieje, wysłaliśmy nowy link."
          : "Ten link jest za stary albo został już użyty. Wyślemy nowy na Twój adres."}
      </Head>
      {!wyslano && (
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
                setWynik(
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
              error={wynik.fieldErrors?.email}
            />
            {wynik.message && <Alert tone="bad">{wynik.message}</Alert>}
            <div>
              <TurnstileWidget resetKey={wynik} />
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
