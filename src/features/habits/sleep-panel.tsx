"use client";

// „07 · Sen” (CMHabits .sls, .slp): trzy liczby i słupki nocy w dwóch widokach, długość snu albo pora.
// Każdy słupek, także pustej nocy, otwiera jej wpis.
import { useState } from "react";

import type { IsoDate } from "@/components/controls/calendar-math";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { addDays } from "@/features/calendar/view-range";
import { SEG, SEG_ITEM } from "@/features/sport/sport-filters";
import { formatClockTime } from "@/lib/time/timezones";
import { cn } from "@/lib/utils";
import { bedtimeOffset, sleepStats, sleepSummary, sleepTimeBars, type HabitRange, type SleepLog } from "./sleep";
import { formatDuration, goalLabel, shortDate } from "./text";

export function SleepPanel({
  logs,
  today,
  range,
  goalMin,
  bedtime,
  clock,
  onNight,
}: {
  logs: SleepLog[];
  today: IsoDate;
  range: HabitRange;
  goalMin: number;
  bedtime: string;
  clock: "24" | "12";
  onNight: (date: IsoDate) => void;
}) {
  const [widok, setWidok] = useState<"dur" | "time">("dur");
  const [najechana, setNajechana] = useState<IsoDate | null>(null);

  // Minuty od południa → godzina na zegarze
  const godzina = (odPoludnia: number) => {
    const min = (odPoludnia + 720) % 1440;
    return formatClockTime(Math.floor(min / 60), min % 60, clock);
  };
  // `sen` = null: noc bez wpisu
  const noce = sleepTimeBars(logs, today, range).map(({ date, startMin, minutes }) => ({
    date,
    sen:
      startMin === null || minutes === null
        ? null
        : { od: startMin, min: minutes, dlugosc: `${formatDuration(minutes)} h snu`, pora: `${godzina(startMin)} – ${godzina(startMin + minutes)}` },
  }));
  const { avg, metGoal, nights, regularity, avgSleptAt } = sleepSummary(logs, today, range, goalMin);
  const poprzednio = sleepStats(logs, addDays(today, -range), range, goalMin).avg;
  const roznica = avg === null || poprzednio === null ? 0 : avg - poprzednio;

  // Długość: pełna wysokość to 10 h albo najdłuższa noc. Pora: 21:00–9:00, szerzej, gdy jakaś noc się nie mieści.
  const sny = noce.flatMap((n) => n.sen ?? []);
  const szczyt = Math.max(600, goalMin, ...sny.map((s) => s.min));
  const plan = bedtimeOffset(bedtime);
  const gora = Math.min(540, Math.floor(Math.min(plan, ...sny.map((s) => s.od)) / 60) * 60);
  const dol = Math.max(1260, Math.ceil(Math.max(plan, ...sny.map((s) => s.od + s.min)) / 60) * 60);
  const procent = (min: number) => `${((min / (dol - gora)) * 100).toFixed(2)}%`;

  const ZMIANA = roznica > 0 ? "bg-[#ecf5ee] text-[#2f5239]" : "bg-[#fdecec] text-[#b42318]";
  const ZOLTY = "bg-[#fdf6dc] text-[#7a5a06]";
  const liczby = [
    { k: "Średnio", v: avg === null ? "—" : `${formatDuration(avg)} h`, d: roznica !== 0 && `${roznica > 0 ? "+" : "−"}${Math.abs(roznica)} min`, klasa: ZMIANA },
    // Regularność z jednej nocy nic nie mówi
    { k: "Zasypianie", v: avgSleptAt === null ? "—" : godzina(avgSleptAt + 720), d: nights > 1 && `±${regularity} min`, klasa: ZOLTY },
    { k: `Cel ${goalLabel(goalMin)}`, v: nights === 0 ? "—" : `${metGoal}/${nights}`, d: nights > 0 && "nocy", klasa: ZOLTY },
  ];
  const nr = noce.findIndex((n) => n.date === najechana);
  const dymek = noce.at(nr);

  return (
    <section aria-labelledby="sen-t" className="rounded-[12px] border border-black/[.07] bg-white shadow-xs">
      <div className="flex min-h-14 items-center justify-between gap-3 border-b border-black/[.07] px-6 py-2.5">
        <span id="sen-t" className="kk whitespace-nowrap">
          {`:: 07 · `}
          <b>Sen</b>
          {` · ${range} n.`}
        </span>
        <ToggleGroup type="single" aria-label="Widok snu" value={widok} onValueChange={(v) => v && setWidok(v as "dur" | "time")} className={SEG}>
          <ToggleGroupItem value="dur" className={cn(SEG_ITEM, "h-7 px-2.5 text-[13px]")}>
            Długość
          </ToggleGroupItem>
          <ToggleGroupItem value="time" className={cn(SEG_ITEM, "h-7 px-2.5 text-[13px]")}>
            Pora
          </ToggleGroupItem>
        </ToggleGroup>
      </div>
      <div className="mx-6 mt-4 grid grid-cols-3 gap-px overflow-hidden rounded-[12px] border border-[#f0f0f2] bg-[#f0f0f2]">
        {liczby.map((x) => (
          <div key={x.k} className="flex min-w-0 flex-col gap-0.5 bg-[#fafafa] px-2.5 py-2">
            <span className="truncate text-xs leading-4 text-[#52525b]">{x.k}</span>
            <b className={cn("font-mono font-semibold whitespace-nowrap tabular-nums", clock === "12" ? "text-[13px]/5" : "text-base/5")}>{x.v}</b>
            {x.d && (
              <span className={cn("inline-flex h-[18px] items-center self-start rounded-md px-1.5 text-[11px] font-medium whitespace-nowrap", x.klasa)}>{x.d}</span>
            )}
          </div>
        ))}
      </div>
      <div className="relative mx-6 mt-4 h-[150px]" onMouseLeave={() => setNajechana(null)}>
        <span
          className="pointer-events-none absolute inset-x-0 z-1 border-t-[1.5px] border-dashed border-[#a1a1aa]"
          style={widok === "dur" ? { bottom: `${(goalMin / szczyt) * 100}%` } : { top: procent(plan - gora) }}
        >
          <em className="absolute -top-[18px] right-0 bg-white px-1 text-xs leading-4 text-[#71717a] not-italic">
            {widok === "dur" ? `cel ${goalLabel(goalMin)}` : `plan: zasypiam ${godzina(plan)}`}
          </em>
        </span>
        {/* Klucz: zmiana widoku i zakresu odtwarza wejście słupków */}
        <div
          key={`${widok}-${range}`}
          className={cn("absolute inset-0 grid", range === 30 ? "gap-0.5" : "gap-1")}
          style={{ gridTemplateColumns: `repeat(${range}, minmax(0, 1fr))` }}
        >
          {noce.map(({ date, sen }, i) => (
            <button
              key={date}
              type="button"
              aria-label={`Noc na ${shortDate(date)}: ${sen ? `${sen.dlugosc}, ${sen.pora}` : "brak wpisu"}`}
              onClick={() => onNight(date)}
              onMouseEnter={() => setNajechana(date)}
              // Po zamknięciu okna myszą fokus wraca na słupek, ale dymek nie
              onFocus={(e) => e.currentTarget.matches(":focus-visible") && setNajechana(date)}
              onBlur={() => setNajechana(null)}
              className="relative h-full cursor-pointer rounded-[3px] border-0 bg-transparent p-0 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#3f7350]"
            >
              <i
                className={cn(
                  "absolute inset-x-0 block origin-bottom rounded-t-[3px] transition-colors duration-150 motion-reduce:[animation:none]!",
                  widok === "dur" ? "[animation:rh-grow_.8s_cubic-bezier(.16,1,.3,1)_both]" : "animate-in duration-[800ms] fade-in-0 fill-mode-both",
                  !sen
                    ? najechana === date
                      ? "bg-[#d4d4d8]"
                      : "bg-[#f0f0f2]"
                    : najechana === date
                      ? "bg-[#2f5239]"
                      : date === today
                        ? "bg-[#3f7350]"
                        : widok === "dur" && sen.min < goalMin - 30
                          ? "bg-[#e2c98a]"
                          : "bg-[#93bb9e]",
                )}
                style={{
                  animationDelay: `${150 + i * 30}ms`,
                  ...(!sen
                    ? { bottom: 0, height: "10%" }
                    : widok === "dur"
                      ? { bottom: 0, height: `${(sen.min / szczyt) * 100}%` }
                      : { top: procent(sen.od - gora), height: procent(sen.min) }),
                }}
              />
            </button>
          ))}
        </div>
        {nr >= 0 && dymek && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-2 z-3 w-[190px] -translate-x-1/2 rounded-[10px] border border-[#ececef] bg-white px-3 py-2.5 text-xs leading-5 text-[#3f3f46] shadow-[0_10px_30px_rgba(16,24,40,.16)]"
            style={{ left: `clamp(95px, ${((nr + 0.5) / range) * 100}%, calc(100% - 95px))` }}
          >
            <b className="mb-1.5 block font-mono text-[13px] font-semibold text-[#18181b]">{`Noc na ${shortDate(dymek.date)}`}</b>
            {dymek.sen ? (
              <>
                <span className="flex items-center gap-2">
                  <i className="size-2 rounded-[2px] bg-[#3f7350]" />
                  {dymek.sen.dlugosc}
                </span>
                <span className="block font-mono text-[#52525b] tabular-nums">{dymek.sen.pora}</span>
              </>
            ) : (
              "Brak wpisu. Kliknij, żeby zapisać sen."
            )}
          </div>
        )}
      </div>
      <div aria-hidden="true" className="flex justify-between px-6 pt-1.5 pb-2 font-mono text-[10.5px] leading-4 text-[#52525b] tabular-nums">
        <span>{shortDate(noce[0].date)}</span>
        <span>{shortDate(today)}</span>
      </div>
      <p className="m-0 px-6 pt-2 pb-4 text-xs leading-4 text-[#52525b]">
        {nights === 0
          ? "Brak wpisów w tym okresie. Kliknij słupek, żeby zapisać noc."
          : widok === "dur"
            ? `Żółte słupki: noce krótsze niż ${((goalMin - 30) / 60).toLocaleString("pl-PL", { maximumFractionDigits: 2 })} h. Ciemny: ostatnia noc.`
            : `Słupek pokazuje, od której do której spałeś (${godzina(gora).replace(/^0/, "")} u góry, ${godzina(dol).replace(/^0/, "")} na dole).`}
      </p>
    </section>
  );
}
