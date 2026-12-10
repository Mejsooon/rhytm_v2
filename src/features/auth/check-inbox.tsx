"use client";

import { Mail } from "lucide-react";
import { useEffect, useState, type FormEvent, type ReactNode } from "react";

import { TurnstileWidget } from "@/components/auth/turnstile-widget";
import { Button } from "@/components/controls/button";
import { cn } from "@/lib/utils";

import type { AuthFormState } from "./actions";

// Stan „Sprawdź skrzynkę”: ikona, tekst, „Wyślij ponownie” z odliczaniem.
// kind="signup" — CRegister.dc.html (koperta, tekst o potwierdzeniu);
// kind="reset" — CForgot.dc.html (własny tekst i slot `before`).
export function CheckInbox({
  onResend,
  cooldownSeconds = 60,
  kind = "signup",
  description,
  before,
}: {
  // Adres jest częścią kontraktu komponentu, ale makieta go nie pokazuje — nie renderujemy go
  email?: string;
  // Token Turnstile (niewidoczny widżet w formularzu „Wyślij ponownie”) — serwer wymaga go przy każdym wysłaniu.
  // Zwraca wynik akcji: przy błędzie pokazujemy komunikat, a licznik nie startuje od nowa.
  onResend: (turnstileToken: string | null) => Promise<AuthFormState>;
  cooldownSeconds?: number;
  kind?: "signup" | "reset";
  // Własny opis zamiast domyślnego tekstu o linku potwierdzającym
  description?: ReactNode;
  // Element między opisem a „Wyślij ponownie” (np. „Wróć do logowania”)
  before?: ReactNode;
}) {
  // Licznik startuje od razu — link właśnie wysłano
  const [pozostalo, setPozostalo] = useState(cooldownSeconds);

  useEffect(() => {
    if (pozostalo <= 0) return;
    const t = setTimeout(() => setPozostalo((s) => s - 1), 1000);
    return () => clearTimeout(t);
  }, [pozostalo]);

  // Token jednorazowy: po każdym wysłaniu widżet dostaje nowy resetKey
  const [odnowienia, setOdnowienia] = useState(0);
  // W trakcie wysyłania przycisk jest zablokowany (bez podwójnego żądania)
  const [wysylanie, setWysylanie] = useState(false);
  const [blad, setBlad] = useState<string | null>(null);

  async function ponownie(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (wysylanie) return;
    const token = new FormData(e.currentTarget).get("cf-turnstile-response");
    setWysylanie(true);
    setBlad(null);
    try {
      const wynik = await onResend(typeof token === "string" ? token : null);
      if (wynik.status === "success") {
        setPozostalo(cooldownSeconds);
      } else {
        setBlad(
          wynik.message ??
            wynik.fieldErrors?.email ??
            "Nie udało się wysłać. Spróbuj ponownie.",
        );
      }
    } catch {
      setBlad("Nie udało się wysłać. Spróbuj ponownie.");
    } finally {
      setWysylanie(false);
      setOdnowienia((n) => n + 1);
    }
  }

  const licznik = `${Math.floor(pozostalo / 60)}:${String(pozostalo % 60).padStart(2, "0")}`;
  const reset = kind === "reset";

  return (
    <div className={cn("flex flex-col items-center gap-3.5 text-center", reset && "gap-4")}>
      {/* Kafelek ikony 40 px (.empty-ic z makiet) */}
      <span className="flex size-10 items-center justify-center rounded-md border border-border bg-white text-muted-foreground shadow-xs">
        <Mail aria-hidden="true" className="size-5" strokeWidth={2} />
      </span>
      <h1 className="m-0 text-xl font-semibold">
        Sprawdź skrzynkę
      </h1>
      <p className="m-0 leading-normal text-muted-foreground">
        {description ??
          "Jeśli adres jest poprawny, wysłaliśmy na niego link potwierdzający. Link wygasa po 1 godzinie."}
      </p>
      {before}
      <form
        onSubmit={ponownie}
        className="flex flex-col items-center"
      >
        <TurnstileWidget resetKey={odnowienia} />
        <Button
          type="submit"
          disabled={pozostalo > 0 || wysylanie}
        >
          Wyślij ponownie
          {pozostalo > 0 && (
            <span className="tabular-nums text-muted-foreground">
              {licznik}
            </span>
          )}
        </Button>
        {blad && (
          <p role="alert" className="m-0 mt-2 text-[13px] text-destructive-foreground">
            {blad}
          </p>
        )}
      </form>
    </div>
  );
}
