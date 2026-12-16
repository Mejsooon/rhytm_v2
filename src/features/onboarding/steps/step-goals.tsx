"use client";

// Krok 1 (CMOnboarding): imię i cele zwykłymi słowami. Cel włącza moduł, sporty pokazują się przy „Regularnie trenować”.
import { useId, useState } from "react";
import { Activity, Apple, Check, Folder, GraduationCap, Lock, Moon, Plane, Wallet, type LucideIcon } from "lucide-react";

import { LIMIT_INFO } from "@/features/plan/limits";
import { cn } from "@/lib/utils";
import { GOALS, modulesForGoals, SPORTS, type GoalKey, type OnboardingDraft } from "../model";
import { CHIP, INPUT, StepHeading } from "./parts";

export const GOAL_ICONS: Record<GoalKey, LucideIcon> = {
  train: Activity,
  sleep: Moon,
  learn: GraduationCap,
  proj: Folder,
  money: Wallet,
  food: Apple,
  travel: Plane,
  pass: Lock,
};

const LIMIT = LIMIT_INFO.modules.limit;

export function StepGoals({
  draft,
  onChange,
  tried,
  free,
}: {
  draft: OnboardingDraft;
  onChange: (next: OnboardingDraft) => void;
  // Nieudane „Dalej”: pokazujemy, czego brakuje
  tried: boolean;
  free: boolean;
}) {
  const id = useId();
  const [naLimicie, setNaLimicie] = useState(false);
  const brakImienia = tried && draft.name.trim() === "";

  function przelacz(key: GoalKey) {
    const wlaczony = draft.goals.includes(key);
    const goals = wlaczony ? draft.goals.filter((g) => g !== key) : [...draft.goals, key];
    const zaDuzo = !wlaczony && free && GOALS.find((g) => g.key === key)!.module !== null && modulesForGoals(goals).length > LIMIT;
    setNaLimicie(zaDuzo);
    if (!zaDuzo) onChange({ ...draft, goals });
  }

  return (
    <div className="flex flex-col gap-3.5">
      <StepHeading title="Co chcesz ogarnąć?">Wybierz dwie albo trzy rzeczy, od których zaczniesz. Resztę dołożysz później.</StepHeading>

      <div className="flex flex-col gap-2">
        <div className="flex items-center gap-3">
          <label htmlFor={`${id}-imie`} className="kk flex-none">
            Mów mi
          </label>
          <input
            id={`${id}-imie`}
            className={INPUT}
            placeholder="np. Mejson"
            autoComplete="given-name"
            maxLength={40}
            value={draft.name}
            aria-invalid={brakImienia || undefined}
            aria-describedby={brakImienia ? `${id}-blad` : undefined}
            onChange={(e) => onChange({ ...draft, name: e.target.value })}
          />
        </div>
        {brakImienia && (
          <span id={`${id}-blad`} role="alert" className="text-[12.5px] leading-[17px] text-[#b42318]">
            Wpisz imię, wystarczy jedno słowo.
          </span>
        )}
      </div>

      <div role="group" aria-label="Cele" className="grid grid-flow-row-dense grid-cols-2 gap-2.5">
        {GOALS.map((g) => {
          const on = draft.goals.includes(g.key);
          const Ikona = GOAL_ICONS[g.key];
          const sporty = on && g.key === "train";
          return (
            <div
              key={g.key}
              className={cn(
                "flex flex-col rounded-[8px] border border-black/10 bg-white shadow-[0_1px_2px_rgba(0,0,0,.04)] transition-[border-color,box-shadow] duration-150",
                on && "border-[#3f7350] shadow-[0_0_0_1px_#3f7350]",
                sporty && "col-span-2",
              )}
            >
              <button
                type="button"
                role="checkbox"
                aria-checked={on}
                aria-label={g.title}
                onClick={() => przelacz(g.key)}
                className="flex min-h-[74px] w-full flex-1 cursor-pointer items-center gap-3 rounded-[8px] border-0 bg-transparent px-5 py-2.5 text-left text-[#18181b] outline-none hover:bg-black/[.02] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3f7350]"
              >
                <span
                  className={cn(
                    "grid size-8 flex-none place-items-center rounded-[6px] border border-black/[.07] bg-[#f6f6f4] text-[#3f3f46]",
                    on && "border-[rgba(63,115,80,.25)] bg-[#eef4ef] text-[#2f5239]",
                  )}
                >
                  <Ikona size={16} aria-hidden="true" />
                </span>
                <span className="flex min-w-0 flex-1 flex-col">
                  <b className="text-sm leading-5 font-medium">{g.title}</b>
                  <span className="text-[12.5px] leading-[18px] text-[#6b6b73]">{g.area}</span>
                </span>
                <span
                  aria-hidden="true"
                  className={cn(
                    "grid size-4 flex-none place-items-center rounded-[4px] border border-[#8a8a86] bg-white text-transparent shadow-xs",
                    on && "border-[#3f7350] bg-[#3f7350] text-white",
                  )}
                >
                  <Check size={12} strokeWidth={3} />
                </span>
              </button>
              {sporty && (
                <div className="flex animate-[rh-rise_.3s_cubic-bezier(.16,1,.3,1)_both] flex-col gap-2 border-t border-dashed border-black/[.07] px-5 pt-3 pb-3.5 motion-reduce:animate-none">
                  <span className="kk">Co trenujesz?</span>
                  <div role="group" aria-label="Sporty" className="flex flex-wrap gap-1.5">
                    {SPORTS.map((s) => {
                      const jest = draft.sports.includes(s);
                      return (
                        <button
                          key={s}
                          type="button"
                          aria-pressed={jest}
                          className={CHIP}
                          onClick={() => onChange({ ...draft, sports: jest ? draft.sports.filter((x) => x !== s) : [...draft.sports, s] })}
                        >
                          {s}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {naLimicie ? (
        <p role="status" className="m-0 text-[13px] leading-[18px] text-[#52525b]">
          Plan Free ma {LIMIT} moduły do wyboru. Odznacz jeden z nich albo dołóż ten później w Pro. Trening, sen i hasła są bez limitu.
        </p>
      ) : (
        draft.goals.length > 4 && (
          <p role="status" className="m-0 text-[13px] leading-[18px] text-[#52525b]">
            To sporo na start. Nic nie szkodzi, ale łatwiej zacząć od trzech.
          </p>
        )
      )}
      {tried && !brakImienia && draft.goals.length === 0 && (
        <span role="alert" className="text-[12.5px] leading-[17px] text-[#b42318]">
          Wybierz co najmniej jedną rzecz.
        </span>
      )}
    </div>
  );
}
