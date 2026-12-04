"use client";

// Karta „Sen”: ostatnia noc i wykres słupkowy z linią celu (CHabits.dc.html, karta „Sen”)
import { MoonIcon } from "lucide-react";
import { useState } from "react";

import { Button, CardHeader, CardTitle, Segment } from "@/components/controls";
import type { IsoDate } from "@/components/controls/calendar-math";
import { addDays, weekdayOf } from "@/features/calendar/view-range";
import { formatClockTime } from "@/lib/time/timezones";
import { cn } from "@/lib/utils";
import { ChartTooltip } from "./chart-tooltip";
import {
  bedtimeOffset,
  inSleepWindow,
  sleepMinutes,
  sleepRegularity,
  sleepStats,
  sleepSummary,
  type SleepLog,
} from "./sleep";
import { formatDuration } from "./text";

const WYSOKOSC = 170; // px, wysokość wykresu
// Skróty dni tygodnia jak w DatePicker (pn = 1 … nd = 7 z weekdayOf, liczone w UTC)
const DNI_TYGODNIA = ["pn", "wt", "śr", "czw", "pt", "sob", "nd"];

export function SleepCard({
  sleepLogs,
  today,
  goalMin,
  bedtime = "23:00",
  clock,
  onOpenLast,
}: {
  sleepLogs: SleepLog[];
  today: IsoDate;
  goalMin: number;
  // Pora snu z ustawień (początek okna)
  bedtime?: string;
  clock: "24" | "12";
  // Klik w „Ostatnią noc” otwiera okno edycji tego wpisu
  onOpenLast?: (log: SleepLog) => void;
}) {
  const [zakres, setZakres] = useState<"14" | "30">("14");
  const [widok, setWidok] = useState<"czas" | "pory">("czas");
  // Słupek pod myszą albo z fokusem: indeks i element (do pozycji dymka)
  const [najechany, setNajechany] = useState<{
    k: number;
    el: HTMLElement;
  } | null>(null);

  // Ostatnia noc = wpis z najpóźniejszą datą (nie z przyszłości)
  let ostatnia: SleepLog | null = null;
  for (const log of sleepLogs) {
    if (log.date <= today && (ostatnia === null || log.date > ostatnia.date))
      ostatnia = log;
  }
  const minutyOstatniej = ostatnia
    ? sleepMinutes(ostatnia.sleptAt, ostatnia.wokeAt)
    : null;
  // „23:48 → 07:00” w formacie zegara z profilu
  let godziny = "";
  if (ostatnia) {
    const [hs, ms] = ostatnia.sleptAt.split(":").map(Number);
    const [hw, mw] = ostatnia.wokeAt.split(":").map(Number);
    godziny = `${formatClockTime(hs, ms, clock)} → ${formatClockTime(hw, mw, clock)}`;
  }

  const { bars, avg, metGoal } = sleepStats(
    sleepLogs,
    today,
    zakres === "14" ? 14 : 30,
    goalMin,
  );
  // Skala jak w makiecie: cel 8 h na 8/9 wysokości, chyba że któraś noc była dłuższa
  let skala = (goalMin * 5) / 4;
  for (const b of bars)
    if (b.minutes !== null && b.minutes > skala) skala = b.minutes;
  const liniaCelu = Math.round((goalMin / skala) * WYSOKOSC);
  const celTekst =
    goalMin % 60 === 0 ? `${goalMin / 60}` : formatDuration(goalMin);

  const wpisy = new Map(sleepLogs.map((l) => [l.date, l]));
  const regularnosc = sleepRegularity(
    bars.flatMap((b) => {
      const w = wpisy.get(b.date);
      return w ? [w.sleptAt] : [];
    }),
  );
  const zegar = (min: number) => {
    const m = ((min % 1440) + 1440) % 1440;
    return formatClockTime(Math.floor(m / 60), m % 60, clock);
  };
  const pora = bedtime.split(":").map(Number);
  const porMin = pora[0] * 60 + pora[1];
  // Oś „Pory snu”: 21:00–09:00 (minuty od południa 540–1260)
  const OS_OD = 540;
  const OS = 720;

  // '2026-11-17' → '17.11'
  const krotko = (d: IsoDate) => `${d.slice(8, 10)}.${d.slice(5, 7)}`;

  // Dymek (CHabits): „wt 17.11” oraz „7:12 h snu · 48 min do celu” / „· cel osiągnięty”;
  // brak do celu od 60 min w h:mm („1:05 h do celu”)
  let dymekData = "";
  let dymekTekst = "";
  const wybrany = najechany === null ? null : bars[najechany.k];
  if (wybrany && wybrany.minutes !== null) {
    dymekData = `${DNI_TYGODNIA[weekdayOf(wybrany.date) - 1]} ${krotko(wybrany.date)}`;
    const brakuje = goalMin - wybrany.minutes;
    let cel = "cel osiągnięty";
    if (brakuje > 0) {
      cel =
        brakuje >= 60
          ? `${formatDuration(brakuje)} h do celu`
          : `${brakuje} min do celu`;
    }
    dymekTekst = `${formatDuration(wybrany.minutes)} h snu · ${cel}`;
  }

  const podsumowanie = sleepSummary(sleepLogs, today, zakres === "14" ? 14 : 30, goalMin);
  const brakDoCelu = podsumowanie.avg === null ? null : goalMin - podsumowanie.avg;
  const statystyki: { etykieta: string; wartosc: string; dopisek: string; ton: "up" | "dn" | "eq" }[] =
    widok === "pory"
      ? [
          { etykieta: "Średnio zasypiasz", wartosc: podsumowanie.avgSleptAt === null ? "—" : zegar(podsumowanie.avgSleptAt), dopisek: `plan ${zegar(porMin)}`, ton: podsumowanie.avgSleptAt !== null && bedtimeOffset(`${String(Math.floor(podsumowanie.avgSleptAt / 60)).padStart(2, "0")}:${String(podsumowanie.avgSleptAt % 60).padStart(2, "0")}`) <= bedtimeOffset(bedtime) ? "up" : "eq" },
          { etykieta: "Średnio wstajesz", wartosc: podsumowanie.avgWokeAt === null ? "—" : zegar(podsumowanie.avgWokeAt), dopisek: "", ton: "eq" },
          { etykieta: "Regularność", wartosc: podsumowanie.regularity === null ? "—" : `±${podsumowanie.regularity} min`, dopisek: podsumowanie.regularity === null ? "" : podsumowanie.regularity <= 25 ? "stała pora" : "rozjeżdża się", ton: podsumowanie.regularity !== null && podsumowanie.regularity <= 25 ? "up" : "dn" },
        ]
      : [
          { etykieta: "Średnio", wartosc: avg === null ? "—" : formatDuration(avg), dopisek: brakDoCelu === null ? "" : brakDoCelu <= 0 ? `cel ${formatDuration(goalMin)} ✓` : `${brakDoCelu} min do celu`, ton: brakDoCelu !== null && brakDoCelu <= 0 ? "up" : "dn" },
          { etykieta: "Cel osiągnięty", wartosc: `${metGoal} / ${bars.length}`, dopisek: `${Math.round((metGoal / bars.length) * 100)}% nocy`, ton: metGoal / bars.length >= 0.5 ? "up" : "eq" },
          { etykieta: "Regularność", wartosc: regularnosc === null ? "—" : `±${regularnosc} min`, dopisek: "pora zasypiania", ton: regularnosc !== null && regularnosc <= 25 ? "up" : "dn" },
        ];
  // Linia statusu pod wykresem (jak w makiecie); dymek zostaje dla fokusu klawiatury
  const status =
    wybrany && wybrany.minutes !== null && wpisy.get(wybrany.date)
      ? `Noc na ${krotko(wybrany.date)}: ${formatClockTime(Number(wpisy.get(wybrany.date)!.sleptAt.slice(0, 2)), Number(wpisy.get(wybrany.date)!.sleptAt.slice(3, 5)), clock)} → ${formatClockTime(Number(wpisy.get(wybrany.date)!.wokeAt.slice(0, 2)), Number(wpisy.get(wybrany.date)!.wokeAt.slice(3, 5)), clock)} · ${formatDuration(wybrany.minutes)} · ${goalMin - wybrany.minutes > 0 ? `${goalMin - wybrany.minutes} min do celu` : "cel osiągnięty"}`
      : "Najedź na słupek, żeby zobaczyć noc.";

  return (
    // Klasy .card (jak Card), ale jako <section> — e2e szuka sekcji po nagłówku
    <section className="relative flex flex-col rounded-xl border border-border bg-white bg-clip-padding shadow-card">
      {/* NWHabits: oba przełączniki w nagłówku karty, najpierw widok, potem zakres */}
      <CardHeader className="flex-wrap items-center px-5 pb-1">
        <CardTitle as="h2">Sen</CardTitle>
        <span className="inline-flex flex-wrap gap-2">
          <Segment
            ariaLabel="Widok snu"
            value={widok}
            onChange={(v) => {
              setWidok(v);
              setNajechany(null);
            }}
            options={[
              { value: "czas", label: "Czas snu" },
              { value: "pory", label: "Pory snu" },
            ]}
          />
          <Segment
            ariaLabel="Zakres snu"
            value={zakres}
            onChange={(v) => {
              setZakres(v);
              setNajechany(null);
            }}
            options={[
              { value: "14", label: "14 nocy" },
              { value: "30", label: "30 nocy" },
            ]}
          />
        </span>
      </CardHeader>

      <div className="flex flex-1 flex-col gap-4 px-5 pt-3.5 pb-5">
        <div role="list" aria-label="Statystyki snu" className="-mx-5 grid grid-cols-3 gap-2 border-y border-black/[.07] bg-[#fafafa] px-5 py-3.5">
          {statystyki.map((x) => (
            <div key={x.etykieta} role="listitem" className="flex min-w-0 flex-col gap-1">
              <span className="text-[13px] font-medium text-[#52525b]">{x.etykieta}</span>
              <b className="text-2xl leading-[1.2] font-semibold tracking-[-0.02em] tabular-nums">{x.wartosc}</b>
              {x.dopisek && (
                <small className={cn("inline-flex h-5 items-center self-start rounded-md px-1.5 text-xs font-medium", x.ton === "up" ? "bg-[#e3ede5] text-brand-foreground" : x.ton === "dn" ? "bg-warning-soft text-warning-foreground" : "bg-subtle text-[#52525b]")}>
                  {x.dopisek}
                </small>
              )}
            </div>
          ))}
        </div>

        {widok === "pory" ? (
          <>
            <div className="flex gap-2">
              <div aria-hidden="true" className="flex flex-col justify-between text-[11px] text-muted-foreground tabular-nums" style={{ height: WYSOKOSC }}>
                {[21, 24, 27, 30, 33].map((h) => (
                  <span key={h}>{zegar(h * 60)}</span>
                ))}
              </div>
              <div className={cn("flex flex-1", zakres === "30" ? "gap-[3px]" : "gap-1")} style={{ height: WYSOKOSC }} onMouseLeave={() => setNajechany(null)}>
                {bars.map((b, k) => {
                  const w = wpisy.get(b.date);
                  return (
                    <div key={b.date} className="relative flex-1">
                      {w && b.minutes !== null && (
                        <div
                          role="img"
                          tabIndex={0}
                          aria-label={`${krotko(b.date)} · ${w.sleptAt}–${w.wokeAt}`}
                          onMouseEnter={(e) => setNajechany({ k, el: e.currentTarget })}
                          onFocus={(e) => setNajechany({ k, el: e.currentTarget })}
                          onBlur={() => setNajechany(null)}
                          className={cn("absolute inset-x-0 rounded-[4px] outline-none focus-visible:outline-2 focus-visible:outline-ring focus-visible:outline-solid", inSleepWindow(w.sleptAt, bedtime) ? "bg-[#6b9a78]" : "bg-[#a7c4ae]")}
                          style={{
                            top: `${Math.min(96, Math.max(0, ((bedtimeOffset(w.sleptAt) - OS_OD) / OS) * 100))}%`,
                            height: `${Math.min(100, (b.minutes / OS) * 100)}%`,
                          }}
                        />
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
            <div className="-mt-2.5 text-[11px] text-muted-foreground tabular-nums">{`Okno snu ${zegar(porMin)}–${zegar(porMin + goalMin)}`}</div>
            {najechany !== null && wybrany && wybrany.minutes !== null && (
              <ChartTooltip anchor={najechany.el}>
                <div className="font-semibold tabular-nums">{dymekData}</div>
                <div className="mt-0.5 text-muted-foreground tabular-nums">
                  {`${formatClockTime(Number(wpisy.get(wybrany.date)!.sleptAt.slice(0, 2)), Number(wpisy.get(wybrany.date)!.sleptAt.slice(3, 5)), clock)} → ${formatClockTime(Number(wpisy.get(wybrany.date)!.wokeAt.slice(0, 2)), Number(wpisy.get(wybrany.date)!.wokeAt.slice(3, 5)), clock)} · ${formatDuration(wybrany.minutes)} h`}
                </div>
              </ChartTooltip>
            )}
          </>
        ) : (
          <>
        <div
          className={cn(
            "relative mt-auto flex items-end border-b border-border",
            zakres === "30" ? "gap-[3px]" : "gap-1",
          )}
          style={{ height: WYSOKOSC }}
          onMouseLeave={() => setNajechany(null)}
        >
          {/* Linia celu (przerywana) z podpisem */}
          <div
            className="absolute right-0 left-0 border-t-[1.5px] border-dashed border-[#eab308]"
            style={{ bottom: liniaCelu }}
          />
          {/* Podpis celu jako odznaka .bdg.ok tuż nad linią; nieprzezroczyste tło (bg-card) pod półprzezroczystym zielonym, by tekst był czytelny nad słupkiem */}
          <span className="absolute right-0 rounded-md bg-[#fde68a] px-1.5 py-0.5 text-xs font-semibold text-[#713f12]" style={{ bottom: liniaCelu - 2 }}>
            cel {celTekst} h
          </span>

          {bars.map((b, k) => {
            const opis = `${krotko(b.date)} · ${b.minutes === null ? "brak wpisu" : formatDuration(b.minutes)}`;
            const wysokosc =
              b.minutes === null
                ? 0
                : Math.round((b.minutes / skala) * WYSOKOSC);
            return (
              <div
                key={b.date}
                data-sleep-bar
                role="img"
                // Fokus tylko na słupkach z wpisem (pusty dzień nie ma dymka)
                tabIndex={b.minutes === null ? undefined : 0}
                aria-label={opis}
                onMouseEnter={(e) => setNajechany({ k, el: e.currentTarget })}
                onFocus={(e) => setNajechany({ k, el: e.currentTarget })}
                onBlur={() => setNajechany(null)}
                // Zaznaczenie (mysz/fokus) to pierścień w style, a fokus klawiatury osobny obrys
                className={cn(
                  "flex-1 cursor-default rounded-t-[3px] rounded-b-[1px] outline-none focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
                  b.met ? "bg-[#6b9a78]" : "bg-[#a7c4ae]",
                )}
                style={{
                  height: wysokosc,
                  boxShadow:
                    najechany?.k === k ? "0 0 0 2px var(--foreground)" : undefined,
                }}
              />
            );
          })}

          {najechany !== null && dymekTekst && (
            // Dymek nad słupkiem: dzień i data pogrubione, pod nimi czas i cel (dla czytników „wt 17.11 · 7:12 h snu · …”)
            <ChartTooltip anchor={najechany.el}>
              <div className="font-semibold tabular-nums">{dymekData}</div>
              <span className="sr-only"> · </span>
              <div className="mt-0.5 text-muted-foreground tabular-nums">
                {dymekTekst}
              </div>
            </ChartTooltip>
          )}
        </div>
        <div className="-mt-2.5 flex justify-between text-[11px] text-muted-foreground tabular-nums">
          <span>{krotko(bars[0].date)}</span>
          <span>{krotko(today)}</span>
        </div>
          </>
        )}

        <p role="status" className="m-0 min-h-5 text-xs text-muted-foreground">{status}</p>
        <div className="flex items-center justify-between gap-3 rounded-[10px] border border-black/[.07] bg-[#fafafa] px-3 py-2.5 text-xs text-muted-foreground tabular-nums">
          {ostatnia && minutyOstatniej !== null ? (
            <>
              <span aria-hidden="true" className="grid size-[30px] flex-none place-items-center rounded-lg bg-brand-soft text-[#3f7350]">
                <MoonIcon className="size-4" />
              </span>
              <span className="flex min-w-0 flex-1 flex-col">
                <b className="text-sm font-semibold text-foreground">{`Ostatnia noc · ${krotko(addDays(ostatnia.date, -1)).slice(0, 2)}/${krotko(ostatnia.date)}`}</b>
                <span className="text-[13px]">
                  {godziny} · <b className="font-semibold text-foreground">{formatDuration(minutyOstatniej)}</b>
                  {ostatnia.feeling == null ? "" : ` · samopoczucie ${ostatnia.feeling}/5`}
                </span>
              </span>
              {onOpenLast && (
                <Button size="sm" aria-label="Edytuj ostatnią noc" onClick={() => onOpenLast(ostatnia)}>
                  Edytuj
                </Button>
              )}
            </>
          ) : (
            <span>Brak wpisów snu.</span>
          )}
        </div>
      </div>
    </section>
  );
}
