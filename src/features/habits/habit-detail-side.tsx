"use client";

// Prawa kolumna szczegółów nawyku (CMHabitDetail): następny raz, ostatnie 8 tygodni i oś harmonogramu.
import { useState } from "react";
import Link from "next/link";

import { MIESIACE, type IsoDate } from "@/components/controls/calendar-math";
import { DNI_PELNE } from "@/features/calendar/pl";
import { addDays, weekdayOf } from "@/features/calendar/view-range";
import { formatClockTime } from "@/lib/time/timezones";
import { cn } from "@/lib/utils";
import type { BlockSeries } from "./block-items";
import { archivedSince, isPlanned, linkOn, scheduleOn, weeklyRates, weekProgress, type Checks, type Habit } from "./model";
import { describeSchedule, longDate, longRange } from "./text";

const PANEL = "rounded-[12px] border border-black/[.07] bg-white shadow-xs";
const NAGLOWEK = "flex items-center justify-between gap-3 border-b border-black/[.07] px-6 py-4";
const DROBNE = "block text-xs leading-4 text-[#52525b]";

type Clock = "24" | "12";
const godzina = (min: number, clock: Clock) => formatClockTime(Math.floor(min / 60) % 24, min % 60, clock);

export function NextTime({
  habit,
  checks,
  series,
  remindAt,
  today,
  weekStart,
  clock,
}: {
  habit: Habit;
  checks: Checks;
  series: BlockSeries[];
  // Godzina przypomnienia w formacie profilu
  remindAt: string | null;
  today: IsoDate;
  weekStart: "mon" | "sun";
  clock: Clock;
}) {
  const wArchiwum = archivedSince(habit, today) !== null;
  const tydzien = weekProgress(habit, checks, today, weekStart);
  // Najbliższy dzień z planu od dziś; odhaczony dziś już się nie liczy
  const dzien = Array.from({ length: 15 }, (_, i) => addDays(today, i)).find(
    (d) => isPlanned(habit, d) && !checks.get(habit.id)?.has(d),
  );
  // Blok ma tylko swoje dni i może się skończyć; poza nimi nawyk jest osobno na liście
  const blok = series.find((s) => s.id === linkOn(habit, dzien ?? today)?.blockId);
  const wBloku = blok && (tydzien || (dzien && blok.weekdays.includes(weekdayOf(dzien)) && (!blok.until || dzien <= blok.until)));

  const tytul = wArchiwum
    ? "W archiwum"
    : tydzien
      ? "Dowolny dzień"
      : dzien
        ? `${DNI_PELNE[weekdayOf(dzien)]}, ${longDate(dzien, today)}`
        : "Brak dni w planie";
  const uwaga = wArchiwum
    ? "Przywróć nawyk z menu, żeby wrócił do planu."
    : tydzien
      ? `W tym tygodniu ${tydzien.done} z ${tydzien.target}.`
      : dzien === today
        ? "To dziś, jeszcze nieodhaczony."
        : isPlanned(habit, today)
          ? "Dziś już odhaczony."
          : `Dziś (${DNI_PELNE[weekdayOf(today)].toLowerCase()}) nie ma go w planie, więc seria się nie psuje.`;

  return (
    <section aria-labelledby="nx-t" className={cn(PANEL, "border-[#cfe0d4]")}>
      <div className={NAGLOWEK}>
        <h2 id="nx-t" className="kk m-0 font-normal">
          :: 04 · <b>Następny raz</b>
        </h2>
        {(wArchiwum || tydzien || dzien) && (
          <span className={cn("kk", !wArchiwum && "text-[#3f7350]")}>{wArchiwum ? "w archiwum" : "● w planie"}</span>
        )}
      </div>
      <div className="flex gap-3.5 px-6 py-4">
        {!wArchiwum && !tydzien && dzien && (
          <div
            aria-hidden="true"
            className="flex h-[52px] w-12 flex-none flex-col items-center overflow-hidden rounded-[6px] border border-black/[.07] bg-white font-mono"
          >
            <span className="w-full bg-[#3f7350] text-center text-[11px] leading-4 font-semibold tracking-[.06em] text-white uppercase">
              {MIESIACE[Number(dzien.slice(5, 7)) - 1].slice(0, 3)}
            </span>
            <b className="text-xl leading-[34px] font-semibold tabular-nums">{Number(dzien.slice(8))}</b>
          </div>
        )}
        <div className="min-w-0">
          <b className="block text-base leading-[22px] font-semibold">{tytul}</b>
          {!wArchiwum && (
            <>
              {wBloku && <span className={cn(DROBNE, "font-mono break-words")}>{`${blok.title} · ${godzina(blok.startMin, clock)}`}</span>}
              {remindAt && <span className={cn(DROBNE, "font-mono")}>{`przypomnienie ${remindAt}`}</span>}
            </>
          )}
          <p className="m-0 mt-2 text-xs leading-4 text-[#2f5239]">{uwaga}</p>
        </div>
      </div>
    </section>
  );
}

