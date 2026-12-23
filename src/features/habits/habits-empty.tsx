"use client";

import type { ComponentProps } from "react";
import { Bell, Check, Moon, Plus } from "lucide-react";

import { Button } from "@/components/ui/button";
import { useHealthConsent } from "@/features/health/health-gate";
import { formatClockTime } from "@/lib/time/timezones";
import { cn } from "@/lib/utils";
import type { HabitDialog } from "./habit-dialog";
import { HABIT_ICONS } from "./habit-icon";
import { goalLabel } from "./text";

export type HabitPreset = NonNullable<ComponentProps<typeof HabitDialog>["preset"]>;

// A reading habit: this preset and the button in Learn (`/nawyki?nowy=czytanie`)
export const READING: HabitPreset = {
  name: "Czytanie 20 min",
  icon: "book",
  color: "szalwia",
  goal: { qty: 20, unit: "min" },
  countsReading: true,
  remindAt: "21:30",
};
const PRESETS: HabitPreset[] = [
  { name: "Woda 2 l", icon: "water", color: "lupek" },
  READING,
  { name: "Rozciąganie", icon: "act", color: "oliwka" },
  { name: "Bez telefonu po 23:00", icon: "phone", color: "grafit" },
  { name: "Medytacja 10 min", icon: "leaf", color: "szalwia" },
];
const CARD = "rounded-[12px] border border-black/[.07] bg-white shadow-xs animate-[rh-rise_.6s_cubic-bezier(.16,1,.3,1)_both]";
const PREVIEW = "mb-3 h-[76px] rounded-[10px] border border-[#f0f0f2] bg-[#fafafa] p-2.5";
const BAR = "absolute bottom-0 w-[22px] origin-bottom rounded-t-[6px] rounded-b-[3px] [animation:rh-grow_.9s_cubic-bezier(.16,1,.3,1)_both]";
const GHOST_SHADES = ["bg-[#cfe3d5]", "bg-[#93bb9e]", "bg-[#cfe3d5]", "bg-[#5b8c69]", "bg-[#93bb9e]", "bg-[#cfe3d5]", "bg-[#f0f0f2]"];

