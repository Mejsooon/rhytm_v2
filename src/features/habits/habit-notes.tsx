"use client";

// „03 · Notatki” (CMHabitDetail .sx-ht): wszystkie notatki nawyku; klik w datę pokazuje jej dzień w kalendarzu.
import type { IsoDate } from "@/components/controls/calendar-math";
import { cn } from "@/lib/utils";
import { DayStatus, type HabitNote } from "./habit-day-panel";
import { monthDayState, type Checks, type Habit } from "./model";

const TH = "h-10 border-b border-black/[.07] px-3 text-left text-[13px] font-medium text-[#52525b] first:pl-6 last:pr-4";
const TD = "h-10 border-t border-black/[.07] px-3 group-first/w:border-t-0 first:pl-6 last:pr-4";

export function HabitNotes({
  habit,
  checks,
  notes,
  today,
  onDate,
}: {
  habit: Habit;
  checks: Checks;
  // Od najnowszej
  notes: HabitNote[];
  today: IsoDate;
  onDate: (date: IsoDate) => void;
}) {
  return (
    <section aria-labelledby="nt-t" className="rounded-[12px] border border-black/[.07] bg-white shadow-xs">
      <div className="flex items-center justify-between gap-3 border-b border-black/[.07] px-6 py-4">
        <h2 id="nt-t" className="kk m-0 font-normal">
          :: 03 · <b>Notatki</b> · {notes.length}
        </h2>
        <span className="kk">dodajesz je po kliknięciu dnia</span>
      </div>
      {notes.length === 0 ? (
        <p className="m-0 px-6 py-4 text-[13px] leading-[18px] text-[#52525b]">Brak notatek. Kliknij dzień w kalendarzu, żeby dodać pierwszą.</p>
      ) : (
        <table className="w-full table-fixed border-collapse text-sm">
          <thead>
            <tr>
              <th className={cn(TH, "w-[84px] pr-0")}>Dzień</th>
              <th className={cn(TH, "pl-0")}>Notatka</th>
              <th className={cn(TH, "w-[200px] text-right font-mono text-[12.5px]")}>Status</th>
            </tr>
          </thead>
          <tbody>
            {notes.map((n) => {
              const dzien = `${n.date.slice(8)}.${n.date.slice(5, 7)}${n.date.slice(0, 4) === today.slice(0, 4) ? "" : `.${n.date.slice(0, 4)}`}`;
              return (
                <tr key={n.id} className="group/w hover:bg-[#fafafa]">
                  <td className={cn(TD, "pr-0")}>
                    <button
                      type="button"
                      aria-label={`Pokaż dzień ${dzien}`}
                      onClick={() => onDate(n.date)}
                      className="cursor-pointer rounded-sm border-0 bg-transparent p-0 text-sm text-[#18181b] tabular-nums underline decoration-black/20 underline-offset-[3px] outline-none hover:decoration-[#18181b] focus-visible:shadow-focus"
                    >
                      {dzien}
                    </button>
                  </td>
                  <td className={cn(TD, "truncate pl-0")} title={n.text}>
                    {n.text}
                  </td>
                  <td className={cn(TD, "text-right font-mono")}>
                    <DayStatus state={monthDayState(habit, checks, n.date, today)} />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </section>
  );
}
