"use client";

import { CircleAlert } from "lucide-react";
import Link from "next/link";
import { useActionState, useState, type FormEvent } from "react";

import { GoogleButton } from "@/components/auth/google-button";
import { OrSeparator } from "@/components/auth/or-separator";
import { PasswordInput } from "@/components/auth/password-input";
import { TurnstileWidget } from "@/components/auth/turnstile-widget";
import { Button } from "@/components/controls/button";
import { TextField } from "@/components/controls/field";

import { signIn, signInWithGoogle, type AuthFormState } from "./actions";

const POCZATKOWY: AuthFormState = { status: "idle" };

// Formularz logowania; kolejność bloków ustawia `order-*`.
export function LoginForm({ oauthError = false }: { oauthError?: boolean }) {
  const [state, formAction, pending] = useActionState(signIn, POCZATKOWY);
  // E-mail trzymamy w stanie, bo React czyści pola formularza po wysłaniu akcji
  const [email, setEmail] = useState("");

  // Błąd sprawdzany po stronie klienta przed wysłaniem (NWLogin): e-mail albo puste hasło; serwer dalej waliduje po swojemu
  const [bladKlienta, setBladKlienta] = useState<{ pole: "email" | "haslo"; tekst: string }>();

  const blad =
    bladKlienta?.tekst ??
    (state.status === "error"
      ? state.message
      : oauthError
        ? "Nie udało się zalogować przez Google"
        : undefined);
  const zleDane =
    (state.status === "error" && state.fieldErrors?.haslo !== undefined) ||
    bladKlienta?.pole === "haslo";

  // Serwer przycina spacje wokół e-maila, więc sprawdzamy po trim. Przy błędzie nie wysyłamy akcji
  // (puste hasło też zatrzymujemy tu, żeby nie zużywać tokenu Turnstile) i przenosimy fokus na pierwsze złe pole.
  function sprawdzFormularz(e: FormEvent<HTMLFormElement>) {
    const adres = email.trim();
    const form = e.currentTarget;
    let blad: typeof bladKlienta;
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(adres)) {
      blad = {
        pole: "email",
        tekst: adres
          ? "To nie wygląda na adres e-mail. Sprawdź, czy ma @ i domenę."
          : "Wpisz adres e-mail, na który założyłeś konto.",
      };
    } else if (!new FormData(form).get("password")) {
      blad = { pole: "haslo", tekst: "Wpisz hasło." };
    }
    setBladKlienta(blad);
    if (!blad) return;
    e.preventDefault();
    form.querySelector<HTMLInputElement>(`input[name="${blad.pole === "email" ? "email" : "password"}"]`)?.focus();
  }

  return (
    // Kontener: grupa karty i stopka „Nie masz konta?” poza kartą; w grupie kolejność bloków `order-*`.
    // Google to osobny <form> obok formularza hasła, więc Enter w polach zawsze wysyła logowanie hasłem.
    <div className="flex flex-1 flex-col gap-4">
      <div className="flex flex-col gap-4">
        <div className="order-1 mb-1">
          <h1 className="m-0 text-xl font-semibold tracking-[-0.015em]">
            <span>Zaloguj się do rhytm</span>
          </h1>
          <p className="mt-1 mb-0 text-muted-foreground">
            <span>Wróć do swojego planu tygodnia.</span>
          </p>
        </div>

        {/* Google na górze */}
        <form action={signInWithGoogle} className="order-2">
          <GoogleButton />
        </form>

        <OrSeparator label="lub e-mailem" className="order-3" />

        <form
          action={formAction}
          noValidate
          onSubmit={sprawdzFormularz}
          className="order-4 flex flex-col gap-4"
        >
          <TextField
            label="E-mail"
            name="email"
            type="email"
            autoComplete="email"
            placeholder="ty@example.com"
            required
            aria-invalid={bladKlienta?.pole === "email" || undefined}
            aria-describedby={blad ? "login-err" : undefined}
            className="leading-[1.21]"
            value={email}
            onChange={(e) => {
              setEmail(e.target.value);
              setBladKlienta((b) => (b?.pole === "email" ? undefined : b));
            }}
          />

          <PasswordInput
            name="password"
            label="Hasło"
            autoComplete="current-password"
            invalid={zleDane}
            onChange={() => setBladKlienta((b) => (b?.pole === "haslo" ? undefined : b))}
            rightLink={
              <Link
                href="/reset-hasla"
                className="text-muted-foreground underline hover:text-foreground"
              >
                Nie pamiętasz hasła?
              </Link>
            }
          />

          <TurnstileWidget resetKey={state} />

          <div className="flex flex-col gap-4">
            {blad && (
              <p
                id="login-err"
                role="alert"
                className="m-0 text-[13px] flex items-start gap-2.5 rounded-[10px] border border-[#fecaca] bg-[#fef2f2] px-3 py-2.5 leading-[1.45] text-[#991b1b]"
              >
                <CircleAlert
                  aria-hidden="true"
                  className="mt-px size-4 flex-none"
                  strokeWidth={2}
                />
                <span>{blad}</span>
              </p>
            )}
            <Button
              type="submit"
              variant="primary"
              size="lg"
              disabled={pending}
              className="w-full leading-[1.21]"
            >
              Zaloguj się
            </Button>
          </div>
        </form>
      </div>

      {/* Stopka w treści karty */}
      <p className="m-0 text-center text-sm text-muted-foreground">
        <span>
          Nie masz konta?{" "}
          <Link
            href="/rejestracja"
            className="font-medium text-foreground underline"
          >
            Zarejestruj się
          </Link>
        </span>
      </p>
    </div>
  );
}
