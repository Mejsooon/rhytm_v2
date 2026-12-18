"use client";

// Statystyki biegu (CMRunStats): odczyt miesiąca, kilometry z 8 tygodni, tempo z przełącznikiem „Spokojne”,
// tabela biegów miesiąca i prawa kolumna (następny bieg z „Wydłuż”, rekordy, rodzaje). „Zapisz bieg” i klik w wiersz
// otwierają okna na tym ekranie; po zapisie ekran się odświeża.
import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

import { MONTHS } from "@/components/controls/calendar-math";
import { ModuleHeader } from "@/components/shell/module-header";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { minutesNow } from "@/features/calendar/load-calendar";
import { cn } from "@/lib/utils";
import type { SportData } from "./load-sport";
import { formatDuration, formatKm, formatPace, hhmm, plPlural, sportStatus, type SportItem } from "./model";
import { useExtendRun } from "./extend-run";
import { runContext } from "./overview-model";
import { PlanSteps } from "./plan-steps";
import { RunDialog } from "./run-dialog";
import { RunResultDialog } from "./run-result-dialog";
import { RunSteps } from "./run-steps";
import type { PlanPrefill } from "./sport-week";
import { runStats } from "./run-stats-model";
import { SportReadouts } from "./sport-readouts";
import { locative } from "./stats-model";
import { useSportClock } from "./use-sport-clock";
import { shortDay, formatNumber, weekModel, type ExtendableRun } from "./week-model";

const KARTA = "rounded-[12px] border border-black/[.07] bg-white shadow-xs";
const NAGLOWEK = "flex items-center justify-between gap-3 border-b border-black/[.07] px-6 py-4";
const WEJSCIE = "animate-[rh-rise_.6s_cubic-bezier(.16,1,.3,1)_both]";
// Przejście po przełączeniu „Spokojne” (rsSw): linie, wykres i punkty wjeżdżają z 8 px niżej; klasy w całości, żeby Tailwind je znalazł
const PRZEJSCIE =
  "[&_line]:animate-[rh-rise_.5s_cubic-bezier(.16,1,.3,1)_both] [&_path]:animate-[rh-rise_.5s_cubic-bezier(.16,1,.3,1)_both] [&>span]:animate-[rh-rise_.5s_cubic-bezier(.16,1,.3,1)_both] [&>span]:[animation-delay:.08s]";
const BTN_S = "h-8 px-3 text-[13.5px]";
const BTN_S_OBRYS = "h-8 border-black/10 bg-white px-3 text-[13.5px] hover:bg-[#f6f6f6] hover:text-foreground";
const ZNACZEK = "inline-flex h-[22px] items-center gap-1.5 rounded-[4px] px-2 text-xs font-medium whitespace-nowrap before:size-1.5 before:rounded-[2px] before:bg-current";
const KOLOR = "#c2410c";

// Wysokość najwyższego słupka (px) i dolny odstęp kolumny (etykieta + przerwa), od którego liczy się linia celu
const SLUPEK = 170;
const DOL = 18;

// Oś tempa dopasowana do danych: krok 30 s (przy rozrzuconych wartościach 1, 2, 5 albo 10 min), zapas 15 s, najwyżej 6 podziałek
function osTempa(paces: number[]) {
  const min = Math.min(...paces);
  const max = Math.max(...paces);
  let os = { lo: 0, hi: 0, krok: 30 };
  for (const krok of [30, 60, 120, 300, 600]) {
    const lo = Math.floor((min - 15) / krok) * krok;
    // Co najmniej trzy podziałki, żeby jeden bieg też miał oś
    const hi = Math.max(Math.ceil((max + 15) / krok) * krok, lo + 2 * krok);
    os = { lo, hi, krok };
    if ((hi - lo) / krok <= 5) break;
  }
  return { ...os, ticks: Array.from({ length: (os.hi - os.lo) / os.krok + 1 }, (_, k) => os.lo + k * os.krok) };
}

