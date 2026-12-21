"use client";

// Step 3: one habit. What, when and how often make one sentence.
import { useState } from "react";

import { cn } from "@/lib/utils";
import { FREQUENCIES, habitIdeas, hhmm, whenOptions, type OnboardingDraft } from "../model";
import { CHIP, INPUT, StepHeading } from "./parts";

// Arrow keys in a radio group move the focus and the choice, as in native radio fields
function onArrowKeys(e: React.KeyboardEvent<HTMLElement>) {
  const offset = e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 0;
  if (offset === 0) return;
  e.preventDefault();
  const radios = [...e.currentTarget.querySelectorAll<HTMLElement>("[role=radio]")];
  const i = radios.indexOf(document.activeElement as HTMLElement);
  const target = radios[(i + offset + radios.length) % radios.length];
  target?.focus();
  target?.click();
}

export function StepHabit({ draft, onChange }: { draft: OnboardingDraft; onChange: (next: OnboardingDraft) => void }) {
  const ideas = habitIdeas(draft.goals);
  // Own text is a habit from outside the list; after a choice from the list the field is empty
  const [custom, setCustom] = useState(ideas.includes(draft.habit) ? "" : draft.habit);
  const times = whenOptions(draft.blocks);
  const when = times.find((w) => w.key === draft.when);
  const frequency = FREQUENCIES.find((f) => f.key === draft.frequency)!;
  const habit = draft.habit.trim();
  const selected = custom.trim() === "" ? habit : null;

  return (
    <div className="flex flex-col gap-[18px]">
      <StepHeading title="Wybierz jeden nawyk">
        Jedna mała rzecz, do której wrócisz jutro. Najłatwiej pamiętać o niej zaraz po czymś, co już robisz.
      </StepHeading>

      <div role="radiogroup" aria-label="Nawyk" onKeyDown={onArrowKeys} className="grid grid-cols-2 gap-2.5">
        {ideas.map((h, i) => {
          const on = selected === h;
          return (
            <button
              key={h}
              type="button"
              role="radio"
              aria-checked={on}
              tabIndex={on || (i === 0 && !ideas.includes(selected ?? "")) ? 0 : -1}
              onClick={() => {
                setCustom("");
                onChange({ ...draft, habit: h });
              }}
              className={cn(
                "flex min-h-12 cursor-pointer items-center gap-2.5 rounded-[8px] border border-black/10 bg-white px-3.5 text-left text-sm font-medium text-[#18181b] shadow-[0_1px_2px_rgba(0,0,0,.04)] outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3f7350]",
                on && "border-[#3f7350] shadow-[0_0_0_1px_#3f7350]",
              )}
            >
              <i aria-hidden="true" className={cn("size-4 flex-none rounded-full border border-[#8a8a86]", on && "border-[5px] border-[#3f7350]")} />
              {h}
            </button>
          );
        })}
      </div>

      <input
        className={INPUT}
        aria-label="Własny nawyk"
        placeholder="Albo wpisz własny, np. Gitara 15 min"
        maxLength={80}
        value={custom}
        onChange={(e) => {
          setCustom(e.target.value);
          onChange({ ...draft, habit: e.target.value });
        }}
      />

      <div className="flex flex-col gap-2">
        <span className="kk-12">Kiedy</span>
        <div role="radiogroup" aria-label="Kiedy" onKeyDown={onArrowKeys} className="flex flex-wrap gap-1.5">
          {times.map((w, i) => (
            <button
              key={w.key}
              type="button"
              role="radio"
              aria-checked={when === w}
              tabIndex={when === w || (!when && i === 0) ? 0 : -1}
              title={`Przypomnienie o ${hhmm(w.time)}`}
              className={cn(CHIP, "max-w-full overflow-hidden")}
              onClick={() => onChange({ ...draft, when: w.key })}
            >
              <span className="truncate">{w.chip}</span>
            </button>
          ))}
        </div>
      </div>

      <div className="flex flex-col gap-2">
        <span className="kk-12">Jak często</span>
        <div role="radiogroup" aria-label="Jak często" onKeyDown={onArrowKeys} className="flex flex-wrap gap-1.5">
          {FREQUENCIES.map((f) => (
            <button
              key={f.key}
              type="button"
              role="radio"
              aria-checked={draft.frequency === f.key}
              tabIndex={draft.frequency === f.key ? 0 : -1}
              className={CHIP}
              onClick={() => onChange({ ...draft, frequency: f.key })}
            >
              {f.chip}
            </button>
          ))}
        </div>
      </div>

      <p
        aria-live="polite"
        className={cn(
          "m-0 rounded-[10px] px-5 py-[18px] font-[family-name:var(--font-dm-sans)] text-[21px] leading-[30px] font-medium tracking-[-.015em] break-words",
          habit && when ? "bg-[#eef4ef] text-[#1d3527]" : "bg-[#f6f6f4] text-[#52525b]",
        )}
      >
        {habit && when ? `${frequency.start} ${when.phrase}: ${habit}.` : habit ? `Kiedy zrobisz „${habit}”?` : "Tu powstanie Twoje postanowienie."}
      </p>
    </div>
  );
}