export function HabitsEmpty({
  goalMin,
  clock,
  onNewHabit,
  onNewSleep,
}: {
  goalMin: number;
  clock: "24" | "12";
  onNewHabit: (preset?: HabitPreset) => void;
  onNewSleep: () => void;
}) {
  const health = useHealthConsent();
  return (
    <div className="flex flex-col gap-4">
      <section aria-labelledby="pusto-t" className={cn(CARD, "flex flex-col items-center px-6 pt-10 pb-[30px] text-center [animation-delay:60ms]")}>
        <div aria-hidden="true" className="relative h-[84px] w-[120px]">
          <span className={cn(BAR, "left-[18px] h-10 bg-[#e3ede5]")} />
          <span className={cn(BAR, "left-[49px] h-[62px] bg-[#cfe3d5] [animation-delay:.1s]")} />
          <span className={cn(BAR, "left-20 h-[30px] bg-[#e3ede5] [animation-delay:.2s]")} />
          <span className="absolute top-0 right-0 grid size-10 place-items-center rounded-[12px] bg-[#3f7350] text-white shadow-[0_6px_16px_rgba(47,82,57,.3)]">
            <Check size={26} />
          </span>
        </div>
        <h2 id="pusto-t" className="m-0 mt-[18px] mb-1.5 font-[family-name:var(--font-dm-sans)] text-[22px] leading-7 font-medium">
          {health ? "Dodaj pierwszy nawyk albo wpis snu" : "Dodaj pierwszy nawyk"}
        </h2>
        <p className="m-0 max-w-[460px] text-[13px] leading-[18px] text-[#52525b]">
          Nawyki odhaczasz tutaj albo na ekranie Dziś.{health && " Sen zapisujesz rano: wystarczą godziny zaśnięcia i pobudki."}
        </p>
        <div className="mt-5 flex gap-2">
          <Button className="gap-1.5 shadow-none has-[>svg]:px-4" onClick={() => onNewHabit()}>
            <Plus aria-hidden="true" className="size-[15px]" />
            Dodaj nawyk
          </Button>
          {health && (
            <Button variant="outline" className="gap-1.5 border-black/10 bg-white hover:bg-[#f6f6f6] has-[>svg]:px-4" onClick={onNewSleep}>
              <Moon aria-hidden="true" className="size-[15px]" />
              Zapisz sen
            </Button>
          )}
        </div>
        <div className="mt-6 flex w-full max-w-[620px] flex-col items-center gap-2 border-t border-[#f0f0f2] pt-5">
          <span className="text-xs leading-4 text-[#52525b]">Szybki start, kliknij, żeby dopasować:</span>
          <div className="flex flex-wrap justify-center gap-1.5">
            {PRESETS.map((preset) => (
              <Button
                key={preset.name}
                variant="outline"
                className="h-[30px] gap-1.5 border-black/10 bg-white px-2.5 text-sm font-normal text-[#3f3f46] hover:bg-black/[.04] has-[>svg]:px-2.5"
                onClick={() => onNewHabit(preset)}
              >
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                  className="size-[13px]"
                >
                  <path d={HABIT_ICONS.find((i) => i.key === preset.icon)?.d} />
                </svg>
                {preset.name}
              </Button>
            ))}
          </div>
        </div>
      </section>
      <div className={cn("grid gap-4", health ? "grid-cols-3" : "grid-cols-2")}>
        <section className={cn(CARD, "px-[18px] py-4 [animation-delay:120ms]")}>
          <div aria-hidden="true" className={cn(PREVIEW, "grid auto-cols-fr grid-flow-col grid-rows-7 gap-0.5")}>
            {Array.from({ length: 210 }, (_, i) => (
              <i key={i} className={cn("rounded-[3px]", i < 203 ? "bg-[#f0f0f2]" : GHOST_SHADES[i - 203])} />
            ))}
          </div>
          <b className="block text-[13px] leading-5">Heatmapa nawyków</b>
          <p className="m-0 mt-1 text-xs leading-4 text-[#52525b]">
            Dni z celem z ostatnich 6 miesięcy. Pierwsze kratki zapełnią się po kilku dniach.
          </p>
        </section>
        {health && (
          <section className={cn(CARD, "px-[18px] py-4 [animation-delay:160ms]")}>
            <div aria-hidden="true" className={cn(PREVIEW, "flex items-end gap-1.5")}>
              {[62, 70, 55, 74, 66, 58, 72, 68, 60, 76].map((h, i) => (
                <i key={i} className="flex-1 rounded-t-[4px] rounded-b-[2px] bg-[#e3ede5]" style={{ height: `${h}%` }} />
              ))}
            </div>
            <b className="block text-[13px] leading-5">Sen</b>
            <p className="m-0 mt-1 text-xs leading-4 text-[#52525b]">{`Średnia długość, pora zasypiania i noce z celem ${goalLabel(goalMin)}.`}</p>
          </section>
        )}
        <section className={cn(CARD, "px-[18px] py-4 [animation-delay:200ms]")}>
          <div aria-hidden="true" className={cn(PREVIEW, "flex items-center gap-2.5")}>
            <span className="grid size-[30px] flex-none place-items-center rounded-md bg-[#fdf6dc] text-[#8a6408]">
              <Bell size={16} />
            </span>
            <span className="flex flex-1 flex-col rounded-[10px] bg-white px-2.5 py-2 text-xs leading-4 shadow-[0_4px_14px_rgba(16,24,40,.08)]">
              <b>Czytanie 20 min</b>
              <span className="text-[#52525b]">{`${formatClockTime(21, 30, clock)} · dziś w planie`}</span>
            </span>
          </div>
          <b className="block text-[13px] leading-5">Przypomnienia</b>
          <p className="m-0 mt-1 text-xs leading-4 text-[#52525b]">Push o wybranej godzinie, tylko w dni, w które nawyk obowiązuje.</p>
        </section>
      </div>
    </div>
  );
}
