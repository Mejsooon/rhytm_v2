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

// Jeden formularz dla web i telefonu. Kolejność bloków: `order-*` (web) i `max-[799px]:order-*` (telefon);
// teksty różniące się wariantem to dwa <span> ukrywane klasami breakpointu.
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
    // Kontener: grupa karty (na telefonie `m-auth-card`, CMLogin) i stopka „Nie masz konta?” poza kartą.
    // W grupie kolejność bloków: `order-*` (web) i `max-[799px]:order-*` (telefon).
    // Google to osobny <form> obok formularza hasła, więc Enter w polach zawsze wysyła logowanie hasłem.
    <div className="flex flex-1 flex-col gap-4">
      <div className="flex flex-col gap-4 max-[799px]:m-auth-card max-[799px]:px-6 max-[799px]:py-6">
        {/* Tytuł: web „Zaloguj się do rhytm”, telefon „Witaj z powrotem” */}
        <div className="order-1 min-[800px]:mb-1 max-[799px]:mb-1">
          <h1 className="m-0 text-xl font-semibold tracking-[-0.015em]">
            <span className="max-[799px]:hidden">Zaloguj się do rhytm</span>
            <span className="min-[800px]:hidden">Witaj z powrotem</span>
          </h1>
          <p className="mt-1 mb-0 text-muted-foreground">
            <span className="max-[799px]:hidden">
              Wróć do swojego planu tygodnia.
            </span>
            <span className="min-[800px]:hidden">Zaloguj się do rhytm</span>
          </p>
        </div>

        {/* Google: na webie na górze, na telefonie pod „lub” */}
        <form action={signInWithGoogle} className="order-2 max-[799px]:order-7">
          <GoogleButton />
        </form>

        <OrSeparator
          label="lub e-mailem"
          className="order-3 max-[799px]:hidden"
        />
        <OrSeparator
          label="lub"
          className="order-3 min-[800px]:hidden max-[799px]:order-6"
        />

        <form
          action={formAction}
          noValidate
          onSubmit={sprawdzFormularz}
          className="order-4 flex flex-col gap-4 max-[799px]:order-2"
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
                className="text-muted-foreground underline hover:text-foreground max-[799px]:inline-flex max-[799px]:min-h-11 max-[799px]:items-center max-[799px]:no-underline"
              >
                Nie pamiętasz hasła?
              </Link>
            }
          />

          <TurnstileWidget resetKey={state} phoneStatus />

          <div className="flex flex-col gap-4">
            {blad && (
              <p
                id="login-err"
                role="alert"
                className="m-0 text-[13px] text-destructive-foreground min-[800px]:flex min-[800px]:items-start min-[800px]:gap-2.5 min-[800px]:rounded-[10px] min-[800px]:border min-[800px]:border-[#fecaca] min-[800px]:bg-[#fef2f2] min-[800px]:px-3 min-[800px]:py-2.5 min-[800px]:leading-[1.45] min-[800px]:text-[#991b1b]"
              >
                <CircleAlert
                  aria-hidden="true"
                  className="mt-px size-4 flex-none max-[799px]:hidden"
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

      {/* Stopka: web w treści karty, telefon pod kartą (z celem 44 px przez py-3) */}
      <p className="m-0 text-center text-sm text-muted-foreground max-[799px]:mt-auto">
        <span className="max-[799px]:hidden">
          Nie masz konta?{" "}
          <Link
            href="/rejestracja"
            className="font-medium text-foreground underline"
          >
            Zarejestruj się
          </Link>
        </span>
        <span className="min-[800px]:hidden">
          Nie masz konta?{" "}
          <Link
            href="/rejestracja"
            className="inline-flex min-h-11 items-center font-medium text-foreground no-underline"
          >
            Załóż konto
          </Link>
        </span>
      </p>
    </div>
  );
}
