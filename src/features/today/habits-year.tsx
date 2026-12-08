// Karta „Nawyki · ostatni rok” (CMToday: .hm-w, .hmg, .hm-f, .scale): 52 tygodnie wszystkich nawyków,
// plakietka najdłuższej serii, podpisy miesięcy i skala. Bez odhaczeń zachęta z CMEmptyToday (.heat-msg).
import { useId } from "react";

import type { IsoDate } from "@/components/controls/calendar-math";
import { heatmapWeeks, longestStreak, type Checks, type Habit } from "@/features/habits/model";
import { rowsForm } from "@/features/pages/rows-label";
import { cn } from "@/lib/utils";

const POZIOMY = ["#f0f0f2", "#cfe2d4", "#97c2a2", "#5c9469", "#2f5239"];
const MIESIACE = ["sty", "lut", "mar", "kwi", "maj", "cze", "lip", "sie", "wrz", "paź", "lis", "gru"];

export function HabitsYear({
  habits,
  checks,
  today,
  weekStart,
}: {
  habits: Habit[];
  checks: Checks;
  today: IsoDate;
  weekStart: "mon" | "sun";
}) {
  const id = useId();
  const tygodnie = heatmapWeeks(habits, checks, 52, today, weekStart);
  const komorki = tygodnie.flat();
  const pusto = komorki.every((c) => c.done === 0);
  // Najdłuższa seria w dniach; serie tygodniowe × 7
  const seria = Math.max(
    0,
    ...habits.map((h) => {
      const s = longestStreak(h, checks, today, weekStart);
      return s.unit === "weeks" ? s.value * 7 : s.value;
    }),
  );
  // Siedem podpisów miesięcy rozłożonych równo po kolumnach
  const podpisy = Array.from({ length: 7 }, (_, i) => MIESIACE[Number(tygodnie[Math.round((i * 51) / 6)][0].date.slice(5, 7)) - 1]);

  return (
    <section
      aria-labelledby={id}
      className="min-w-0 rounded-[14px] border border-[#ececef] bg-white shadow-[0_1px_2px_rgba(16,24,40,.04)] motion-safe:animate-[rh-rise_.6s_cubic-bezier(.16,1,.3,1)_both]"
      style={{ animationDelay: "360ms" }}
    >
      <div className="flex items-center justify-between gap-2 px-[18px] pt-4">
        <h2 id={id} className="m-0 text-[15px] leading-5 font-semibold">
          Nawyki · ostatni rok
        </h2>
        <span
          className={cn(
            "inline-flex h-6 items-center gap-1.5 rounded-full px-[9px] text-xs font-medium whitespace-nowrap",
            seria > 0 ? "bg-[#ecf5ee] text-[#2f5239]" : "bg-[#f4f4f5] text-[#52525b]",
          )}
        >
          <i aria-hidden="true" className="size-1.5 rounded-full bg-current" />
          {`Najdłuższa seria: ${seria} ${rowsForm(seria) === "one" ? "dzień" : "dni"}`}
        </span>
      </div>
      <div className="relative px-[18px] pt-3.5 pb-[18px]">
        <div
          role="img"
          aria-label="Mapa ciepła wykonanych nawyków z ostatniego roku"
          className="grid grid-flow-col auto-cols-[minmax(0,1fr)] grid-rows-[repeat(7,auto)] gap-[3px]"
        >
          {komorki.map((c) => {
            // Progi jak habit-heatmap.tsx (0 / ≤ 40 / ≤ 80 %), powyżej 80 % jeszcze podział: < 100 i 100 %
            const p = c.percent ?? 0;
            const poziom = p === 0 ? 0 : p <= 40 ? 1 : p <= 80 ? 2 : p < 100 ? 3 : 4;
            return (
              <i
                key={c.date}
                className="block aspect-square rounded-[3px]"
                style={
                  c.date > today
                    ? { background: "transparent", boxShadow: "inset 0 0 0 1px #ececef" }
                    : { background: POZIOMY[poziom] }
                }
              />
            );
          })}
        </div>
        {pusto && (
          <div className="pointer-events-none absolute inset-[14px_18px_36px] grid place-items-center">
            <span className="rounded-full bg-white px-3.5 py-2 text-[13px] text-[#3f3f46] shadow-[0_2px_10px_rgba(16,24,40,.08)]">
              Odhaczaj nawyki, a ten rok zacznie się zazieleniać.
            </span>
          </div>
        )}
        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-[#71717a]">
          {podpisy.map((m, i) => (
            <span key={i}>{m}</span>
          ))}
          <span className="inline-flex items-center gap-[3px]">
            mniej
            {POZIOMY.map((k) => (
              <i key={k} aria-hidden="true" className="size-3 rounded-[3px]" style={{ background: k }} />
            ))}
            więcej
          </span>
        </div>
      </div>
    </section>
  );
}