export function LastWeeks({ habit, checks, today, weekStart }: { habit: Habit; checks: Checks; today: IsoDate; weekStart: "mon" | "sun" }) {
  const [wskazany, setWskazany] = useState<number | null>(null);
  const tygodnie = weeklyRates(habit, checks, today, weekStart, 8).map((t, i) => ({
    ...t,
    od: `${t.from.slice(8)}.${t.from.slice(5, 7)}`,
    opis: t.target ? `${t.done} z ${t.target}${i === 7 ? " · w toku" : t.done >= t.target ? " · komplet" : ""}` : "bez planu",
  }));
  const cel = tygodnie[7].target;
  // Po zmianie planu tygodnie mają różne cele, więc podpis nie podaje jednej liczby
  const jedenCel = tygodnie.every((t) => t.target === 0 || t.target === cel);
  // Cel w nagłówku tylko, gdy cały bieżący tydzień ma ten sam harmonogram
  const pelny = scheduleOn(habit, tygodnie[7].from) === scheduleOn(habit, addDays(tygodnie[7].from, 6));
  const dymek = wskazany === null ? null : tygodnie[wskazany];

  return (
    <section aria-labelledby="wk-t" className={PANEL}>
      <div className={NAGLOWEK}>
        <h2 id="wk-t" className="kk m-0 font-normal">
          :: 05 · <b>Ostatnie 8 tygodni</b>
        </h2>
        {cel > 0 && pelny && <span className="kk">{`cel ${cel} z ${cel}`}</span>}
      </div>
      <div className="relative grid h-44 grid-cols-8 gap-1 px-5 pt-4 pb-2" onMouseLeave={() => setWskazany(null)}>
        {tygodnie.map((t, i) => (
          <div
            key={t.from}
            role="img"
            tabIndex={0}
            aria-label={`Tydzień od ${t.od}: ${t.opis}`}
            onMouseEnter={() => setWskazany(i)}
            onFocus={() => setWskazany(i)}
            onBlur={() => setWskazany(null)}
            onKeyDown={(e) => e.key === "Escape" && setWskazany(null)}
            className="flex min-w-0 cursor-crosshair flex-col items-center gap-1 rounded-[4px] outline-none focus-visible:shadow-[0_0_0_2px_#3f7350]"
          >
            <span className="font-mono text-[11px] leading-5 font-medium text-[#52525b] tabular-nums">{t.target ? `${t.done}/${t.target}` : "—"}</span>
            <span className="flex w-full max-w-6 flex-1 items-end rounded-[3px] bg-black/[.05]">
              {t.target > 0 && (
                <i
                  className={cn(
                    "block w-full origin-bottom animate-[rh-grow_.8s_cubic-bezier(.16,1,.3,1)_both] rounded-[3px] transition-[height] duration-[600ms]",
                    i === 7
                      ? "bg-[repeating-linear-gradient(45deg,#3f7350_0_3px,#93bb9e_3px_6px)]"
                      : t.done >= t.target
                        ? "bg-[#3f7350]"
                        : "bg-[#93bb9e]",
                  )}
                  style={{ height: `${Math.min(100, Math.max(6, (t.done / t.target) * 100))}%`, animationDelay: `${150 + i * 50}ms` }}
                />
              )}
            </span>
            <span className="font-mono text-[11px] leading-4 tracking-[-.01em] whitespace-nowrap text-muted-foreground tabular-nums">{t.od}</span>
          </div>
        ))}
        {dymek && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-1.5 z-3 w-[170px] -translate-x-1/2 rounded-lg border border-black/[.07] bg-white px-3 py-2.5 shadow-[0_10px_30px_rgba(16,24,40,.16)]"
            style={{ left: `clamp(85px, ${((wskazany! + 0.5) / 8) * 100}%, calc(100% - 85px))` }}
          >
            <b className="mb-1.5 block font-mono text-[13px] leading-5 font-semibold">{`Tydzień od ${dymek.od}`}</b>
            <span className="flex items-center gap-2 text-xs leading-5 text-[#3f3f46]">
              <i className="size-2 rounded-[2px] bg-[#3f7350]" />
              {dymek.opis}
            </span>
          </div>
        )}
      </div>
      <p className="m-0 px-6 pt-1 pb-4 text-xs leading-4 text-[#52525b]">
        {cel > 0
          ? `Pełne słupki to tygodnie z kompletem${jedenCel ? ` ${cel} z ${cel}` : ""}. Kreskowany: bieżący tydzień.`
          : "Ciemne słupki to tygodnie z kompletem. W bieżącym nie ma dni z planu."}
      </p>
    </section>
  );
}

