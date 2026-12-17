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

const STEPS = [1, 2, 3] as const;
const SAVE_ERROR = "Nie udało się zapisać. Spróbuj ponownie.";

// A redirect from the action (the end of onboarding, an expired session) rejects its promise, and Next itself changes
// the page: it is not a save error
const isRedirect = (e: unknown) => String((e as { digest?: unknown } | null)?.digest ?? "").startsWith("NEXT_REDIRECT");

// The step from the address /onboarding/N (null outside the wizard)
function stepFromPath(pathname: string | null): Step | null {
  const m = pathname?.match(/^\/onboarding\/([1-3])$/);
  return m ? (Number(m[1]) as Step) : null;
}

// Time zone, week start and clock from the browser; they can be changed in the settings
function browserSettings() {
  const { timeZone, hour12 } = new Intl.DateTimeFormat(navigator.language, { hour: "numeric" }).resolvedOptions();
  const locale = new Intl.Locale(navigator.language) as Intl.Locale & { getWeekInfo?: () => { firstDay: number }; weekInfo?: { firstDay: number } };
  const firstDay = (locale.getWeekInfo?.() ?? locale.weekInfo)?.firstDay;
  return { timezone: safeTimezone(timeZone), week_start: firstDay === 7 ? ("sun" as const) : ("mon" as const), clock: hour12 ? ("12" as const) : ("24" as const) };
}

