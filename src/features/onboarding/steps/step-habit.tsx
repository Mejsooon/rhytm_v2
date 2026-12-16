"use client";

// Krok 3 (CMOnboardingHabit): jeden nawyk. Co, kiedy i jak często składa się w jedno zdanie.
import { useState } from "react";

import { cn } from "@/lib/utils";
import { FREQUENCIES, habitIdeas, hhmm, whenOptions, type OnboardingDraft } from "../model";
import { CHIP, INPUT, StepHeading } from "./parts";

// Strzałki w grupie wyboru: przenoszą fokus i wybór jak w natywnych polach radio
function strzalki(e: React.KeyboardEvent<HTMLElement>) {
  const o = e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 0;
  if (o === 0) return;
  e.preventDefault();
  const pola = [...e.currentTarget.querySelectorAll<HTMLElement>("[role=radio]")];
  const i = pola.indexOf(document.activeElement as HTMLElement);
  const cel = pola[(i + o + pola.length) % pola.length];
  cel?.focus();
  cel?.click();
}

export function StepHabit({ draft, onChange }: { draft: OnboardingDraft; onChange: (next: OnboardingDraft) => void }) {
  const gotowe = habitIdeas(draft.goals);
  // Własny tekst to nawyk spoza listy; po wyborze z listy pole jest puste
  const [wlasny, setWlasny] = useState(gotowe.includes(draft.habit) ? "" : draft.habit);
  const pory = whenOptions(draft.blocks);
  const pora = pory.find((p) => p.key === draft.when);
  const czesto = FREQUENCIES.find((f) => f.key === draft.frequency)!;
  const nawyk = draft.habit.trim();
  const wybrany = wlasny.trim() === "" ? nawyk : null;

  return (
    <div className="flex flex-col gap-[18px]">
      <StepHeading title="Wybierz jeden nawyk">
        Jedna mała rzecz, do której wrócisz jutro. Najłatwiej pamiętać o niej zaraz po czymś, co już robisz.
      </StepHeading>

      <div role="radiogroup" aria-label="Nawyk" onKeyDown={strzalki} className="grid grid-cols-2 gap-2.5">
        {gotowe.map((h, i) => {
          const on = wybrany === h;
          return (
            <button
              key={h}
              type="button"
              role="radio"
              aria-checked={on}
              tabIndex={on || (i === 0 && !gotowe.includes(wybrany ?? "")) ? 0 : -1}
              onClick={() => {
                setWlasny("");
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
        value={wlasny}
        onChange={(e) => {
          setWlasny(e.target.value);
          onChange({ ...draft, habit: e.target.value });
        }}
      />

      <div className="flex flex-col gap-2">
        <span className="kk">Kiedy</span>
        <div role="radiogroup" aria-label="Kiedy" onKeyDown={strzalki} className="flex flex-wrap gap-1.5">
          {pory.map((p, i) => (
            <button
              key={p.key}
              type="button"
              role="radio"
              aria-checked={pora === p}
              tabIndex={pora === p || (!pora && i === 0) ? 0 : -1}
              title={`Przypomnienie o ${hhmm(p.time)}`}
              className={cn(CHIP, "max-w-full overflow-hidden")}
              onClick={() => onChange({ ...draft, when: p.key })}
            >
              <span className="truncate">{p.chip}</span>
            </button>
          ))}
        </div>
      </div>

      <div className="flex flex-col gap-2">
        <span className="kk">Jak często</span>
        <div role="radiogroup" aria-label="Jak często" onKeyDown={strzalki} className="flex flex-wrap gap-1.5">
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
          nawyk && pora ? "bg-[#eef4ef] text-[#1d3527]" : "bg-[#f6f6f4] text-[#52525b]",
        )}
      >
        {nawyk && pora ? `${czesto.start} ${pora.phrase}: ${nawyk}.` : nawyk ? `Kiedy zrobisz „${nawyk}”?` : "Tu powstanie Twoje postanowienie."}
      </p>
    </div>
  );
}