export function ScheduleTimeline({ habit, series, today, clock }: { habit: Habit; series: BlockSeries[]; today: IsoDate; clock: Clock }) {
  const obecna = scheduleOn(habit, today);
  // Od najnowszej; wersja kończy się dzień przed następną
  const wersje = habit.schedules
    .map((v, i) => {
      const nastepna = habit.schedules[i + 1];
      const to = nastepna ? addDays(nastepna.validFrom, -1) : null;
      // Wersja mogła mieć kilka bloków: dziś obowiązujący albo ostatni z jej dni
      const link =
        v === obecna
          ? linkOn(habit, today)
          : habit.links.findLast((l) => (to === null || l.from <= to) && (l.to === null || l.to >= v.validFrom));
      const blok = v.type === "paused" ? undefined : series.find((s) => s.id === link?.blockId);
      return {
        ...v,
        obecna: v === obecna,
        opis: [
          to ? longRange(v.validFrom, to, today) : `od ${longDate(v.validFrom, today)}`,
          v !== obecna && v.type !== "paused" && (v.validFrom > today ? "następny harmonogram" : "poprzedni harmonogram"),
          blok && `zadanie w bloku ${blok.title} ${godzina(blok.startMin, clock)}–${godzina(blok.startMin + blok.durationMin, clock)}`,
        ],
      };
    })
    .reverse();

  return (
    <section aria-labelledby="hs-t" className={PANEL}>
      <div className={NAGLOWEK}>
        <h2 id="hs-t" className="kk m-0 font-normal">
          :: 06 · <b>Harmonogram</b>
        </h2>
        <Link
          href="/kalendarz"
          className="rounded-sm font-mono text-[11px] leading-5 font-medium tracking-[.07em] text-[#2f5239] uppercase no-underline outline-none hover:underline focus-visible:shadow-focus"
        >
          W kalendarzu
        </Link>
      </div>
      <ol className="m-0 flex list-none flex-col gap-3.5 px-6 pt-4 pb-3">
        {wersje.map((v) => (
          <li
            key={v.validFrom}
            aria-current={v.obecna || undefined}
            className="relative flex gap-3 not-last:after:absolute not-last:after:top-[18px] not-last:after:-bottom-3 not-last:after:left-[4.5px] not-last:after:w-px not-last:after:bg-[#e4e4e7] not-last:after:content-['']"
          >
            <i
              aria-hidden="true"
              className={cn("mt-[5px] size-2.5 flex-none rounded-[2px]", v.obecna ? "bg-[#3f7350] shadow-[0_0_0_3px_#e3ede5]" : "bg-[#d4d4d8]")}
            />
            <div className="min-w-0">
              <b className="block text-[13px] leading-[18px] font-bold">{describeSchedule(v).replaceAll(", ", " · ")}</b>
              <span className={cn(DROBNE, "break-words")}>{v.opis.filter(Boolean).join(" · ")}</span>
            </div>
          </li>
        ))}
      </ol>
      <p className="m-0 px-6 pb-4 text-xs leading-4 text-[#52525b]">Zmiana harmonogramu nie przelicza przeszłych dni.</p>
    </section>
  );
}
