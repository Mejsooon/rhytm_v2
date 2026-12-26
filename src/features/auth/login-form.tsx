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
import { APP_NAME } from "@/lib/brand";
import { cn } from "@/lib/utils";

import { signIn, type AuthFormState } from "./actions";

const INITIAL: AuthFormState = { status: "idle" };
// The lock takes this many seconds (LOCK_S in lib/auth/login-attempts.ts, a server-only module)
const LOCK_S = 300;
const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
// How long the figure jumps before moving on to the app
const JUMP_MS = 600;

// `lockedFor`: seconds left of a lock set before entering the page (after coming back the number is out of date; the
// server reports a lock that still holds on the next attempt)
export function LoginForm({ oauthError = false, lockedFor = 0 }: { oauthError?: boolean; lockedFor?: number }) {
  return <FreshOnReturn>{(visit) => <SignInFields oauthError={oauthError && visit === 0} lockedFor={visit === 0 ? lockedFor : 0} />}</FreshOnReturn>;
}

function SignInFields({ oauthError, lockedFor }: { oauthError: boolean; lockedFor: number }) {
  const router = useRouter();
  const rememberId = useId();
  const [lockLeft, lock] = useCountdown(lockedFor);
  const [state, formAction, pending] = useActionState(async (prev: AuthFormState, formData: FormData) => {
    const result = await signIn(prev, formData);
    if (result.lockedFor) lock(result.lockedFor);
    return result;
  }, INITIAL);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [remember, setRemember] = useState(true);
  // Errors found before sending (they do not use up the Turnstile token); the server still validates on its own
  const [errors, setErrors] = useState<{ email?: string; password?: string }>({});
  const [verifying, setVerifying] = useState(true);
  // Typing in a field hides the result of the last attempt
  const [dismissed, setDismissed] = useState<AuthFormState | null>(null);

  const locked = lockLeft > 0;
  const succeeded = state.status === "success";
  const result = state.status === "error" && dismissed !== state && !locked ? state : null;
  const wrongCredentials = result?.fieldErrors?.password !== undefined;
  useAuthScene(loginScene({ emailOk: EMAIL.test(email.trim()), hasPassword: password !== "", error: wrongCredentials, left: lockLeft, total: LOCK_S, jump: succeeded }));

  // The session may have ended without the sign-out button; then this browser must not get the notifications any more
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    void navigator.serviceWorker
      .getRegistration("/")
      .then((registration) => registration?.pushManager?.getSubscription())
      .then((subscription) => subscription?.unsubscribe())
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!succeeded || !state.next) return;
    const destination = state.next;
    const t = setTimeout(() => router.replace(destination), JUMP_MS);
    return () => clearTimeout(t);
  }, [succeeded, state, router]);

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const address = email.trim();
    const found = {
      email: EMAIL.test(address) ? undefined : address ? "To nie wygląda na adres e-mail." : "Wpisz adres e-mail.",
      password: password ? undefined : "Wpisz hasło.",
    };
    setErrors(found);
    const field = found.email ? "email" : found.password ? "password" : null;
    if (field) {
      e.currentTarget.querySelector<HTMLInputElement>(`input[name="${field}"]`)?.focus();
      return;
    }
    if (pending || locked || succeeded) return;
    // No `action` on the form: React resets the fields after it, and Radix then unchecks the checkboxes. method="post":
    // a click before hydration does not put the password in the URL
    const formData = new FormData(e.currentTarget);
    startTransition(() => formAction(formData));
  }

  const attemptsLeft = result?.left;
  return (
    <div className="flex flex-col gap-4">
      <Head name="logowanie" title={`Zaloguj się do ${APP_NAME}`}>
        Wróć do swojego planu tygodnia.
      </Head>

      {locked && (
        <div role="alert" className="flex flex-col gap-3 rounded-lg border border-[#fecdca] p-4">
          <div className="flex items-center gap-3">
            <span className="grid size-9 flex-none place-items-center rounded-md bg-[#7a271a] text-[#fde68a]">
              <Lock aria-hidden="true" className="size-[18px]" />
            </span>
            <div className="flex flex-col gap-0.5">
              <span className="kk-12">:: logowanie · zablokowane</span>
              <b className="text-base leading-[22px] font-semibold">Za dużo nieudanych prób</b>
            </div>
          </div>
          <span className="text-[13px] leading-[18px] text-[#52525b]">Było 5 nieudanych prób w tej przeglądarce. Odczekaj albo ustaw nowe hasło.</span>
          {/* Screen readers do not announce every second */}
          <div role="timer" aria-live="off" className="flex items-baseline justify-between gap-3 rounded-md border border-black/[.07] bg-[#fafaf9] px-3 py-2.5">
            <span className="kk-12">Do odblokowania</span>
            <span className="font-mono text-[28px] leading-8 font-medium tracking-[-.02em] tabular-nums">{clock(lockLeft)}</span>
          </div>
          <span aria-hidden="true" className="block h-1 overflow-hidden rounded-[1px] bg-[rgba(180,35,24,.15)]">
            <span className="block h-full bg-[#b42318]" style={{ width: `${Math.min(100, (lockLeft / LOCK_S) * 100)}%` }} />
          </span>
          <Button asChild variant="outline" className={cn(BTN_WHITE, "h-8 text-[13.5px]")}>
            <Link href="/reset-hasla">Zresetuj hasło</Link>
          </Button>
        </div>
      )}
      {result?.message && (
        <Alert tone="bad" title={result.message}>
          {attemptsLeft !== undefined && `Po 5 nieudanych próbach zablokujemy logowanie na 5 minut. ${attemptsLeft === 1 ? "Została 1 próba." : `Zostały ${attemptsLeft} próby.`}`}
        </Alert>
      )}
      {oauthError && state.status === "idle" && !locked && <Alert tone="bad" title="Nie udało się zalogować przez Google" />}

      {!locked && (
        <>
          <GoogleButton remember={remember} />
          <Separator>albo e-mailem</Separator>
        </>
      )}

      <form method="post" noValidate onSubmit={submit} className="flex flex-col gap-4">
        <Field
          label="E-mail"
          name="email"
          type="email"
          autoComplete="email"
          placeholder="ty@przyklad.pl"
          value={email}
          onChange={(e) => {
            setEmail(e.target.value);
            setErrors((prev) => ({ ...prev, email: undefined }));
            setDismissed(state);
          }}
          error={errors.email}
        />
        <PasswordInput
          name="password"
          label="Hasło"
          autoComplete="current-password"
          placeholder="••••••••"
          value={password}
          onChange={(v) => {
            setPassword(v);
            setErrors((prev) => ({ ...prev, password: undefined }));
            setDismissed(state);
          }}
          error={errors.password ?? (wrongCredentials ? "Sprawdź hasło i adres e-mail." : undefined)}
          rightLink={
            <Link href="/reset-hasla" className={LINK}>
              Nie pamiętasz hasła?
            </Link>
          }
        />
        <div className="flex items-center gap-2.5">
          <Checkbox id={rememberId} checked={remember} onCheckedChange={(v) => setRemember(v === true)} />
          <label htmlFor={rememberId} className="cursor-pointer text-[13px] leading-[18px]">
            Nie wylogowuj mnie na tym urządzeniu
          </label>
          {remember && <input type="hidden" name="remember" value="on" />}
        </div>
        <TurnstileWidget status resetKey={state} onBusyChange={setVerifying} />
        <Submit disabled={pending || verifying || locked || succeeded}>Zaloguj się</Submit>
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