export function RunStats({ data }: { data: SportData }) {
  const router = useRouter();
  const { profile, items, today } = data;
  const clock = useSportClock({ today, nowMin: data.nowMin, timezone: profile.timezone });
  const [spokojne, setSpokojne] = useState(false);
  // Po każdym przełączeniu wykres montuje się od nowa, co odtwarza animację przejścia
  const [przelaczenia, setPrzelaczenia] = useState(0);
  const [okno, setOkno] = useState<{ kind: "new" } | { kind: "plan"; prefill: PlanPrefill } | { kind: "edit"; item: SportItem } | null>(null);
  const [wydluza, setWydluza] = useState(false);
  const extendRunTo = useExtendRun();

  const stat = useMemo(() => runStats(items, profile, clock, spokojne), [items, profile, clock, spokojne]);
  const status = (i: SportItem) => sportStatus(i, clock);
  const goalKm = profile.kmGoalOn && profile.weeklyKmGoal > 0 ? profile.weeklyKmGoal : null;
  const nazwa = MONTHS[Number(today.slice(5, 7)) - 1];
  const dniMiesiaca = new Date(Date.UTC(Number(today.slice(0, 4)), Number(today.slice(5, 7)), 0)).getUTCDate();
  const brakBiegow = !items.some((i) => i.kind === "run");

  const bieguMiesiaca = stat.rows.filter((i) => status(i) !== "missed").length;
  const kmMiesiaca = stat.kinds.reduce((a, k) => a + k.km, 0);

  const nowyBieg = () => setOkno({ kind: "new" });
  const zamknij = () => setOkno(null);
  const odswiez = () => router.refresh();

  // „Wydłuż do X km”: wspólny zapis z ekranem Sport, z „Cofnij”
  async function wydluz(i: ExtendableRun, km: number) {
    if (wydluza) return;
    setWydluza(true);
    await extendRunTo(i, km, weekModel(items, profile, clock).goals);
    setWydluza(false);
  }

  // Godzina „teraz” w strefie profilu, w dół do 15 min
  const godzinaTeraz = () => {
    const min = minutesNow(profile.timezone);
    return hhmm(min - (min % 15));
  };

  // Wykres km: skala mieści cel i najwyższy słupek z zapasem
  const maxKm = Math.max(1, goalKm ?? 0, ...stat.weeks.map((w) => w.km + w.plannedKm)) * 1.2;
  const px = (km: number) => (km > 0 ? Math.max(2, (km / maxKm) * SLUPEK) : 0);

  // Wykres tempa
  const punkty = stat.pace.points;
  const os = punkty.length > 0 ? osTempa([...punkty.map((p) => p.paceS), ...(stat.pace.avgS === null ? [] : [stat.pace.avgS])]) : null;
  const y = (s: number) => (os ? (s - os.lo) / (os.hi - os.lo) : 0);
  const x = (date: string) => (Number(date.slice(8, 10)) - 1) / (dniMiesiaca - 1);
  const dniOsi = [1, 8, 15, 22, dniMiesiaca];
  const dm = (date: string) => `${Number(date.slice(8, 10))}.${date.slice(5, 7)}`;

  const nast = stat.next;
  const luka = stat.gap;
  const wydluzanie = luka?.action.kind === "extend" ? luka.action : null;
  // Wydłużany jest następny bieg: tekst z makiety; inny bieg tygodnia: tekst luki z nazwą biegu
  const opisNastepnego =
    wydluzanie && nast && wydluzanie.item.key === nast.key
      ? `Do celu tygodnia brakuje ${formatNumber(wydluzanie.toKm - (nast.distanceKm ?? 0))} km. Wydłuż ten bieg do ${formatNumber(wydluzanie.toKm)} km albo dołóż krótki rozruch.`
      : (luka?.text ?? (nast ? "Plan tygodnia nie ma luk w kilometrach." : "Nie ma zaplanowanego biegu."));

  return (
    <div data-testid="web-bieg" className="flex min-w-0 flex-col">
      <ModuleHeader title="Bieg" webParent="Sport" webParentHref="/sport" />

      <div className="box-border flex w-full flex-col gap-4 px-7 pt-6 pb-10">
        <div className={cn("flex flex-wrap items-end justify-between gap-4", WEJSCIE)}>
          <div>
            <span className="kk">{`:: 01 · Sport · bieg · ${nazwa} ${today.slice(0, 4)}`}</span>
            <h2 className="m-0 mt-1.5 font-[family-name:var(--font-dm-sans)] text-[44px] leading-[46px] font-medium tracking-[-.04em]">
              Bieg<span className="text-[#8a8a86]"> / statystyki</span>
            </h2>
            {!brakBiegow && (
              <p className="m-0 mt-1.5 text-sm leading-5 text-[#52525b]">
                {`${plPlural(bieguMiesiaca, "bieg", "biegi", "biegów")} w ${locative(today)} · ${formatKm(kmMiesiaca)} km${goalKm ? ` · cel tygodnia ${formatNumber(goalKm)} km` : ""}`}
              </p>
            )}
          </div>
          <div className="flex items-center gap-2">
            <Button asChild variant="outline" className={BTN_S_OBRYS}>
              <Link href="/sport">← Sport</Link>
            </Button>
            {!brakBiegow && (
              <Button className={BTN_S} onClick={nowyBieg}>
                Zapisz bieg
              </Button>
            )}
          </div>
        </div>

        {brakBiegow ? (
          <section aria-label="Brak biegów" className={cn(KARTA, "flex flex-col items-center gap-3 px-6 py-16 text-center", WEJSCIE)}>
            <b className="text-base font-medium">Nie ma jeszcze zapisanych biegów</b>
            <p className="m-0 max-w-[420px] text-sm leading-5 text-[#52525b]">
              Po pierwszym biegu pojawią się tu kilometry z tygodni, tempo, tabela miesiąca i rekordy.
            </p>
            <Button className={BTN_S} onClick={nowyBieg}>
              Zapisz bieg
            </Button>
          </section>
        ) : (
          <TooltipProvider>
            <div className={cn("[animation-delay:40ms]", WEJSCIE)}>
              <SportReadouts goals={[]} month={stat.readouts.map((r) => ({ ...r, note: r.sub, sub: "" }))} />
            </div>

            <div className="grid grid-cols-[minmax(0,1fr)_340px] items-start gap-4 max-[1100px]:grid-cols-1">
              <div className="flex min-w-0 flex-col gap-4">
                <section aria-labelledby="bieg-km" className={cn(KARTA, "[animation-delay:80ms]", WEJSCIE)}>
                  <div className={NAGLOWEK}>
                    <span id="bieg-km" className="kk whitespace-nowrap">
                      :: 02 · <b>Kilometry tygodniowo</b> · 8 tygodni
                    </span>
                    <span className="kk inline-flex gap-3 whitespace-nowrap">
                      <span className="inline-flex items-center gap-1.5">
                        <i className="size-2 rounded-[2px]" style={{ background: KOLOR }} />
                        zrobione
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <i className="size-2 rounded-[2px] bg-[#f3c7a8]" />w planie
                      </span>
                      {goalKm && (
                        <span className="inline-flex items-center gap-1.5">
                          <i className="h-0 w-3 border-t border-dashed border-[#71717a]" />
                          {`cel ${formatNumber(goalKm)} km`}
                        </span>
                      )}
                    </span>
                  </div>
                  <div className="px-6 py-4">
                    <div
                      role="img"
                      aria-label={`Kilometry tygodniowo: ${stat.weeks.map((w) => `${w.current ? "ten tydzień" : w.label} ${formatKm(w.km)}${w.plannedKm > 0 ? `, w planie ${formatKm(w.plannedKm)}` : ""}`).join("; ")}`}
                      className="relative grid h-[220px] grid-cols-8 items-end gap-3"
                    >
                      {goalKm && (
                        <span className="absolute inset-x-0 z-1 border-t border-dashed border-[#71717a]" style={{ bottom: DOL + (goalKm / maxKm) * SLUPEK }}>
                          <em className="absolute -top-4 right-0 bg-white px-0.5 font-mono text-[11px] text-muted-foreground not-italic">{formatNumber(goalKm)}</em>
                        </span>
                      )}
                      {stat.weeks.map((w, i) => (
                        <div
                          key={w.label}
                          title={`${w.label}: ${formatKm(w.km)} km${w.plannedKm > 0 ? `, w planie ${formatNumber(w.plannedKm)} km` : ""}`}
                          className="flex h-full min-w-0 flex-col items-center justify-end gap-1"
                        >
                          <span className="relative z-2 bg-white px-0.5 font-mono text-[11px] leading-[14px] whitespace-nowrap text-[#52525b]">
                            {w.plannedKm > 0 ? `${formatNumber(w.km)} + ${formatNumber(w.plannedKm)}` : formatKm(w.km)}
                          </span>
                          <span className="flex w-full max-w-[36px] flex-col-reverse">
                            <i
                              className="block w-full origin-bottom animate-[rh-grow_.8s_cubic-bezier(.16,1,.3,1)_backwards] rounded-t-[3px]"
                              style={{ height: px(w.km), background: KOLOR, animationDelay: `${150 + 60 * i}ms` }}
                            />
                            <i
                              className="block w-full origin-bottom animate-[rh-grow_.8s_cubic-bezier(.16,1,.3,1)_backwards] rounded-[3px] bg-[#f3c7a8]"
                              style={{ height: px(w.plannedKm), animationDelay: `${150 + 60 * i}ms` }}
                            />
                          </span>
                          <span className={cn("font-mono bg-white px-0.5 text-[11px] leading-[14px] whitespace-nowrap", w.current ? "font-medium text-[#18181b]" : "text-muted-foreground")}>
                            {w.label}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                </section>

                <section aria-labelledby="bieg-tempo" className={cn(KARTA, "[animation-delay:120ms]", WEJSCIE)}>
                  <div className={NAGLOWEK}>
                    <span id="bieg-tempo" className="kk whitespace-nowrap">
                      :: 03 · <b>Tempo</b> · min/km · {nazwa}
                    </span>
                    <div role="group" aria-label="Rodzaj biegu" className="inline-flex overflow-hidden rounded-md border border-input bg-white shadow-xs">
                      {(
                        [
                          ["Wszystkie", false],
                          ["Spokojne", true],
                        ] as const
                      ).map(([t, e]) => (
                        <button
                          key={t}
                          type="button"
                          aria-pressed={spokojne === e}
                          onClick={() => {
                            if (spokojne === e) return;
                            setSpokojne(e);
                            setPrzelaczenia((n) => n + 1);
                          }}
                          className="h-8 cursor-pointer border-0 border-l border-input bg-white px-3 text-[13.5px] text-[#52525b] outline-none transition-[background,color,box-shadow] duration-200 first:border-l-0 focus-visible:shadow-focus aria-pressed:bg-black/[.06] aria-pressed:font-medium aria-pressed:text-[#18181b]"
                        >
                          {t}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="px-6 py-4">
                    {os ? (
                      <>
                        <div className="grid h-[200px] grid-cols-[40px_minmax(0,1fr)] grid-rows-[minmax(0,1fr)] gap-2">
                          <div aria-hidden="true" className="flex flex-col justify-between font-mono text-[11px] text-muted-foreground">
                            {os.ticks.map((t) => (
                              <span key={t}>{formatPace(t)}</span>
                            ))}
                          </div>
                          <div
                            key={przelaczenia}
                            className={cn(
                              "relative",
                              przelaczenia > 0 && PRZEJSCIE,
                            )}
                          >
                            <svg
                              viewBox="0 0 600 180"
                              preserveAspectRatio="none"
                              role="img"
                              aria-label={`Tempo biegów w miesiącu ${nazwa}: ${punkty.map((p) => `${dm(p.item.date)} ${formatPace(p.paceS)}`).join(", ")}`}
                              className="absolute inset-0 block size-full"
                            >
                              {os.ticks.slice(1, -1).map((t) => (
                                <line key={t} x1="0" x2="600" y1={y(t) * 180} y2={y(t) * 180} stroke="rgba(0,0,0,.06)" vectorEffect="non-scaling-stroke" />
                              ))}
                              {stat.pace.avgS !== null && (
                                <line x1="0" x2="600" y1={y(stat.pace.avgS) * 180} y2={y(stat.pace.avgS) * 180} stroke="#a1a1aa" strokeDasharray="4 4" vectorEffect="non-scaling-stroke" />
                              )}
                              <path
                                d={punkty.map((p, k) => `${k ? "L" : "M"}${(x(p.item.date) * 600).toFixed(1)} ${(y(p.paceS) * 180).toFixed(1)}`).join(" ")}
                                fill="none"
                                stroke={KOLOR}
                                strokeWidth="2"
                                strokeLinejoin="round"
                                vectorEffect="non-scaling-stroke"
                              />
                            </svg>
                            {punkty.map((p) => (
                              <Tooltip key={p.item.key}>
                                <TooltipTrigger asChild>
                                  <span
                                    tabIndex={0}
                                    className={cn(
                                      "absolute -mt-[5px] -ml-[5px] size-2.5 cursor-default rounded-full border-2 bg-white outline-none focus-visible:shadow-focus",
                                      p.best && "bg-[#c2410c]",
                                    )}
                                    style={{ left: `${x(p.item.date) * 100}%`, top: `${y(p.paceS) * 100}%`, borderColor: KOLOR }}
                                  >
                                    <em
                                      className={cn(
                                        "absolute left-1/2 -translate-x-1/2 bg-white px-0.5 font-mono text-[11px] whitespace-nowrap text-[#52525b] not-italic",
                                        // Przy górnej krawędzi podpis idzie pod punkt
                                        y(p.paceS) < 0.14 ? "top-3" : "bottom-3",
                                        p.best && "font-semibold text-[#c2410c]",
                                      )}
                                    >
                                      {formatPace(p.paceS)}
                                    </em>
                                  </span>
                                </TooltipTrigger>
                                <TooltipContent side="top" className="text-xs">
                                  {`${dm(p.item.date)} · ${p.item.title} · ${formatPace(p.paceS)} /km`}
                                </TooltipContent>
                              </Tooltip>
                            ))}
                            {stat.pace.avgS !== null && (
                              <span className="kk absolute right-0 -translate-y-[120%] bg-white px-1" style={{ top: `${y(stat.pace.avgS) * 100}%` }}>
                                {`średnio ${formatPace(stat.pace.avgS)} /km`}
                              </span>
                            )}
                          </div>
                        </div>
                        <div aria-hidden="true" className="relative mt-2 ml-12 h-4 font-mono text-[11px] text-muted-foreground">
                          {dniOsi.map((d, k) => (
                            <span
                              key={d}
                              className={cn("absolute whitespace-nowrap", k === 0 ? "" : k === dniOsi.length - 1 ? "-translate-x-full" : "-translate-x-1/2")}
                              style={{ left: `${((d - 1) / (dniMiesiaca - 1)) * 100}%` }}
                            >
                              {`${d} ${nazwa.slice(0, 3)}`}
                            </span>
                          ))}
                        </div>
                      </>
                    ) : (
                      <p className="m-0 grid h-[220px] place-items-center text-center text-sm text-[#52525b]">
                        {spokojne ? "W tym miesiącu nie ma spokojnych biegów z czasem." : "W tym miesiącu nie ma biegów z czasem."}
                      </p>
                    )}
                  </div>
                </section>

                <section aria-labelledby="bieg-tabela" className={cn(KARTA, "overflow-hidden [animation-delay:160ms]", WEJSCIE)}>
                  <div className={NAGLOWEK}>
                    <span id="bieg-tabela" className="kk whitespace-nowrap">
                      :: 04 · <b>Biegi</b> · {nazwa}
                    </span>
                    <span className="kk whitespace-nowrap">{`${plPlural(bieguMiesiaca, "bieg", "biegi", "biegów")} · ${formatKm(kmMiesiaca)} km`}</span>
                  </div>
                  {stat.rows.length > 0 ? (
                    <table className="w-full border-collapse text-sm">
                      <thead>
                        <tr className="[&_th]:h-10 [&_th]:border-b [&_th]:border-black/[.07] [&_th]:px-2 [&_th]:text-left [&_th]:font-medium [&_th.r]:text-right [&_th:first-child]:pl-6 [&_th:last-child]:pr-6">
                          <th>Data</th>
                          <th>Bieg</th>
                          <th className="r">Dystans</th>
                          <th className="r">Czas</th>
                          <th className="r">Tempo</th>
                          <th className="r">Wysiłek</th>
                        </tr>
                      </thead>
                      <tbody className="[&_td]:h-11 [&_td]:border-b [&_td]:border-black/[.07] [&_td]:px-2 [&_td.m]:font-mono [&_td.m]:text-[12.5px] [&_td.r]:text-right [&_td:first-child]:pl-6 [&_td:last-child]:pr-6 [&_tr:last-child_td]:border-b-0">
                        {stat.rows.map((i) => {
                          const st = status(i);
                          const trwa = st === "live" || st === "toConfirm";
                          const zrobiony = st === "done";
                          return (
                            <tr
                              key={i.key}
                              onClick={() => setOkno({ kind: "edit", item: i })}
                              className={cn("cursor-pointer hover:bg-[#fafaf8]", trwa && "bg-[rgba(208,104,42,.05)] hover:bg-[rgba(208,104,42,.08)]")}
                            >
                              <td className="m whitespace-nowrap">{shortDay(i.date)}</td>
                              <td>
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setOkno({ kind: "edit", item: i });
                                  }}
                                  className="mr-2 cursor-pointer rounded-sm border-0 bg-transparent p-0 font-[inherit] text-[inherit] font-medium outline-none focus-visible:shadow-focus"
                                >
                                  {i.title}
                                </button>
                                {zrobiony && stat.recordKeys.includes(i.key) && <span className={cn(ZNACZEK, "bg-[rgba(63,115,80,.1)] text-[#2f5239]")}>rekord</span>}
                                {st === "live" && <span className={cn(ZNACZEK, "bg-[rgba(208,138,42,.14)] text-[#7a5a06]")}>trwa</span>}
                                {st === "toConfirm" && <span className={cn(ZNACZEK, "bg-[rgba(208,138,42,.14)] text-[#7a5a06]")}>do potwierdzenia</span>}
                                {st === "missed" && <span className={cn(ZNACZEK, "bg-[rgba(180,35,24,.08)] text-[#b42318]")}>niezrobiony</span>}
                              </td>
                              <td className="r m whitespace-nowrap">
                                {zrobiony && i.distanceKm ? `${formatKm(i.distanceKm)} km` : trwa && i.distanceKm ? `plan ${formatNumber(i.distanceKm)} km` : "—"}
                              </td>
                              <td className="r m">{zrobiony && i.durationS ? formatDuration(i.durationS) : "—"}</td>
                              <td className="r m whitespace-nowrap">{zrobiony && i.distanceKm && i.durationS ? `${formatPace(i.durationS / i.distanceKm)} /km` : "—"}</td>
                              <td className="r m">{zrobiony && i.difficulty ? `${i.difficulty}/10` : "—"}</td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  ) : (
                    <p className="m-0 px-6 py-8 text-center text-sm text-[#52525b]">W tym miesiącu nie ma jeszcze biegów.</p>
                  )}
                </section>
              </div>

              <div className="flex min-w-0 flex-col gap-4">
                <section aria-labelledby="bieg-nastepny" className={cn(KARTA, "[animation-delay:100ms]", WEJSCIE)}>
                  <div className={NAGLOWEK}>
                    <span id="bieg-nastepny" className="kk">
                      :: 05 · <b>Następny bieg</b>
                    </span>
                    {nast && <span className="kk whitespace-nowrap">{shortDay(nast.date)}</span>}
                  </div>
                  <div className="flex flex-col gap-2.5 px-6 py-4">
                    {nast && <b className="text-base font-semibold">{`${nast.title}${nast.distanceKm ? ` · plan ${formatNumber(nast.distanceKm)} km` : ""}`}</b>}
                    <span className="text-sm leading-5 text-[#52525b]">{opisNastepnego}</span>
                    <div className="flex items-center gap-2">
                      {wydluzanie ? (
                        <Button className={BTN_S} disabled={wydluza} onClick={() => void wydluz(wydluzanie.item, wydluzanie.toKm)}>
                          {`Wydłuż do ${formatNumber(wydluzanie.toKm)} km`}
                        </Button>
                      ) : (
                        (luka?.action.kind === "plan" || !nast) && (
                          <Button className={BTN_S} onClick={() => setOkno({ kind: "plan", prefill: { kind: "run" } })}>
                            Zaplanuj bieg
                          </Button>
                        )
                      )}
                      <Button asChild variant="ghost" className={BTN_S}>
                        <Link href={`/kalendarz?widok=tydzien&data=${today}`}>W kalendarzu →</Link>
                      </Button>
                    </div>
                  </div>
                </section>

                <section aria-labelledby="bieg-rekordy" className={cn(KARTA, "[animation-delay:140ms]", WEJSCIE)}>
                  <div className={NAGLOWEK}>
                    <span id="bieg-rekordy" className="kk">
                      :: 06 · <b>Rekordy</b>
                    </span>
                    <span className="kk">wszystkie biegi</span>
                  </div>
                  {stat.records.length > 0 ? (
                    <table className="w-full border-collapse text-sm">
                      <tbody className="[&_td]:h-[52px] [&_td]:border-b [&_td]:border-black/[.07] [&_td]:px-2 [&_td:first-child]:pl-6 [&_td:last-child]:pr-6 [&_tr:last-child_td]:border-b-0">
                        {stat.records.map((r) => (
                          <tr key={r.label}>
                            <td>
                              <span className="block text-sm leading-5">{r.label}</span>
                              <small className="block font-mono text-[11.5px] leading-4 text-muted-foreground">{r.when}</small>
                            </td>
                            <td className="text-right font-mono text-[13px] font-medium whitespace-nowrap">{r.value}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  ) : (
                    <p className="m-0 px-6 py-6 text-sm text-[#52525b]">Rekordy pojawią się po pierwszym zapisanym biegu.</p>
                  )}
                </section>

                <section aria-labelledby="bieg-rodzaje" className={cn(KARTA, "[animation-delay:180ms]", WEJSCIE)}>
                  <div className={NAGLOWEK}>
                    <span id="bieg-rodzaje" className="kk">
                      :: 07 · <b>Rodzaje biegów</b>
                    </span>
                    <span className="kk whitespace-nowrap">{nazwa} · km</span>
                  </div>
                  <div className="px-6 py-4">
                    {stat.kinds.length > 0 ? (
                      stat.kinds.map((k) => (
                        <div key={k.label} className="grid h-9 grid-cols-[90px_minmax(0,1fr)_64px] items-center gap-2.5 text-sm">
                          <span>{k.label}</span>
                          <span className="relative block h-2 overflow-hidden rounded-full bg-[rgba(194,65,12,.15)]">
                            <i className="block h-full rounded-full" style={{ width: `${(k.km / kmMiesiaca) * 100}%`, background: KOLOR }} />
                          </span>
                          <b className="text-right font-mono text-[12.5px] font-medium">{`${formatKm(k.km)} km`}</b>
                        </div>
                      ))
                    ) : (
                      <p className="m-0 text-sm text-[#52525b]">W tym miesiącu nie ma jeszcze zrobionych biegów.</p>
                    )}
                  </div>
                </section>
              </div>
            </div>
          </TooltipProvider>
        )}
      </div>

      {okno?.kind === "new" && (
        <RunSteps
          date={today}
          start={godzinaTeraz()}
          today={today}
          profile={profile}
          items={items}
          {...runContext(items, profile, today)}
          onPlan={(prefill) => setOkno({ kind: "plan", prefill })}
          onSaved={odswiez}
          onClose={zamknij}
        />
      )}
      {okno?.kind === "plan" && <PlanSteps prefill={okno.prefill} data={{ ...data, nowMin: clock.nowMin }} onSaved={odswiez} onClose={zamknij} />}
      {/* Plan, którego pora już przyszła (trwa, do potwierdzenia, niezrobiony), dostaje okno wyniku; reszta edycję */}
      {okno?.kind === "edit" &&
        (okno.item.planned && status(okno.item) !== "planned" ? (
          <RunResultDialog item={okno.item} mode="save" data={data} onSaved={odswiez} onClose={zamknij} />
        ) : (
          <RunDialog
            item={okno.item}
            date={okno.item.date}
            start={hhmm(okno.item.startMin)}
            today={today}
            profile={profile}
            {...runContext(items, profile, today, okno.item.key)}
            onSaved={odswiez}
            onClose={zamknij}
          />
        ))}
    </div>
  );
}
