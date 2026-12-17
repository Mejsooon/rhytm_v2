"use client";

import { ArrowLeft } from "lucide-react";
import { usePathname } from "next/navigation";
import * as React from "react";

import { RhytmLogo } from "@/components/brand/rhytm-logo";
import type { IsoDate } from "@/components/controls/calendar-math";
import { addDays } from "@/features/calendar/view-range";
import { Button } from "@/components/ui/button";
import { SignOutForm } from "@/features/auth/sign-out-form";
import { safeTimezone } from "@/lib/time/timezones";
import { cn } from "@/lib/utils";
import { saveOnboardingStep } from "./actions";
import { LivePreview } from "./live-preview";
import { canContinue, EVENING, NEEDED_BLOCKS, STEP_NAMES, whenOptions, type OnboardingDraft, type Step } from "./model";
import { StepDay } from "./steps/step-day";
import { StepGoals } from "./steps/step-goals";
import { StepHabit } from "./steps/step-habit";

const KROKI = [1, 2, 3] as const;
const BLAD_ZAPISU = "Nie udało się zapisać. Spróbuj ponownie.";

// Przekierowanie z akcji (koniec onboardingu, wygasła sesja) odrzuca jej obietnicę, a stronę zmienia sam Next: to nie błąd zapisu
const przekierowanie = (e: unknown) => String((e as { digest?: unknown } | null)?.digest ?? "").startsWith("NEXT_REDIRECT");

// Krok z adresu /onboarding/N (null poza kreatorem)
function krokZAdresu(sciezka: string | null): Step | null {
  const m = sciezka?.match(/^\/onboarding\/([1-3])$/);
  return m ? (Number(m[1]) as Step) : null;
}

// Strefa, początek tygodnia i zegar z przeglądarki; do zmiany w Ustawieniach
function ustawieniaPrzegladarki() {
  const { timeZone, hour12 } = new Intl.DateTimeFormat(navigator.language, { hour: "numeric" }).resolvedOptions();
  const jezyk = new Intl.Locale(navigator.language) as Intl.Locale & { getWeekInfo?: () => { firstDay: number }; weekInfo?: { firstDay: number } };
  const pierwszy = (jezyk.getWeekInfo?.() ?? jezyk.weekInfo)?.firstDay;
  return { timezone: safeTimezone(timeZone), week_start: pierwszy === 7 ? ("sun" as const) : ("mon" as const), clock: hour12 ? ("12" as const) : ("24" as const) };
}

