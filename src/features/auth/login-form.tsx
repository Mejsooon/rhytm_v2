"use client";

import { Lock } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { startTransition, useActionState, useEffect, useId, useState, type FormEvent } from "react";

import { useAuthScene } from "@/components/auth/auth-frame";
import { FreshOnReturn } from "@/components/auth/fresh-on-return";
import { GoogleButton } from "@/components/auth/google-button";
import { Alert, BTN_WHITE, clock, Field, Head, LINK, Separator, Submit, useCountdown } from "@/components/auth/parts";
import { PasswordInput } from "@/components/auth/password-input";
import { loginScene } from "@/components/auth/scenes";
import { TurnstileWidget } from "@/components/auth/turnstile-widget";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { cn } from "@/lib/utils";

import { signIn, type AuthFormState } from "./actions";

const POCZATKOWY: AuthFormState = { status: "idle" };
// Blokada trwa tyle sekund (LOCK_S w lib/auth/login-attempts.ts, moduł tylko serwerowy)
const BLOKADA_S = 300;
// Tyle trwa skok ludzika przed przejściem do aplikacji
const SKOK_MS = 600;

// `lockedFor`: ile sekund zostało z blokady ustawionej przed wejściem na stronę (przy powrocie ta liczba jest już stara;
// trwającą blokadę i tak odda serwer przy następnej próbie)
export function LoginForm({ oauthError = false, lockedFor = 0 }: { oauthError?: boolean; lockedFor?: number }) {
  return <FreshOnReturn>{(wizyta) => <Formularz oauthError={oauthError && wizyta === 0} lockedFor={wizyta === 0 ? lockedFor : 0} />}</FreshOnReturn>;
}

