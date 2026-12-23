"use client";

// Step 1: the name and goals in plain words. A goal turns on a module; sports show up under "Regularnie trenować".
import { useId, useState } from "react";
import { Activity, Apple, Check, Folder, GraduationCap, Lock, Moon, Plane, Wallet, type LucideIcon } from "lucide-react";

import { useHealthConsent } from "@/features/health/health-gate";
import { LIMIT_INFO } from "@/features/plan/limits";
import { cn } from "@/lib/utils";
import { GOALS, modulesForGoals, SPORTS, HEALTH_GOALS, type GoalKey, type OnboardingDraft } from "../model";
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
  // "Dalej" failed: shows what is missing
  tried: boolean;
  free: boolean;
}) {
  const id = useId();
  const health = useHealthConsent();
  const [atLimit, setAtLimit] = useState(false);
  const nameMissing = tried && draft.name.trim() === "";

  function toggle(key: GoalKey) {
    const enabled = draft.goals.includes(key);
    const goals = enabled ? draft.goals.filter((g) => g !== key) : [...draft.goals, key];
    const tooMany = !enabled && free && GOALS.find((g) => g.key === key)!.module !== null && modulesForGoals(goals).length > LIMIT;
    setAtLimit(tooMany);
    if (!tooMany) onChange({ ...draft, goals });
  }

  return (
    <div className="flex flex-col gap-3.5">
      <StepHeading title="Co chcesz ogarnąć?">Wybierz dwie albo trzy rzeczy, od których zaczniesz. Resztę dołożysz później.</StepHeading>

      <div className="flex flex-col gap-2">
        <div className="flex items-center gap-3">
          <label htmlFor={`${id}-name`} className="kk-12 flex-none">
            Mów mi
          </label>
          <input
            id={`${id}-name`}
            className={INPUT}
            placeholder="np. Mejson"
            autoComplete="given-name"
            maxLength={40}
            value={draft.name}
            aria-invalid={nameMissing || undefined}
            aria-describedby={nameMissing ? `${id}-error` : undefined}
            onChange={(e) => onChange({ ...draft, name: e.target.value })}
          />
        </div>
        {nameMissing && (
          <span id={`${id}-error`} role="alert" className="text-[12.5px] leading-[17px] text-[#b42318]">
            Wpisz imię, wystarczy jedno słowo.
          </span>
        )}
      </div>

      <div role="group" aria-label="Cele" className="grid grid-flow-row-dense grid-cols-2 gap-2.5">
        {GOALS.filter((g) => health || !HEALTH_GOALS.includes(g.key)).map((g) => {
          const on = draft.goals.includes(g.key);
          const Icon = GOAL_ICONS[g.key];
          const showSports = on && g.key === "train";
          return (
            <div
              key={g.key}
              className={cn(
                "flex flex-col rounded-[8px] border border-black/10 bg-white shadow-[0_1px_2px_rgba(0,0,0,.04)] transition-[border-color,box-shadow] duration-150",
                on && "border-[#3f7350] shadow-[0_0_0_1px_#3f7350]",
                showSports && "col-span-2",
              )}
            >
              <button
                type="button"
                role="checkbox"
                aria-checked={on}
                aria-label={g.title}
                onClick={() => toggle(g.key)}
                className="flex min-h-[74px] w-full flex-1 cursor-pointer items-center gap-3 rounded-[8px] border-0 bg-transparent px-5 py-2.5 text-left text-[#18181b] outline-none hover:bg-black/[.02] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3f7350]"
              >
                <span
                  className={cn(
                    "grid size-8 flex-none place-items-center rounded-[6px] border border-black/[.07] bg-[#f6f6f4] text-[#3f3f46]",
                    on && "border-[rgba(63,115,80,.25)] bg-[#eef4ef] text-[#2f5239]",
                  )}
                >
                  <Icon size={16} aria-hidden="true" />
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
              {showSports && (
                <div className="flex animate-[rh-rise_.3s_cubic-bezier(.16,1,.3,1)_both] flex-col gap-2 border-t border-dashed border-black/[.07] px-5 pt-3 pb-3.5 motion-reduce:animate-none">
                  <span className="kk-12">Co trenujesz?</span>
                  <div role="group" aria-label="Sporty" className="flex flex-wrap gap-1.5">
                    {SPORTS.map((s) => {
                      const picked = draft.sports.includes(s);
                      return (
                        <button
                          key={s}
                          type="button"
                          aria-pressed={picked}
                          className={CHIP}
                          onClick={() => onChange({ ...draft, sports: picked ? draft.sports.filter((x) => x !== s) : [...draft.sports, s] })}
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

      {!health && (
        <p className="m-0 text-[13px] leading-[18px] text-[#52525b]">Trening, sen i odżywianie dołożysz po włączeniu danych o zdrowiu w Ustawieniach, w zakładce Konto.</p>
      )}
      {atLimit ? (
        <p role="status" className="m-0 text-[13px] leading-[18px] text-[#52525b]">
          Plan Free ma {LIMIT} moduły do wyboru. Odznacz jeden z nich albo dołóż ten później w Pro. {health ? "Trening, sen i hasła są" : "Hasła są"} bez limitu.
        </p>
      ) : (
        draft.goals.length > 4 && (
          <p role="status" className="m-0 text-[13px] leading-[18px] text-[#52525b]">
            To sporo na start. Nic nie szkodzi, ale łatwiej zacząć od trzech.
          </p>
        )
      )}
      {tried && !nameMissing && draft.goals.length === 0 && (
        <span role="alert" className="text-[12.5px] leading-[17px] text-[#b42318]">
          Wybierz co najmniej jedną rzecz.
        </span>
      )}
    </div>
  );
}
