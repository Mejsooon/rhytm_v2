"use client";

import { unstable_rethrow } from "next/navigation";
import { useRef, useState, type FormEvent } from "react";

import { useAuthScene } from "@/components/auth/auth-frame";
import { Alert, BACK, BackLabel, FieldError, Head, Submit, useCountdown } from "@/components/auth/parts";
import { codeScene } from "@/components/auth/scenes";
import { cn } from "@/lib/utils";

import { resendConfirmation, verifySignupCode } from "./actions";
import { ResendForm } from "./resend-form";

// Ważność kodu: otp_expiry w Supabase (wspólna z linkiem resetu)
const WAZNOSC_S = 3600;

// Kod z e-maila (CMRegisterCodeBoard): sześć kwadratów i jedno niewidoczne pole na wierzchu, więc działa wklejenie całego
// kodu i podpowiedź z telefonu. Ekran jest taki sam, gdy adres ma już konto (wtedy kod nie przyjdzie).
export function CodeStep({ email, onBack }: { email: string; onBack: () => void }) {
  const pole = useRef<HTMLInputElement>(null);
  const [kod, setKod] = useState("");
  const [blad, setBlad] = useState<{ rodzaj: "short" | "bad"; tekst: string } | null>(null);
  const [trwa, setTrwa] = useState(false);
  const [wazny, odNowa] = useCountdown(WAZNOSC_S);
  const wygasl = wazny === 0;
  useAuthScene(codeScene({ code: kod, error: blad?.rodzaj, expired: wygasl }));

  async function potwierdz(e: FormEvent) {
    e.preventDefault();
    if (trwa) return;
    if (kod.length < 6) {
      setBlad({ rodzaj: "short", tekst: "Wpisz wszystkie 6 cyfr." });
      pole.current?.focus();
      return;
    }
    setTrwa(true);
    try {
      // Sukces kończy się przekierowaniem na „E-mail potwierdzony”
      const wynik = await verifySignupCode(email, kod);
      if (wynik?.status === "error") setBlad({ rodzaj: "bad", tekst: wynik.message ?? "" });
    } catch (e) {
      unstable_rethrow(e);
      setBlad({ rodzaj: "bad", tekst: "Nie udało się sprawdzić kodu. Spróbuj ponownie." });
    }
    setTrwa(false);
    pole.current?.focus();
  }

  return (
    <div className="flex flex-col gap-4">
      <Head name="kod z e-maila" meta="krok 2 z 3" title="Sprawdź skrzynkę">
        Wysłaliśmy 6-cyfrowy kod na <b className="break-all">{email}</b>. Kod działa godzinę.
      </Head>
      {wygasl && (
        <Alert tone="warn" title="Kod wygasł">
          Kody działają godzinę. Wyślij nowy, a poprzedni przestanie działać.
        </Alert>
      )}
      <form onSubmit={potwierdz} className="flex flex-col gap-4">
        <div className="relative grid grid-cols-[repeat(3,1fr)_4px_repeat(3,1fr)] gap-2">
          <input
            ref={pole}
            autoFocus
            inputMode="numeric"
            autoComplete="one-time-code"
            aria-label="Kod z e-maila"
            aria-invalid={blad ? true : undefined}
            aria-describedby={blad ? "kod-blad" : undefined}
            disabled={wygasl}
            value={kod}
            onChange={(e) => {
              setKod(e.target.value.replace(/\D/g, "").slice(0, 6));
              setBlad(null);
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
                i === Math.min(5, kod.length) && "peer-focus:border-[#3f7350] peer-focus:shadow-[0_0_0_3px_rgba(63,115,80,.15)]",
                blad?.rodzaj === "bad" && "border-[#d92d20] text-[#b42318]",
                wygasl && "bg-[#fafaf9] text-muted-foreground",
              )}
            >
              {kod[i]}
            </span>
          ))}
        </div>
        {blad && <FieldError id="kod-blad">{blad.tekst}</FieldError>}
        {!wygasl && <Submit disabled={trwa}>Potwierdź e-mail</Submit>}
      </form>
      <ResendForm
        key={wygasl ? "wygasl" : "wazny"}
        big={wygasl ? "Wyślij nowy kod" : undefined}
        onResend={(token) => resendConfirmation(email, token)}
        onSent={() => {
          odNowa(WAZNOSC_S);
          setKod("");
          setBlad(null);
          // Po wygaśnięciu pole jest jeszcze wyłączone; fokus po przerysowaniu
          setTimeout(() => pole.current?.focus());
        }}
      />
      <button type="button" onClick={onBack} className={BACK}>
        <BackLabel>Zmień adres e-mail</BackLabel>
      </button>
    </div>
  );
}
