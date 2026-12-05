"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { usePathname } from "next/navigation";
import * as React from "react";

import { RhytmLogo } from "@/components/brand/rhytm-logo";
import { Button, StatusBadge } from "@/components/controls";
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
// Web i telefon są w DOM razem, przełączane klasami (max-[799px]: / min-[800px]:).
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

  // Nowe propsy z serwera (wejście na adres, odświeżenie, powrót na zachowaną trasę):
  // bierzemy krok i szkic z serwera i zdejmujemy blokadę zapisu oraz błąd
  const [poprzedniePropsy, setPoprzedniePropsy] = React.useState({
    krokSerwera,
    doszedlSerwer,
    initialDraft,
  });
  if (
    poprzedniePropsy.krokSerwera !== krokSerwera ||
    poprzedniePropsy.doszedlSerwer !== doszedlSerwer ||
    poprzedniePropsy.initialDraft !== initialDraft
  ) {
    setPoprzedniePropsy({ krokSerwera, doszedlSerwer, initialDraft });
    setStep(krokSerwera);
    setReached(doszedlSerwer);
    setDraft(initialDraft);
    setPendingStep(null);
    setError(null);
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

  // Podwójne kliknięcie: drugi klik trafiłby już w przycisk następnego kroku i go przeskoczył
  const ostatniePrzejscie = React.useRef(0);
  function przejdzDalej(payload: unknown) {
    const teraz = Date.now();
    if (teraz - ostatniePrzejscie.current < 400) return;
    ostatniePrzejscie.current = teraz;
    if (ostatni) {
      void zakoncz(payload);
      return;
    }
    setError(null);
    zapiszWTle(step, payload);
    idz((step + 1) as Step);
  }

  function dalej() {
    przejdzDalej(stepPayload(step, draft));
  }

  // „Pomiń” w krokach 3 (Kalendarz) i 4 (Pierwszy dzień): nie zapisujemy żadnych bloków
  function pomin() {
    przejdzDalej(stepPayload(step, { ...draft, blocks: [] }));
  }

  function wstecz() {
    if (step > 1) idz((step - 1) as Step);
  }

  const Widok = STEP_VIEWS[step];
  const mozeDalej = canContinue(step, draft) && !pending;

  return (
    <div className="flex min-h-dvh flex-1 flex-col bg-panel text-sm leading-[1.45] text-foreground tabular-nums min-[800px]:h-dvh min-[800px]:bg-white">
      {/* Nagłówek telefon (CMOnboarding): m-head bez ramki i tła; „Wstecz” od kroku 2, w kroku 1 logo w polu 44 px;
          na środku szara plakietka kroku, po prawej „Wyloguj” */}
      <header className="m-head flex-none border-b-0 bg-transparent pr-3 pl-2 min-[800px]:hidden">
        {step > 1 ? (
          <Button
            variant="ghost"
            icon
            aria-label="Wstecz"
            onClick={wstecz}
            disabled={pending}
          >
            <ChevronLeft aria-hidden="true" className="size-5" strokeWidth={2} />
          </Button>
        ) : (
          <span className="flex w-11 items-center justify-center">
            <RhytmLogo size={24} />
          </span>
        )}
        <span className="flex-1 text-center">
          <StatusBadge tone="gray" className="tabular-nums">
            Krok {step} z 5
          </StatusBadge>
        </span>
        {/* Cel dotykowy 44 px (nadpisuje max-[799px]:h-10 z Button sm) */}
        <Wyloguj className="max-[799px]:h-11 max-[799px]:px-3" />
      </header>

      {/* Web (NWOnboardingFlow .ob): dwie kolumny na całą stronę — kreator i podgląd; poniżej 1100 px bez podglądu */}
      <div className="flex min-h-0 flex-1 items-stretch justify-center">
        <div className="flex min-h-0 w-full flex-1 flex-col overflow-hidden max-[799px]:flex-none">
          {/* Pasek postępu (telefon); web ma pasek kroków nad treścią */}
          <div
            role="progressbar"
            aria-label="Postęp onboardingu"
            aria-valuemin={1}
            aria-valuemax={5}
            aria-valuenow={step}
            className="grid grid-cols-5 gap-1 px-4 pt-1 pb-2 min-[800px]:hidden"
          >
            {KROKI.map((k) => (
              <span key={k} className={cn("h-1 rounded-full", k <= step ? "bg-primary" : "bg-border")} />
            ))}
          </div>

          <div className="grid min-h-0 flex-1 grid-cols-2 max-[1100px]:grid-cols-1">
            <div className="flex min-h-0 flex-col">
              {/* Nagłówek web (.ob-hd): logo i „Wyloguj” */}
              <header className="flex flex-none items-center justify-between px-8 py-5 max-[799px]:hidden">
                <RhytmLogo size={26} withWordmark />
                <Wyloguj />
              </header>
              {/* Bez paska przewijania (komentarz do makiety OnboardingGoals); kółko i gładzik dalej przewijają */}
              <div ref={tresc} className="flex min-h-0 flex-1 flex-col gap-[18px] overflow-y-auto px-5 pt-4 pb-6 [scrollbar-width:none] min-[800px]:px-8 min-[800px]:py-7 [&::-webkit-scrollbar]:hidden">
                {/* Web: kolumna 470 px wyśrodkowana w pionie (.ob-f); na telefonie `contents`, więc układ bez zmian */}
                <div className="contents min-[800px]:mx-auto min-[800px]:my-auto min-[800px]:flex min-[800px]:w-full min-[800px]:max-w-[470px] min-[800px]:flex-col min-[800px]:gap-[18px]">
                  <nav aria-label="Kroki konfiguracji" className="flex gap-1.5 max-[799px]:hidden">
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
                  <span className="-mt-1.5 text-[13px] text-muted-foreground max-[799px]:hidden">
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
                className="flex flex-none flex-col gap-2 border-t border-border bg-white px-5 pt-3 max-[799px]:sticky max-[799px]:bottom-0 max-[799px]:pb-[max(30px,env(safe-area-inset-bottom))] min-[800px]:flex-row min-[800px]:flex-wrap min-[800px]:items-center min-[800px]:border-black/[.06] min-[800px]:px-8 min-[800px]:py-4"
              >
                {/* Web: „Wstecz” w stopce; na telefonie jest w nagłówku */}
                <Button
                  variant="ghost"
                  onClick={wstecz}
                  disabled={step === 1 || pending}
                  className="max-[799px]:hidden"
                >
                  <ChevronLeft
                    aria-hidden="true"
                    className="size-4"
                    strokeWidth={2}
                  />
                  Wstecz
                </Button>
                <span className="flex-1 max-[799px]:hidden" />
                {(step === 3 || step === 4) && (
                  <Button
                    variant="ghost"
                    onClick={pomin}
                    disabled={pending}
                    className="text-muted-foreground max-[799px]:order-2"
                  >
                    Pomiń
                  </Button>
                )}
                <Button
                  variant="primary"
                  onClick={dalej}
                  disabled={!mozeDalej}
                  className="max-[799px]:order-1 max-[799px]:w-full"
                >
                  {ostatni ? "Zacznij korzystać" : step === 3 ? "Dalej bez kalendarza" : "Dalej"}
                  <ChevronRight
                    aria-hidden="true"
                    className={cn("size-4", ostatni && "max-[799px]:hidden")}
                    strokeWidth={2}
                  />
                </Button>
                {blad && (
                  <p
                    role="alert"
                    className="m-0 text-[13px] text-destructive-foreground max-[799px]:order-3 min-[800px]:basis-full"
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