// The onboarding wizard. Steps change in the browser (window.history.pushState, Next keeps usePathname in sync) and are
// saved in the background one by one; the server renders the wizard only when entering the address or refreshing.
export function OnboardingWizard({
  step: serverStep,
  reached: serverReached,
  initialDraft,
  today: serverToday,
  nowMin: serverNowMin,
  savedDay = null,
  free,
}: {
  step: Step;
  // The furthest saved step: the progress bar can go back up to it
  reached: Step;
  initialDraft: OnboardingDraft;
  // The server's clock in the profile's time zone (the same HTML at hydration); then the browser counts
  today: IsoDate;
  nowMin: number;
  // The day of the blocks saved in step 2; null = none yet
  savedDay?: IsoDate | null;
  // The Free plan: at most 3 modules from goals
  free: boolean;
}) {
  const pathStep = stepFromPath(usePathname());
  const [step, setStep] = React.useState<Step>(serverStep);
  const [reached, setReached] = React.useState<Step>(serverReached);
  // Back and Forward in the browser change the address: the step follows it
  const [lastPathStep, setLastPathStep] = React.useState(pathStep);
  if (pathStep !== lastPathStep) {
    setLastPathStep(pathStep);
    if (pathStep !== null && pathStep !== step) setStep(pathStep);
  }
  const [draft, setDraft] = React.useState(initialDraft);
  // "Dalej" failed on this step: shows what is missing; any change clears it
  const [triedStep, setTriedStep] = React.useState<Step | null>(null);
  const [error, setError] = React.useState<{ step: Step; message: string } | null>(null);
  const [finishing, setFinishing] = React.useState(false);

  // The clock starts from the server, and after hydration uses the browser's time. The planned day (`day`) is decided
  // once, on entry or from the saved blocks, so that neither 20:00 nor midnight moves a finished plan.
  const dayFor = (today: IsoDate, nowMin: number) => savedDay ?? (nowMin >= EVENING ? addDays(today, 1) : today);
  const [clock, setClock] = React.useState({ today: serverToday, nowMin: serverNowMin, day: dayFor(serverToday, serverNowMin) });
  const late = clock.day > clock.today;
  React.useEffect(() => {
    const tick = (first: boolean) => {
      const d = new Date();
      const nowMin = d.getHours() * 60 + d.getMinutes();
      const today = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}` as IsoDate;
      setClock((c) => ({ today, nowMin, day: first ? dayFor(today, nowMin) : c.day }));
    };
    tick(true);
    const t = window.setInterval(() => tick(false), 30_000);
    return () => window.clearInterval(t);
    // savedDay is the state from entry; a later one (after saving step 2) is the same day
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function change(d: OnboardingDraft) {
    setDraft(d);
    setTriedStep(null);
  }

  // Moves to a step without the server; the content scrolls to the top and its start gets the focus (a screen reader
  // announces the new step)
  const content = React.useRef<HTMLDivElement>(null);
  function goTo(n: Step) {
    setStep(n);
    setReached((r) => (n > r ? n : r));
    setTriedStep(null);
    window.history.pushState(null, "", `/onboarding/${n}`);
    content.current?.scrollTo?.({ top: 0 });
    content.current?.focus({ preventScroll: true });
  }

  // Steps 1 and 2 are saved in the background, one after another (blocks need the goals and time zone from step 1). The
  // value of the chain: whether all saves so far succeeded. After an error later saves wait, and the user returns to
  // the step that was not saved.
  const queue = React.useRef<Promise<boolean>>(Promise.resolve(true));
  const failedStep = React.useRef<Step | null>(null);
  const redirected = React.useRef(false);
  function saveInBackground(stepToSave: Step, payload: unknown) {
    // "Dalej" again from the step that failed to save (or an earlier one) starts the chain over
    if (failedStep.current !== null && stepToSave <= failedStep.current) {
      failedStep.current = null;
      queue.current = Promise.resolve(true);
    }
    queue.current = queue.current.then(async (okSoFar) => {
      if (!okSoFar) return false;
      const result = await saveOnboardingStep(stepToSave, payload).catch((e) =>
        isRedirect(e) ? null : { ok: false as const, message: SAVE_ERROR },
      );
      if (result === null) {
        redirected.current = true;
        return false;
      }
      if (result.ok) return true;
      failedStep.current = stepToSave;
      setError({ step: stepToSave, message: result.message });
      setStep(stepToSave);
      window.history.pushState(null, "", `/onboarding/${stepToSave}`);
      return false;
    });
  }

  // Step 3 waits for the background saves, then saves and ends onboarding (the action redirects to /dzis)
  const inProgress = React.useRef(false);
  async function finish(habit: unknown) {
    if (inProgress.current) return;
    inProgress.current = true;
    setFinishing(true);
    setError(null);
    if (await queue.current) {
      try {
        const result = await saveOnboardingStep(3, { habit });
        // A successful save redirects: the button stays disabled until the page changes
        if (result.ok) return;
        setError({ step: 3, message: result.message });
      } catch (e) {
        if (isRedirect(e)) return;
        setError({ step: 3, message: SAVE_ERROR });
      }
    } else if (redirected.current) {
      return;
    } else if (failedStep.current !== null) {
      // An earlier step was not saved, and the user moved on with the progress bar
      setError({ step: failedStep.current, message: SAVE_ERROR });
      goTo(failedStep.current);
    }
    inProgress.current = false;
    setFinishing(false);
  }

  // Props from the server are only the initial state. After every action (a background save) Next refreshes the route
  // and passes a fresh draft and the step from the time of the save: taking them over would erase choices and move the
  // wizard back. The step follows the address (a server redirect changes it too), and from the server comes only a
  // further reached step.
  const [previousReached, setPreviousReached] = React.useState(serverReached);
  if (previousReached !== serverReached) {
    setPreviousReached(serverReached);
    if (serverReached > reached) setReached(serverReached);
  }

  // Next (cacheComponents) hides the route in <Activity> and restores its state. Hiding clears the transient state, so
  // that the buttons are not stuck disabled on return after a successful save
  React.useLayoutEffect(() => {
    return () => {
      inProgress.current = false;
      setFinishing(false);
      setError(null);
    };
  }, []);

  function proceed(habit: OnboardingDraft["habit"] | null) {
    setError(null);
    if (step === 3) {
      const when = whenOptions(draft.blocks).find((w) => w.key === draft.when);
      void finish(habit && when ? { name: habit, time: when.time, frequency: draft.frequency } : null);
      return;
    }
    // An earlier step waits for a fix: saving this one would not start anyway
    if (failedStep.current !== null && step > failedStep.current) {
      setError({ step: failedStep.current, message: SAVE_ERROR });
      goTo(failedStep.current);
      return;
    }
    saveInBackground(
      step,
      step === 1
        ? { display_name: draft.name, goals: draft.goals, sports: draft.sports, ...browserSettings() }
        : { date: clock.day, blocks: draft.blocks.map(({ title, category, start, end }) => ({ title, category, start, end })) },
    );
    goTo((step + 1) as Step);
  }

  const ready = canContinue(step, draft);
  function next() {
    if (finishing) return;
    if (!ready) setTriedStep(step);
    else proceed(draft.habit.trim());
  }

  // Enter outside fields and buttons works like "Dalej" (⏎ on the button)
  const nextRef = React.useRef(next);
  React.useEffect(() => {
    nextRef.current = next;
  });
  React.useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      // The own block field handles Enter itself (defaultPrevented)
      if (e.key !== "Enter" || e.defaultPrevented || e.isComposing) return;
      if (target === document.body || target === content.current || target instanceof HTMLInputElement) nextRef.current();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, []);

  const missingBlocks = NEEDED_BLOCKS - draft.blocks.length;
  const hint =
    step === 2 && missingBlocks > 0
      ? draft.blocks.length === 0
        ? `Ułóż ${NEEDED_BLOCKS} bloki`
        : "Jeszcze 1 blok"
      : step === 3 && !ready && triedStep === 3
        ? draft.habit.trim()
          ? "Wybierz, kiedy"
          : "Wybierz nawyk"
        : null;
  const message = error?.step === step ? error.message : null;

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
          {STEPS.map((n) => {
            const name = n === 2 && late ? "Twoje jutro" : STEP_NAMES[n - 1];
            const barColor = n === step ? "bg-[#18181b]" : n < step ? "bg-[#3f7350]" : "bg-[#e7e7e4]";
            return (
              <li key={n} aria-current={n === step ? "step" : undefined} className="min-w-0">
                <button
                  type="button"
                  aria-label={`Krok ${n}: ${name}`}
                  disabled={n === step || n > reached || finishing}
                  onClick={() => goTo(n)}
                  className="flex w-full cursor-pointer flex-col gap-2 rounded-[2px] border-0 bg-transparent p-0 text-left outline-none focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#3f7350] disabled:cursor-default"
                >
                  <span className={cn("block h-1 w-full rounded-[1px] transition-colors duration-[400ms]", barColor)} />
                  <span className={cn("kk truncate", n === step ? "text-[#18181b]" : n < step && "text-[#2f5239]")}>{name}</span>
                </button>
              </li>
            );
          })}
        </ol>

        <div ref={content} tabIndex={-1} className="-mx-2 flex min-h-0 flex-1 flex-col justify-center-safe overflow-y-auto px-2 py-1 outline-none [scrollbar-width:thin]">
          <div key={step} className="animate-[rh-rise_.45s_cubic-bezier(.16,1,.3,1)_both] motion-reduce:animate-none">
            {step === 1 && <StepGoals draft={draft} onChange={change} tried={triedStep === 1} free={free} />}
            {step === 2 && <StepDay draft={draft} onChange={change} nowMin={clock.nowMin} late={late} />}
            {step === 3 && <StepHabit draft={draft} onChange={change} />}
          </div>
        </div>

        <div data-testid="wizard-footer" className="flex flex-none flex-wrap items-center gap-2 border-t border-black/[.07] pt-4">
          {message && (
            <p role="alert" className="m-0 basis-full text-[13px] text-[#b42318]">
              {message}
            </p>
          )}
          {step > 1 && (
            <Button variant="ghost" disabled={finishing} onClick={() => goTo((step - 1) as Step)} className="h-9">
              <ArrowLeft size={14} aria-hidden="true" />
              Wstecz
            </Button>
          )}
          <span className="flex-1" />
          {hint && (
            <span role="status" className={cn("text-[13px] whitespace-nowrap text-[#52525b]", triedStep === step && "text-[#b42318]")}>
              {hint}
            </span>
          )}
          {step > 1 && (
            <Button variant="ghost" disabled={finishing} onClick={() => proceed(null)} className="h-9">
              Pomiń na razie
            </Button>
          )}
          <Button
            aria-disabled={!ready || finishing}
            onClick={(e) => {
              // The second click of a double click would already hit the button of the next step
              if (e.detail <= 1) next();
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

      <LivePreview draft={draft} step={step} today={clock.today} nowMin={clock.nowMin} late={late} />
    </div>
  );
}
