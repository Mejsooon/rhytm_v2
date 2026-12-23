"use client";

import { unstable_rethrow } from "next/navigation";
import { useRef, useState, type FormEvent } from "react";

import { useAuthScene } from "@/components/auth/auth-frame";
import { Alert, BACK, BackLabel, FieldError, Head, Submit, useCountdown } from "@/components/auth/parts";
import { codeScene } from "@/components/auth/scenes";
import { cn } from "@/lib/utils";

import { resendConfirmation, verifySignupCode } from "./actions";
import { ResendForm } from "./resend-form";

// How long the code is valid: otp_expiry in Supabase (shared with the reset link)
const VALID_S = 3600;

// The code from the e-mail: six squares under one invisible field, so pasting the whole code and the phone's suggestion
// work. The screen is the same when the address already has an account (then no code arrives).
export function CodeStep({ email, password, onBack }: { email: string; password: string; onBack: () => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [code, setCode] = useState("");
  const [error, setError] = useState<{ kind: "short" | "bad"; text: string } | null>(null);
  const [pending, setPending] = useState(false);
  const [timeLeft, restart] = useCountdown(VALID_S);
  const expired = timeLeft === 0;
  useAuthScene(codeScene({ code, error: error?.kind, expired }));

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (pending) return;
    if (code.length < 6) {
      setError({ kind: "short", text: "Wpisz wszystkie 6 cyfr." });
      input.current?.focus();
      return;
    }
    setPending(true);
    try {
      // Success ends with a redirect to "E-mail potwierdzony"
      const result = await verifySignupCode(email, code, password);
      if (result?.status === "error") setError({ kind: "bad", text: result.message ?? "" });
    } catch (e) {
      unstable_rethrow(e);
      setError({ kind: "bad", text: "Nie udało się sprawdzić kodu. Spróbuj ponownie." });
    }
    setPending(false);
    input.current?.focus();
  }

  return (
    <div className="flex flex-col gap-4">
      <Head name="kod z e-maila" meta="krok 2 z 3" title="Sprawdź skrzynkę">
        Wysłaliśmy 6-cyfrowy kod na <b className="break-all">{email}</b>. Kod działa godzinę.
      </Head>
      {expired && (
        <Alert tone="warn" title="Kod wygasł">
          Kody działają godzinę. Wyślij nowy, a poprzedni przestanie działać.
        </Alert>
      )}
      <form onSubmit={submit} className="flex flex-col gap-4">
        <div className="relative grid grid-cols-[repeat(3,1fr)_4px_repeat(3,1fr)] gap-2">
          <input
            ref={input}
            autoFocus
            inputMode="numeric"
            autoComplete="one-time-code"
            aria-label="Kod z e-maila"
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? "code-error" : undefined}
            disabled={expired}
            value={code}
            onChange={(e) => {
              setCode(e.target.value.replace(/\D/g, "").slice(0, 6));
              setError(null);
            }}
            className="peer absolute inset-0 z-[1] size-full cursor-text border-0 p-0 text-base opacity-0"
          />
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <span
              key={i}
              aria-hidden="true"
              className={cn(
                "grid h-[52px] place-items-center rounded-md border border-black/10 bg-white font-mono text-[22px] font-medium shadow-xs",
                i === 3 && "col-start-5",
                i === Math.min(5, code.length) && "peer-focus:border-[#3f7350] peer-focus:shadow-[0_0_0_3px_rgba(63,115,80,.15)]",
                error?.kind === "bad" && "border-[#d92d20] text-[#b42318]",
                expired && "bg-[#fafaf9] text-muted-foreground",
              )}
            >
              {code[i]}
            </span>
          ))}
        </div>
        {error && <FieldError id="code-error">{error.text}</FieldError>}
        {!expired && <Submit disabled={pending}>Potwierdź e-mail</Submit>}
      </form>
      <ResendForm
        key={expired ? "expired" : "valid"}
        big={expired ? "Wyślij nowy kod" : undefined}
        onResend={(token) => resendConfirmation(email, token)}
        onSent={() => {
          restart(VALID_S);
          setCode("");
          setError(null);
          // Right after expiry the field is still disabled, so the focus waits for the next render
          setTimeout(() => input.current?.focus());
        }}
      />
      <button type="button" onClick={onBack} className={BACK}>
        <BackLabel>Zmień adres e-mail</BackLabel>
      </button>
    </div>
  );
}
