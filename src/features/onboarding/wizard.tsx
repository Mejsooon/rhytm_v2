"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { usePathname } from "next/navigation";
import * as React from "react";

import { RhytmLogo } from "@/components/brand/rhytm-logo";
import { Button } from "@/components/controls";
import { signOut } from "@/features/auth/actions";
import { cn } from "@/lib/utils";
import { saveOnboardingStep } from "./actions";
import { LivePreview } from "./live-preview";
import { canContinue, STEP_NAMES, stepPayload, type OnboardingDraft, type Step } from "./model";
import { STEP_VIEWS } from "./step-views";

const KROKI = [1, 2, 3, 4, 5] as const;

// Krok z adresu /onboarding/N (null poza kreatorem)
function krokZAdresu(sciezka: string | null): Step | null {
  const m = sciezka?.match(/^\/onboarding\/([1-5])$/);
  return m ? (Number(m[1]) as Step) : null;
}

function Wyloguj({ className }: { className?: string }) {
  return (
    <form action={signOut}>
      <Button
        type="submit"
        variant="ghost"
        size="sm"
        className={cn("text-muted-foreground", className)}
      >
        Wyloguj
      </Button>
    </form>
  );
}

// Kreator onboardingu: nagłówek, pasek postępu, karta z treścią kroku, stopka i podgląd na żywo.
// `now` przychodzi z serwera (strona), żeby data w podglądzie była taka sama przy renderze i hydratacji.
// Kroki zmieniają się w przeglądarce (window.history.pushState, Next synchronizuje usePathname), a zapis kroku
// idzie w tle po kolei; serwer renderuje kreator tylko przy wejściu na adres albo odświeżeniu.
export function OnboardingWizard({
  step: krokSerwera,
  reached: doszedlSerwer,
  initialDraft,
  avatarUrl,
  now,
  userId,
  firstVisit = false,
}: {
  step: Step;
  // Najdalszy zapisany krok: do niego można skakać z nagłówka
  reached: Step;
  initialDraft: OnboardingDraft;
  avatarUrl: string | null;
  now: Date;
  userId: string;
  // true, gdy krok 1 nie był jeszcze zapisany (strefa z przeglądarki trafia wtedy do szkicu)
  firstVisit?: boolean;
}) {
  const sciezka = usePathname();
  const zAdresu = krokZAdresu(sciezka);
  const [step, setStep] = React.useState<Step>(krokSerwera);
  const [reached, setReached] = React.useState<Step>(doszedlSerwer);
  // Wstecz/Dalej w przeglądarce zmieniają adres: krok idzie za adresem
  const [ostatniAdres, setOstatniAdres] = React.useState(zAdresu);
  if (zAdresu !== ostatniAdres) {
    setOstatniAdres(zAdresu);
    if (zAdresu !== null && zAdresu !== step) setStep(zAdresu);
  }
  const [draft, setDraft] = React.useState(initialDraft);
  // Podgląd świeżo wgranego zdjęcia: lokalny object URL, zwalniany przy zmianie i odmontowaniu
  const [podglad, setPodglad] = React.useState<string | null>(null);
  const podgladRef = React.useRef<string | null>(null);
  React.useEffect(() => {
    return () => {
      if (podgladRef.current) URL.revokeObjectURL(podgladRef.current);
    };
  }, []);
  function ustawPodglad(plik: File) {
    if (podgladRef.current) URL.revokeObjectURL(podgladRef.current);
    const url = URL.createObjectURL(plik);
    podgladRef.current = url;
    setPodglad(url);
  }
  const widocznyAvatar = podglad ?? avatarUrl;
  // Stan „w trakcie zapisu” i błąd są przypisane do kroku, więc po przejściu dalej same wygasają
  const [pendingStep, setPendingStep] = React.useState<Step | null>(null);
  const [error, setError] = React.useState<{
    step: Step;
    message: string;
  } | null>(null);
  // Strażnik dla dwóch synchronicznych kliknięć (stan nie zdąży się zaktualizować)
  const wToku = React.useRef(false);

  const pending = pendingStep === step;
  const ostatni = step === 5;
  const blad = error?.step === step ? error.message : null;

  // Przejście do kroku bez serwera; treść wraca na górę
  const tresc = React.useRef<HTMLDivElement>(null);
  function idz(n: Step) {
    setStep(n);
    setReached((r) => (n > r ? n : r));
    window.history.pushState(null, "", `/onboarding/${n}`);
    tresc.current?.scrollTo?.({ top: 0 });
  }

  // Zapisy kroków 1–4 w tle, jeden po drugim (krok 2 musi być zapisany przed zakończeniem onboardingu).
  // Wartość łańcucha: czy wszystkie dotychczasowe zapisy się udały. Po błędzie kolejne zapisy czekają,
  // a użytkownik wraca do kroku, którego nie zapisano.
  const kolejka = React.useRef<Promise<boolean>>(Promise.resolve(true));
  const nieudany = React.useRef<Step | null>(null);
  function zapiszWTle(z: Step, payload: unknown) {
    // Ponowne „Dalej” z kroku, którego zapis się nie udał (albo wcześniejszego), zaczyna łańcuch od nowa
    if (nieudany.current !== null && z <= nieudany.current) {
      nieudany.current = null;
      kolejka.current = Promise.resolve(true);
    }
    kolejka.current = kolejka.current.then(async (dotad) => {
      if (!dotad) return false;
      let wynik: { ok: true } | { ok: false; message: string };
      try {
        wynik = await saveOnboardingStep(z, payload);
      } catch {
        wynik = { ok: false, message: "Nie udało się zapisać. Spróbuj ponownie." };
      }
      if (wynik.ok) {
        // Zapisane bloki kroku 4 zostają na liście jako „w kalendarzu” (bez ponownego wysłania)
        if (z === 4) setDraft((d) => ({ ...d, blocks: d.blocks.map((b) => ({ ...b, saved: true })) }));
        return true;
      }
      nieudany.current = z;
      setError({ step: z, message: wynik.message });
      setStep(z);
      window.history.pushState(null, "", `/onboarding/${z}`);
      return false;
    });
  }

  // Krok 5 czeka na zapisy z tła, potem zapisuje i kończy onboarding (akcja przekierowuje na Dziś)
  async function zakoncz(payload: unknown) {
    if (wToku.current) return;
    wToku.current = true;
    setPendingStep(5);
    setError(null);
    const dotad = await kolejka.current;
    if (dotad) {
      try {
        const wynik = await saveOnboardingStep(5, payload);
        // Udany zapis przekierowuje: przycisk zostaje nieaktywny do zmiany strony
        if (wynik.ok) return;
        setError({ step: 5, message: wynik.message });
      } catch {
        setError({ step: 5, message: "Nie udało się zapisać. Spróbuj ponownie." });
      }
    }
    wToku.current = false;
    setPendingStep(null);
  }

  // Propsy z serwera to tylko stan startowy. Next po każdej akcji (zapis w tle) odświeża trasę i podaje świeży
  // szkic oraz krok z chwili zapisu: przejęcie ich skasowałoby wybory i cofnęło kreator. Krok idzie za adresem
  // (przekierowanie serwera też zmienia adres), a z serwera bierzemy tylko dalej osiągnięty krok.
  const [poprzedniDoszedl, setPoprzedniDoszedl] = React.useState(doszedlSerwer);
  if (poprzedniDoszedl !== doszedlSerwer) {
    setPoprzedniDoszedl(doszedlSerwer);
    if (doszedlSerwer > reached) setReached(doszedlSerwer);
  }

  // Next (cacheComponents) chowa trasę w <Activity> i przywraca jej stan. Przy ukryciu czyścimy stan
  // przejściowy, żeby po powrocie (Wstecz, „Zmień”) przyciski nie zostały zablokowane po udanym zapisie
  React.useLayoutEffect(() => {
    return () => {
      wToku.current = false;
      setPendingStep(null);
      setError(null);
    };
  }, []);

  // Podwójne kliknięcie: drugi klik (detail 2) trafiłby już w przycisk następnego kroku i go przeskoczył.
  // Klawiatura daje detail 0, więc Enter i spacja działają zawsze.
  function przejdzDalej(payload: unknown, e: React.MouseEvent) {
    if (e.detail > 1) return;
    if (ostatni) {
      void zakoncz(payload);
      return;
    }
    setError(null);
    zapiszWTle(step, payload);
    idz((step + 1) as Step);
  }

  function dalej(e: React.MouseEvent) {
    przejdzDalej(stepPayload(step, draft), e);
  }

  // „Pomiń” w krokach 3 (Kalendarz) i 4 (Pierwszy dzień): nie zapisujemy żadnych bloków
  function pomin(e: React.MouseEvent) {
    przejdzDalej(stepPayload(step, { ...draft, blocks: [] }), e);
  }

  function wstecz() {
    if (step > 1) idz((step - 1) as Step);
  }

  const Widok = STEP_VIEWS[step];
  const mozeDalej = canContinue(step, draft) && !pending;

  return (
    <div className="flex min-h-dvh flex-1 flex-col text-sm leading-[1.45] text-foreground tabular-nums h-dvh bg-white">
      {/* NWOnboardingFlow .ob: dwie kolumny na całą stronę — kreator i podgląd; poniżej 1100 px bez podglądu */}
      <div className="flex min-h-0 flex-1 items-stretch justify-center">
        <div className="flex min-h-0 w-full flex-1 flex-col overflow-hidden">
          <div className="grid min-h-0 flex-1 grid-cols-2 max-[1100px]:grid-cols-1">
            <div className="flex min-h-0 flex-col">
              {/* Nagłówek (.ob-hd): logo i „Wyloguj” */}
              <header className="flex flex-none items-center justify-between px-8 py-5">
                <RhytmLogo size={26} withWordmark />
                <Wyloguj />
              </header>
              {/* Bez paska przewijania (komentarz do makiety OnboardingGoals); kółko i gładzik dalej przewijają */}
              <div ref={tresc} className="flex min-h-0 flex-1 flex-col gap-[18px] overflow-y-auto [scrollbar-width:none] px-8 py-7 [&::-webkit-scrollbar]:hidden">
                {/* Kolumna 470 px wyśrodkowana w pionie (.ob-f) */}
                <div className="mx-auto my-auto flex w-full max-w-[470px] flex-col gap-[18px]">
                  <nav aria-label="Kroki konfiguracji" className="flex gap-1.5">
                    {KROKI.map((k) => (
                      <button
                        key={k}
                        type="button"
                        aria-label={`Krok ${k}: ${STEP_NAMES[k - 1]}`}
                        aria-current={k === step ? "step" : undefined}
                        disabled={k > reached || pending}
                        onClick={() => idz(k)}
                        className="h-3.5 flex-1 cursor-pointer rounded-full border-0 bg-transparent px-0 py-[5px] outline-none focus-visible:shadow-focus disabled:cursor-default"
                      >
                        <span className={cn("block h-1 rounded-full", k <= step ? "bg-primary" : "bg-[#e4e4e7]")} />
                      </button>
                    ))}
                  </nav>
                  <span className="-mt-1.5 text-[13px] text-muted-foreground">
                    {`Krok ${step} z 5 · ${STEP_NAMES[step - 1]}`}
                  </span>
                  <Widok
                    draft={draft}
                    onChange={setDraft}
                    userId={userId}
                    avatarUrl={widocznyAvatar}
                    onAvatarFile={ustawPodglad}
                    firstVisit={firstVisit}
                    now={now}
                  />
                </div>
              </div>

              <div
                data-testid="wizard-footer"
                className="flex flex-none gap-2 border-t bg-white flex-row flex-wrap items-center border-black/[.06] px-8 py-4"
              >
                {/* „Wstecz” w stopce */}
                <Button
                  variant="ghost"
                  onClick={wstecz}
                  disabled={step === 1 || pending}
                >
                  <ChevronLeft
                    aria-hidden="true"
                    className="size-4"
                    strokeWidth={2}
                  />
                  Wstecz
                </Button>
                <span className="flex-1" />
                {(step === 3 || step === 4) && (
                  <Button
                    variant="ghost"
                    onClick={pomin}
                    disabled={pending}
                    className="text-muted-foreground"
                  >
                    Pomiń
                  </Button>
                )}
                <Button
                  variant="primary"
                  onClick={dalej}
                  disabled={!mozeDalej}
                >
                  {ostatni ? "Zacznij korzystać" : step === 3 ? "Dalej bez kalendarza" : "Dalej"}
                  <ChevronRight
                    aria-hidden="true"
                    className={cn("size-4")}
                    strokeWidth={2}
                  />
                </Button>
                {blad && (
                  <p
                    role="alert"
                    className="m-0 text-[13px] text-destructive-foreground basis-full"
                  >
                    {blad}
                  </p>
                )}
              </div>
            </div>

            <LivePreview draft={draft} step={step} avatarUrl={widocznyAvatar} now={now} />
          </div>
        </div>
      </div>
    </div>
  );
}