// Kreator onboardingu (CMOnboarding): kroki po lewej, podgląd na żywo po prawej.
// Kroki zmieniają się w przeglądarce (window.history.pushState, Next synchronizuje usePathname), a zapis kroku
// idzie w tle po kolei; serwer renderuje kreator tylko przy wejściu na adres albo odświeżeniu.
export function OnboardingWizard({
  step: krokSerwera,
  reached: doszedlSerwer,
  initialDraft,
  today: dzisSerwera,
  nowMin: terazSerwera,
  savedDay = null,
  free,
}: {
  step: Step;
  // Najdalszy zapisany krok: do niego można wrócić z paska postępu
  reached: Step;
  initialDraft: OnboardingDraft;
  // Zegar serwera w strefie profilu (ten sam HTML przy hydratacji); potem liczy przeglądarka
  today: IsoDate;
  nowMin: number;
  // Dzień bloków zapisanych w kroku 2; null = jeszcze ich nie ma
  savedDay?: IsoDate | null;
  // Plan Free: najwyżej 3 moduły z celów
  free: boolean;
}) {
  const zAdresu = krokZAdresu(usePathname());
  const [step, setStep] = React.useState<Step>(krokSerwera);
  const [reached, setReached] = React.useState<Step>(doszedlSerwer);
  // Wstecz/Dalej w przeglądarce zmieniają adres: krok idzie za adresem
  const [ostatniAdres, setOstatniAdres] = React.useState(zAdresu);
  if (zAdresu !== ostatniAdres) {
    setOstatniAdres(zAdresu);
    if (zAdresu !== null && zAdresu !== step) setStep(zAdresu);
  }
  const [draft, setDraft] = React.useState(initialDraft);
  // Nieudane „Dalej” w tym kroku: pokazujemy, czego brakuje; każda zmiana to zdejmuje
  const [proba, setProba] = React.useState<Step | null>(null);
  const [error, setError] = React.useState<{ step: Step; message: string } | null>(null);
  const [konczy, setKonczy] = React.useState(false);

  // Zegar: start z serwera, po hydratacji czas przeglądarki. Układany dzień (`day`) rozstrzyga się raz, przy wejściu albo
  // z zapisanych bloków, żeby ani 20:00, ani północ nie przesunęły gotowego planu.
  const dzienNa = (today: IsoDate, nowMin: number) => savedDay ?? (nowMin >= EVENING ? addDays(today, 1) : today);
  const [zegar, setZegar] = React.useState({ today: dzisSerwera, nowMin: terazSerwera, day: dzienNa(dzisSerwera, terazSerwera) });
  const late = zegar.day > zegar.today;
  React.useEffect(() => {
    const tik = (pierwszy: boolean) => {
      const d = new Date();
      const nowMin = d.getHours() * 60 + d.getMinutes();
      const today = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}` as IsoDate;
      setZegar((z) => ({ today, nowMin, day: pierwszy ? dzienNa(today, nowMin) : z.day }));
    };
    tik(true);
    const t = window.setInterval(() => tik(false), 30_000);
    return () => window.clearInterval(t);
    // savedDay to stan z wejścia; późniejszy (po zapisie kroku 2) jest tym samym dniem
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function zmien(d: OnboardingDraft) {
    setDraft(d);
    setProba(null);
  }

  // Przejście do kroku bez serwera; treść wraca na górę, a fokus na jej początek (czytnik ogłasza nowy krok)
  const tresc = React.useRef<HTMLDivElement>(null);
  function idz(n: Step) {
    setStep(n);
    setReached((r) => (n > r ? n : r));
    setProba(null);
    window.history.pushState(null, "", `/onboarding/${n}`);
    tresc.current?.scrollTo?.({ top: 0 });
    tresc.current?.focus({ preventScroll: true });
  }

  // Zapisy kroków 1–2 w tle, jeden po drugim (bloki potrzebują celów i strefy z kroku 1).
  // Wartość łańcucha: czy wszystkie dotychczasowe zapisy się udały. Po błędzie kolejne zapisy czekają,
  // a użytkownik wraca do kroku, którego nie zapisano.
  const kolejka = React.useRef<Promise<boolean>>(Promise.resolve(true));
  const nieudany = React.useRef<Step | null>(null);
  const przeniesiony = React.useRef(false);
  function zapiszWTle(z: Step, payload: unknown) {
    // Ponowne „Dalej” z kroku, którego zapis się nie udał (albo wcześniejszego), zaczyna łańcuch od nowa
    if (nieudany.current !== null && z <= nieudany.current) {
      nieudany.current = null;
      kolejka.current = Promise.resolve(true);
    }
    kolejka.current = kolejka.current.then(async (dotad) => {
      if (!dotad) return false;
      const wynik = await saveOnboardingStep(z, payload).catch((e) =>
        przekierowanie(e) ? null : { ok: false as const, message: BLAD_ZAPISU },
      );
      if (wynik === null) {
        przeniesiony.current = true;
        return false;
      }
      if (wynik.ok) return true;
      nieudany.current = z;
      setError({ step: z, message: wynik.message });
      setStep(z);
      window.history.pushState(null, "", `/onboarding/${z}`);
      return false;
    });
  }

  // Krok 3 czeka na zapisy z tła, potem zapisuje i kończy onboarding (akcja przekierowuje na Dziś)
  const wToku = React.useRef(false);
  async function zakoncz(habit: unknown) {
    if (wToku.current) return;
    wToku.current = true;
    setKonczy(true);
    setError(null);
    if (await kolejka.current) {
      try {
        const wynik = await saveOnboardingStep(3, { habit });
        // Udany zapis przekierowuje: przycisk zostaje nieaktywny do zmiany strony
        if (wynik.ok) return;
        setError({ step: 3, message: wynik.message });
      } catch (e) {
        if (przekierowanie(e)) return;
        setError({ step: 3, message: BLAD_ZAPISU });
      }
    } else if (przeniesiony.current) {
      return;
    } else if (nieudany.current !== null) {
      // Wcześniejszy krok się nie zapisał, a użytkownik przeszedł dalej paskiem postępu
      setError({ step: nieudany.current, message: BLAD_ZAPISU });
      idz(nieudany.current);
    }
    wToku.current = false;
    setKonczy(false);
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
  // przejściowy, żeby po powrocie przyciski nie zostały zablokowane po udanym zapisie
  React.useLayoutEffect(() => {
    return () => {
      wToku.current = false;
      setKonczy(false);
      setError(null);
    };
  }, []);

  function przejdz(nawyk: OnboardingDraft["habit"] | null) {
    setError(null);
    if (step === 3) {
      const pora = whenOptions(draft.blocks).find((w) => w.key === draft.when);
      void zakoncz(nawyk && pora ? { name: nawyk, time: pora.time, frequency: draft.frequency } : null);
      return;
    }
    // Wcześniejszy krok czeka na poprawkę: zapis tego i tak by nie ruszył
    if (nieudany.current !== null && step > nieudany.current) {
      setError({ step: nieudany.current, message: BLAD_ZAPISU });
      idz(nieudany.current);
      return;
    }
    zapiszWTle(
      step,
      step === 1
        ? { display_name: draft.name, goals: draft.goals, sports: draft.sports, ...ustawieniaPrzegladarki() }
        : { date: zegar.day, blocks: draft.blocks.map(({ title, category, start, end }) => ({ title, category, start, end })) },
    );
    idz((step + 1) as Step);
  }

  const mozeDalej = canContinue(step, draft);
  function dalej() {
    if (konczy) return;
    if (!mozeDalej) setProba(step);
    else przejdz(draft.habit.trim());
  }

  // Enter poza polami i przyciskami działa jak „Dalej” (⏎ na przycisku)
  const dalejRef = React.useRef(dalej);
  React.useEffect(() => {
    dalejRef.current = dalej;
  });
  React.useEffect(() => {
    const klawisz = (e: KeyboardEvent) => {
      const cel = e.target as HTMLElement | null;
      // Pole własnego bloku obsługuje Enter samo (defaultPrevented)
      if (e.key !== "Enter" || e.defaultPrevented || e.isComposing) return;
      if (cel === document.body || cel === tresc.current || cel instanceof HTMLInputElement) dalejRef.current();
    };
    document.addEventListener("keydown", klawisz);
    return () => document.removeEventListener("keydown", klawisz);
  }, []);

  const brakujeBlokow = NEEDED_BLOCKS - draft.blocks.length;
  const podpowiedz =
    step === 2 && brakujeBlokow > 0
      ? draft.blocks.length === 0
        ? `Ułóż ${NEEDED_BLOCKS} bloki`
        : "Jeszcze 1 blok"
      : step === 3 && !mozeDalej && proba === 3
        ? draft.habit.trim()
          ? "Wybierz, kiedy"
          : "Wybierz nawyk"
        : null;
  const blad = error?.step === step ? error.message : null;

  return (
    <div className="grid h-dvh min-h-[600px] w-full flex-none grid-cols-[660px_minmax(0,1fr)] grid-rows-[minmax(0,1fr)] overflow-hidden bg-white text-sm leading-5 text-[#18181b] max-[1100px]:grid-cols-1">
      <main id="tresc" className="flex min-h-0 flex-col gap-5 border-r border-black/[.07] px-11 py-6">
        <div className="flex h-8 flex-none items-center justify-between">
          <RhytmLogo size={26} withWordmark />
          <SignOutForm>
            <Button type="submit" variant="ghost" size="sm" className="h-8 px-3 text-[13px]">
              Wyloguj
            </Button>
          </SignOutForm>
        </div>

        <ol aria-label="Postęp" className="m-0 grid flex-none list-none grid-cols-3 gap-1.5 p-0">
          {KROKI.map((k) => {
            const nazwa = k === 2 && late ? "Twoje jutro" : STEP_NAMES[k - 1];
            const stan = k === step ? "bg-[#18181b]" : k < step ? "bg-[#3f7350]" : "bg-[#e7e7e4]";
            return (
              <li key={k} aria-current={k === step ? "step" : undefined} className="min-w-0">
                <button
                  type="button"
                  aria-label={`Krok ${k}: ${nazwa}`}
                  disabled={k === step || k > reached || konczy}
                  onClick={() => idz(k)}
                  className="flex w-full cursor-pointer flex-col gap-2 rounded-[2px] border-0 bg-transparent p-0 text-left outline-none focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#3f7350] disabled:cursor-default"
                >
                  <span className={cn("block h-1 w-full rounded-[1px] transition-colors duration-[400ms]", stan)} />
                  <span className={cn("kk truncate", k === step ? "text-[#18181b]" : k < step && "text-[#2f5239]")}>{nazwa}</span>
                </button>
              </li>
            );
          })}
        </ol>

        <div ref={tresc} tabIndex={-1} className="-mx-2 flex min-h-0 flex-1 flex-col justify-center-safe overflow-y-auto px-2 py-1 outline-none [scrollbar-width:thin]">
          <div key={step} className="animate-[rh-rise_.45s_cubic-bezier(.16,1,.3,1)_both] motion-reduce:animate-none">
            {step === 1 && <StepGoals draft={draft} onChange={zmien} tried={proba === 1} free={free} />}
            {step === 2 && <StepDay draft={draft} onChange={zmien} nowMin={zegar.nowMin} late={late} />}
            {step === 3 && <StepHabit draft={draft} onChange={zmien} />}
          </div>
        </div>

        <div data-testid="wizard-footer" className="flex flex-none flex-wrap items-center gap-2 border-t border-black/[.07] pt-4">
          {blad && (
            <p role="alert" className="m-0 basis-full text-[13px] text-[#b42318]">
              {blad}
            </p>
          )}
          {step > 1 && (
            <Button variant="ghost" disabled={konczy} onClick={() => idz((step - 1) as Step)} className="h-9">
              <ArrowLeft size={14} aria-hidden="true" />
              Wstecz
            </Button>
          )}
          <span className="flex-1" />
          {podpowiedz && (
            <span role="status" className={cn("text-[13px] whitespace-nowrap text-[#52525b]", proba === step && "text-[#b42318]")}>
              {podpowiedz}
            </span>
          )}
          {step > 1 && (
            <Button variant="ghost" disabled={konczy} onClick={() => przejdz(null)} className="h-9">
              Pomiń na razie
            </Button>
          )}
          <Button
            aria-disabled={!mozeDalej || konczy}
            onClick={(e) => {
              // Drugi klik podwójnego kliknięcia trafiłby już w przycisk następnego kroku
              if (e.detail <= 1) dalej();
            }}
            className="h-9 rounded-[6px] aria-disabled:cursor-default aria-disabled:opacity-45"
          >
            {step === 3 ? "Zacznij dzień" : "Dalej"}
            <span aria-hidden="true" className="grid h-5 min-w-5 place-items-center rounded-[4px] bg-white/[.14] px-1 font-mono text-[11px] text-white/80">
              ⏎
            </span>
          </Button>
        </div>
      </main>

      <LivePreview draft={draft} step={step} today={zegar.today} nowMin={zegar.nowMin} late={late} />
    </div>
  );
}
