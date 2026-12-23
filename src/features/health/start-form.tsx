"use client";

// The screen every account passes once before the app: the age (required) and the consent to health data (voluntary)
import Link from "next/link";
import { unstable_rethrow } from "next/navigation";
import { useId, useState, useTransition } from "react";

import { useAuthScene } from "@/components/auth/auth-frame";
import { FieldError, Head, Submit } from "@/components/auth/parts";
import { startScene } from "@/components/auth/scenes";
import { Checkbox } from "@/components/ui/checkbox";
import { confirmStart } from "./actions";
import { CONSENT_TEXT } from "./consent";

const LINK = "text-[#2f5239] underline";
const NOTE = "m-0 pl-[26px] text-[12.5px] leading-[17px] text-[#52525b]";

export function StartForm({ isOnboarded }: { isOnboarded: boolean }) {
  const id = useId();
  const [age, setAge] = useState(false);
  const [health, setHealth] = useState(false);
  const [error, setError] = useState<{ field: "age" | "form"; text: string } | null>(null);
  const [pending, startTransition] = useTransition();
  useAuthScene(startScene(age, health));

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (pending) return;
    if (!age) {
      setError({ field: "age", text: "Potwierdź, że masz ukończone 16 lat." });
      document.getElementById(`${id}-age`)?.focus();
      return;
    }
    setError(null);
    startTransition(async () => {
      try {
        // Success ends with a redirect
        const result = await confirmStart({ isOldEnough: age, healthConsent: health });
        if (!result.ok) setError({ field: "form", text: result.message });
      } catch (e) {
        unstable_rethrow(e);
        setError({ field: "form", text: "Nie udało się zapisać. Spróbuj ponownie." });
      }
    });
  }

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-5">
      <Head name="konto" meta="wiek i zgoda" title="Zanim zaczniesz">
        Dwie krótkie sprawy. Pytamy o nie tylko raz.
      </Head>
      <div className="flex flex-col gap-1.5">
        <div className="flex items-start gap-2.5">
          <Checkbox
            id={`${id}-age`}
            className="mt-px"
            checked={age}
            aria-invalid={error?.field === "age" || undefined}
            aria-describedby={error?.field === "age" ? `${id}-age-error` : undefined}
            onCheckedChange={(v) => {
              setAge(v === true);
              setError(null);
            }}
          />
          <label htmlFor={`${id}-age`} className="text-[13px] leading-[18px]">
            Mam ukończone 16 lat
          </label>
        </div>
        {error?.field === "age" && <FieldError id={`${id}-age-error`}>{error.text}</FieldError>}
      </div>
      <div className="flex flex-col gap-1.5">
        <div className="flex items-start gap-2.5">
          <Checkbox
            id={`${id}-health`}
            className="mt-px"
            checked={health}
            aria-describedby={`${id}-health-note`}
            onCheckedChange={(v) => setHealth(v === true)}
          />
          <label htmlFor={`${id}-health`} className="text-[13px] leading-[18px]">
            {CONSENT_TEXT}
          </label>
        </div>
        <p id={`${id}-health-note`} className={NOTE}>
          Dobrowolnie. Bez zgody Sport, sen i Odżywianie są zamknięte, a reszta działa normalnie. Zgodę dasz albo cofniesz w każdej chwili w
          Ustawieniach, w zakładce Konto.
          {isOnboarded && " Jeśli jej nie zaznaczysz, zapisane już dane o zdrowiu znikną, a po 30 dniach skasujemy je na stałe."}
        </p>
      </div>
      {error?.field === "form" && <FieldError>{error.text}</FieldError>}
      <Submit disabled={pending}>Dalej</Submit>
      <p className="m-0 text-[12.5px] leading-[17px] text-[#52525b]">
        Co robimy z danymi, opisuje{" "}
        <Link href="/prywatnosc" className={LINK}>
          polityka prywatności
        </Link>
        .
      </p>
    </form>
  );
}