function Formularz({ oauthError, lockedFor }: { oauthError: boolean; lockedFor: number }) {
  const router = useRouter();
  const zapamietajId = useId();
  const [blokada, zablokuj] = useCountdown(lockedFor);
  const [state, formAction, pending] = useActionState(async (prev: AuthFormState, dane: FormData) => {
    const wynik = await signIn(prev, dane);
    if (wynik.lockedFor) zablokuj(wynik.lockedFor);
    return wynik;
  }, POCZATKOWY);
  const [email, setEmail] = useState("");
  const [haslo, setHaslo] = useState("");
  const [zapamietaj, setZapamietaj] = useState(true);
  // Błąd sprawdzany przed wysłaniem (nie zużywa tokenu Turnstile); serwer dalej waliduje po swojemu
  const [bledy, setBledy] = useState<{ email?: string; haslo?: string }>({});
  // Pisanie w polu chowa wynik ostatniej próby
  const [schowany, setSchowany] = useState<AuthFormState | null>(null);

  const zablokowane = blokada > 0;
  const sukces = state.status === "success";
  const wynik = state.status === "error" && schowany !== state && !zablokowane ? state : null;
  const zleDane = wynik?.fieldErrors?.haslo !== undefined;
  useAuthScene(loginScene({ error: zleDane, left: blokada, total: BLOKADA_S, jump: sukces }));

  useEffect(() => {
    if (!sukces || !state.next) return;
    const cel = state.next;
    const t = setTimeout(() => router.replace(cel), SKOK_MS);
    return () => clearTimeout(t);
  }, [sukces, state, router]);

  function sprawdz(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const adres = email.trim();
    const nowe = {
      email: /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(adres) ? undefined : adres ? "To nie wygląda na adres e-mail." : "Wpisz adres e-mail.",
      haslo: haslo ? undefined : "Wpisz hasło.",
    };
    setBledy(nowe);
    const pole = nowe.email ? "email" : nowe.haslo ? "password" : null;
    if (pole) {
      e.currentTarget.querySelector<HTMLInputElement>(`input[name="${pole}"]`)?.focus();
      return;
    }
    if (pending || zablokowane || sukces) return;
    // Bez `action` na formularzu: po niej React resetuje pola, a Radix odznacza wtedy checkboxy.
    // method="post": klik przed hydratacją nie wstawi hasła do adresu
    const dane = new FormData(e.currentTarget);
    startTransition(() => formAction(dane));
  }

  const zostalo = wynik?.left;
  return (
    <div className="flex flex-col gap-4">
      <Head name="logowanie" title="Zaloguj się do rhytm">
        Wróć do swojego planu tygodnia.
      </Head>

      {zablokowane && (
        <div role="alert" className="flex flex-col gap-3 rounded-lg border border-[#fecdca] p-4">
          <div className="flex items-center gap-3">
            <span className="grid size-9 flex-none place-items-center rounded-md bg-[#7a271a] text-[#fde68a]">
              <Lock aria-hidden="true" className="size-[18px]" />
            </span>
            <div className="flex flex-col gap-0.5">
              <span className="kk">:: logowanie · zablokowane</span>
              <b className="text-base leading-[22px] font-semibold">Za dużo nieudanych prób</b>
            </div>
          </div>
          <span className="text-[13px] leading-[18px] text-[#52525b]">Było 5 nieudanych prób w tej przeglądarce. Odczekaj albo ustaw nowe hasło.</span>
          {/* Bez ogłaszania każdej sekundy czytnikom ekranu */}
          <div role="timer" aria-live="off" className="flex items-baseline justify-between gap-3 rounded-md border border-black/[.07] bg-[#fafaf9] px-3 py-2.5">
            <span className="kk">Do odblokowania</span>
            <span className="font-mono text-[28px] leading-8 font-medium tracking-[-.02em] tabular-nums">{clock(blokada)}</span>
          </div>
          <span aria-hidden="true" className="block h-1 overflow-hidden rounded-[1px] bg-[rgba(180,35,24,.15)]">
            <span className="block h-full bg-[#b42318]" style={{ width: `${Math.min(100, (blokada / BLOKADA_S) * 100)}%` }} />
          </span>
          <Button asChild variant="outline" className={cn(BTN_WHITE, "h-8 text-[13.5px]")}>
            <Link href="/reset-hasla">Zresetuj hasło</Link>
          </Button>
        </div>
      )}
      {wynik?.message && (
        <Alert tone="bad" title={wynik.message}>
          {zostalo !== undefined && `Po 5 nieudanych próbach zablokujemy logowanie na 5 minut. ${zostalo === 1 ? "Została 1 próba." : `Zostały ${zostalo} próby.`}`}
        </Alert>
      )}
      {oauthError && state.status === "idle" && !zablokowane && <Alert tone="bad" title="Nie udało się zalogować przez Google" />}

      {!zablokowane && (
        <>
          <GoogleButton remember={zapamietaj} />
          <Separator>albo e-mailem</Separator>
        </>
      )}

      <form method="post" noValidate onSubmit={sprawdz} className="flex flex-col gap-4">
        <Field
          label="E-mail"
          name="email"
          type="email"
          autoComplete="email"
          placeholder="ty@przyklad.pl"
          value={email}
          onChange={(e) => {
            setEmail(e.target.value);
            setBledy((b) => ({ ...b, email: undefined }));
            setSchowany(state);
          }}
          error={bledy.email}
        />
        <PasswordInput
          name="password"
          label="Hasło"
          autoComplete="current-password"
          placeholder="••••••••"
          value={haslo}
          onChange={(v) => {
            setHaslo(v);
            setBledy((b) => ({ ...b, haslo: undefined }));
            setSchowany(state);
          }}
          error={bledy.haslo ?? (zleDane ? "Sprawdź hasło i adres e-mail." : undefined)}
          rightLink={
            <Link href="/reset-hasla" className={LINK}>
              Nie pamiętasz hasła?
            </Link>
          }
        />
        <div className="flex items-center gap-2.5">
          <Checkbox id={zapamietajId} checked={zapamietaj} onCheckedChange={(v) => setZapamietaj(v === true)} />
          <label htmlFor={zapamietajId} className="cursor-pointer text-[13px] leading-[18px]">
            Nie wylogowuj mnie na tym urządzeniu
          </label>
          {zapamietaj && <input type="hidden" name="remember" value="on" />}
        </div>
        <TurnstileWidget status resetKey={state} />
        <Submit disabled={pending || zablokowane || sukces}>Zaloguj się</Submit>
      </form>

      <p className="m-0 text-[13px] text-[#52525b]">
        Nie masz konta?{" "}
        <Link href="/rejestracja" className={LINK}>
          Zarejestruj się
        </Link>
      </p>
    </div>
  );
}
