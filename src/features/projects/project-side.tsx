"use client";

// Prawa kolumna projektu (CMProject, aside): 04 czas z Kalendarza, 05 bloki, 06 kondycja ze spalaniem, 07 dziennik
import { useState } from "react";
import Link from "next/link";

import { MIESIACE } from "@/components/controls/calendar-math";
import { weekdayOf } from "@/features/calendar/view-range";
import { hm } from "@/features/learn/model";
import { plPlural } from "@/features/sport/model";
import { Wynik } from "@/features/sport/sport-readouts";
import { formatClockTime } from "@/lib/time/timezones";
import { cn } from "@/lib/utils";
import { ConditionBadge } from "./condition-badge";
import { BrakDat } from "./milestones";
import { burndown, condition, DNI, dm, dniOd, planFor, projectAxis, relDays, ulamek, windowStart, type Condition, type Project, type ProjectsData } from "./model";
import { NAGLOWEK, PANEL } from "./portfolio-side";

const STOPKA = "m-0 flex items-center gap-1.5 border-t border-black/[.07] px-6 py-3 font-mono text-[11.5px] leading-5 whitespace-nowrap text-muted-foreground";
const LINK = "ml-auto rounded-sm font-sans text-[13px] font-medium text-[#3f7350] no-underline underline-offset-3 outline-none hover:underline focus-visible:shadow-focus";
const LEGENDA = "flex gap-3.5 px-6 pt-3 pb-4 font-mono text-[11px] leading-5 tracking-[.06em] whitespace-nowrap text-muted-foreground uppercase *:inline-flex *:items-center *:gap-1.5";
const PUSTO = "m-0 px-6 pt-3 pb-4 text-[13px] leading-[18px] text-[#52525b]";
// Kolor kondycji jak w makiecie; oddany i gotowy są zielone
export const KOLOR_KONDYCJI: Record<Condition["key"], string> = { ok: "#3f7350", all: "#3f7350", done: "#3f7350", risk: "#c2410c", late: "#b42318", new: "#2643a8", none: "#52525b" };
const NAJBLIZSZE = 6;

const godzin = (min: number) => `${ulamek(min / 60)} h`;

function Naglowek({ id, nr, tytul, children }: { id: string; nr: string; tytul: string; children?: React.ReactNode }) {
  return (
    <div className={NAGLOWEK}>
      <span id={id} className="kk whitespace-nowrap">
        {`:: ${nr} · `}
        <b>{tytul}</b>
      </span>
      {children}
    </div>
  );
}

export function ProjectSide({ data, project: p, onEdit }: { data: ProjectsData; project: Project; onEdit: (() => void) | undefined }) {
  return (
    <aside className="flex min-w-0 flex-col gap-4">
      <Czas p={p} />
      <Bloki data={data} p={p} />
      <Kondycja data={data} p={p} onEdit={onEdit} />
      <Dziennik p={p} />
    </aside>
  );
}

function Czas({ p }: { p: Project }) {
  const plan = p.planHours * 60;
  // Plan z okna projektu dotyczy bieżącego tygodnia, wcześniejsze mają ten, który wtedy obowiązywał
  const tygodnie = p.weeks.map((w, i) => ({ ...w, plan: i === p.weeks.length - 1 ? plan : planFor(p, w.from) }));
  const teraz = tygodnie.at(-1)?.done ?? 0;
  const procent = Math.round((teraz / plan) * 100);
  // Skala co najmniej 10 h, z zapasem nad planem
  const skala = Math.max(600, ...tygodnie.map((w) => Math.max(w.done, (w.plan ?? 0) + 60)));
  const razem = tygodnie.reduce((a, w) => a + w.done, 0);
  const planOd = p.planHistory.at(-1)?.from;

  return (
    <section aria-labelledby="cz-t" className={cn(PANEL, "[animation-delay:100ms]")}>
      <Naglowek id="cz-t" nr="04" tytul="Czas z Kalendarza">
        <span className="kk">6 tyg.</span>
      </Naglowek>
      <div className="flex items-center justify-between gap-2 px-6 pt-4">
        <Wynik v={hm(teraz)} u={`/ ${p.planHours} h w tym tygodniu`} czas />
        <span className={cn("inline-flex h-6 items-center rounded-md px-[9px] text-xs font-medium tabular-nums", procent >= 60 ? "bg-[#ecf5ee] text-[#2f5239]" : "bg-[#f4f4f5] text-[#52525b]")}>{`${procent}%`}</span>
      </div>
      <div
        role="img"
        aria-label={`Czas pracy w 6 tygodniach: ${tygodnie.map((w) => hm(w.done)).join(", ")}; plan w tym tygodniu ${p.planHours} h`}
        className="mx-6 mt-3.5 grid h-[150px] grid-cols-6 gap-2.5"
      >
        {tygodnie.map((w, i) => {
          const biezacy = i === tygodnie.length - 1;
          const wysokosc = (w.done / skala) * 100;
          return (
            <div key={w.from} className="flex min-w-0 flex-col gap-1.5">
              <span className={cn("relative flex-1 rounded-[4px] bg-black/[.035]", biezacy && "shadow-[inset_0_0_0_1px_rgba(63,115,80,.45)]")}>
                {w.plan !== null && <u className="absolute -inset-x-[3px] z-1 h-0 border-t-[1.5px] border-dashed border-[#18181b]" style={{ bottom: `${(w.plan / skala) * 100}%` }} />}
                <i
                  className={cn(
                    "absolute inset-x-0 bottom-0 origin-bottom animate-[rh-grow_.7s_cubic-bezier(.16,1,.3,1)_both] rounded-[3px]",
                    w.plan !== null && w.done < w.plan ? "bg-[#a9c7b2]" : "bg-[#3f7350]",
                  )}
                  style={{ height: `${wysokosc}%`, animationDelay: `${200 + i * 60}ms` }}
                />
                <em className="absolute inset-x-0 text-center font-mono text-[11px] leading-3 text-[#3f3f46] not-italic" style={{ bottom: `calc(${wysokosc}% + 3px)` }}>
                  {w.done ? hm(w.done) : "0"}
                </em>
              </span>
              <span className={cn("text-center font-mono text-[11px] leading-3 tracking-[.04em]", biezacy ? "font-medium text-[#18181b]" : "text-muted-foreground")}>{dm(w.from)}</span>
            </div>
          );
        })}
      </div>
      <div className={LEGENDA}>
        <span>
          <i aria-hidden="true" className="size-2 rounded-[2px] bg-[#3f7350]" />
          wykonanie
        </span>
        <span>
          <i aria-hidden="true" className="size-2 rounded-[2px] bg-[#a9c7b2]" />
          przed planem
        </span>
        <span>
          <i aria-hidden="true" className="w-3 border-t-[1.5px] border-dashed border-[#18181b]" />
          {`plan ${p.planHours} h`}
        </span>
      </div>
      <p className={STOPKA}>
        <span>
          {"6 tyg. · "}
          <b className="font-medium text-[#18181b]">{hm(razem)}</b>
          {planOd && ` · plan od ${dm(planOd)}`}
        </span>
        <Link href="/kalendarz" className={LINK}>
          Kalendarz →
        </Link>
      </p>
    </section>
  );
}

function Bloki({ data, p }: { data: ProjectsData; p: Project }) {
  const razem = p.future.reduce((a, b) => a + b.endMin - b.startMin, 0);
  const reszta = p.future.length - NAJBLIZSZE;
  const godzina = (min: number) => formatClockTime(Math.floor(min / 60), min % 60, data.clock);
  const godziny = (b: { startMin: number; endMin: number }) => `${godzina(b.startMin)}–${godzina(b.endMin)}`;

  return (
    <section aria-labelledby="bl-t" className={cn(PANEL, "[animation-delay:140ms]")}>
      <Naglowek id="bl-t" nr="05" tytul="Bloki projektu">
        <span className="kk">{`${p.future.length} · ${godzin(razem)}`}</span>
      </Naglowek>
      {p.future.length === 0 ? (
        <p className={PUSTO}>Brak zaplanowanych bloków.</p>
      ) : (
        <ol className="m-0 flex list-none flex-col gap-1 px-6 pt-2 pb-3">
          {p.future.slice(0, NAJBLIZSZE).map((b, i) => (
            <li
              key={`${b.blockId} ${b.date} ${b.startMin}`}
              className="-mx-2 grid animate-[rh-rise_.4s_cubic-bezier(.16,1,.3,1)_both] grid-cols-[40px_minmax(0,1fr)_auto] items-center gap-2.5 rounded-md px-2 py-1.5 hover:bg-[#fafafa]"
            >
              <span className={cn("flex flex-col items-center rounded-[3px] border py-1 font-mono leading-none", i === 0 ? "border-[#ecd77d] bg-[#fffbea]" : "border-black/[.07]")}>
                <em className="text-[11px] tracking-[.06em] text-muted-foreground uppercase not-italic">{MIESIACE[Number(b.date.slice(5, 7)) - 1].slice(0, 3)}</em>
                <b className="mt-0.5 text-[15px] leading-none font-medium">{b.date.slice(8)}</b>
              </span>
              <span className="flex min-w-0 flex-col">
                <b title={b.taskTitle ?? b.title} className="truncate text-[13px] leading-[18px] font-medium">
                  {b.taskTitle ?? b.title}
                </b>
                <span className="truncate text-xs leading-4 text-[#52525b]">{`${b.date === data.today ? "dziś" : DNI[weekdayOf(b.date)]} · ${godziny(b)}`}</span>
              </span>
              <span className={cn("inline-flex h-[22px] items-center rounded-md px-2 font-mono text-[11.5px] font-medium whitespace-nowrap", i === 0 ? "bg-[#fdf4d7] text-[#7a5a06]" : "bg-[#f4f4f5] text-[#52525b]")}>
                {godzin(b.endMin - b.startMin)}
              </span>
            </li>
          ))}
          {reszta > 0 && <li className="pt-1 text-xs leading-4 text-[#52525b]">{`i jeszcze ${plPlural(reszta, "blok", "bloki", "bloków")} w Kalendarzu`}</li>}
        </ol>
      )}
      <div className="flex flex-col gap-2 border-t border-black/[.07] px-6 pt-3 pb-3.5">
        <span className="kk">Zrobione w tym tygodniu</span>
        {p.doneWeek.map((b) => (
          <div key={b.key} className="flex items-baseline gap-2.5">
            <span title={b.title} className="min-w-0 flex-1 truncate text-[13px] leading-[18px]">
              {b.title}
            </span>
            <span className="font-mono text-xs leading-4 whitespace-nowrap text-[#52525b]">{`${DNI[weekdayOf(b.date)]} ${godziny(b)}`}</span>
            <b className="font-mono text-[12.5px] leading-5 font-medium whitespace-nowrap">{godzin(b.endMin - b.startMin)}</b>
          </div>
        ))}
        {p.doneWeek.length === 0 && <span className="text-[13px] leading-[18px] text-[#52525b]">Jeszcze nic.</span>}
      </div>
      <p className={STOPKA}>
        liczą się zrobione
        {/* Kalendarz przypina nowe bloki tylko do projektów w toku i planowanych */}
        {(p.status === "wip" || p.status === "plan") && (
          <Link href={`/kalendarz?projekt=${p.id}`} className={LINK}>
            Zaplanuj blok
          </Link>
        )}
      </p>
    </section>
  );
}

function Kondycja({ data, p, onEdit }: { data: ProjectsData; p: Project; onEdit: (() => void) | undefined }) {
  const { today } = data;
  const c = condition(p, today);
  const kolor = { color: KOLOR_KONDYCJI[c.key] };
  const oceniane = c.key === "ok" || c.key === "risk" || c.key === "late";
  const tempo = c.evalOn
    ? `ocena od ${dm(c.evalOn)}`
    : // Poniżej 7 dni tempo nic nie mówi; przy „Po terminie” liczy się z niego prognoza
      c.total === 0 || (c.span < 7 && c.key !== "late")
      ? "—"
      : `${ulamek(c.tempo)} zad./tydz.`;
  const okno = windowStart(c, today);
  const oddany = p.finishedOn ? `oddany ${dm(p.finishedOn)}` : "oddany";
  const wiersze: [nazwa: string, wartosc: string, zKolorem?: boolean][] = [
    ["Tempo", tempo],
    // Przed startem okno tempa leży w przyszłości
    ...(okno <= today ? [[`Zamknięte od ${dm(okno)}`, String(c.closed)] as [string, string]] : []),
    [c.key === "done" && c.open ? "Pominięte" : "Zostało", plPlural(c.open, "zadanie", "zadania", "zadań")],
    ["Prognoza końca", c.forecast ? `${dm(c.forecast)} · ${relDays(dniOd(today, c.forecast))}` : "—", c.forecast !== null],
    ["Termin", p.due ? `${dm(p.due)} · ${c.key === "done" ? oddany : relDays(dniOd(today, p.due))}` : "—"],
    ["Zapas", oceniane ? zapasTekst(c.slack) : "—", oceniane],
  ];

  return (
    <section aria-labelledby="kd-t" className={cn(PANEL, "[animation-delay:180ms]")}>
      <Naglowek id="kd-t" nr="06" tytul="Kondycja">
        <ConditionBadge p={p} today={today} />
      </Naglowek>
      <dl className="m-0 px-6 pt-2 text-[13.5px]">
        {wiersze.map(([nazwa, wartosc, zKolorem]) => (
          <div key={nazwa} className="flex h-9 items-center justify-between gap-2 border-t border-black/[.07] whitespace-nowrap first:border-t-0">
            <dt>{nazwa}</dt>
            <dd className="m-0 font-mono text-[12.5px]" style={zKolorem ? kolor : undefined}>
              {wartosc}
            </dd>
          </div>
        ))}
      </dl>
      {!projectAxis(p) ? (
        <div className="pb-4">
          <BrakDat p={p} co="wykres spalania" onEdit={onEdit} />
        </div>
      ) : c.total === 0 ? (
        <p className={PUSTO}>Wykres spalania pojawi się po dodaniu zadań.</p>
      ) : (
        <Spalanie p={p} c={c} data={data} />
      )}
      <p className={STOPKA}>na czas = prognoza ≥ 3 dni przed terminem</p>
    </section>
  );
}

// „zapas 17 dni”, „spóźnienie 2 dni”, „brak tempa”
export const zapasTekst = (slack: number | null) => (slack === null ? "brak tempa" : `${slack >= 0 ? "zapas" : "spóźnienie"} ${plPlural(Math.abs(slack), "dzień", "dni", "dni")}`);

// Spalanie zadań: x 0–292 od startu do najpóźniejszej z dat start, termin, dziś albo dzień oddania; y 4–110
function Spalanie({ p, c, data }: { p: Project; c: Condition; data: ProjectsData }) {
  const start = p.start!;
  const due = p.due!;
  const { actual, forecastEnd } = burndown(p, data.today)!;
  const koniec = p.finishedOn ?? data.today;
  const ostatni = [start, due, koniec].sort().at(-1)!;
  // Koniec dnia na osi
  const x = (d: string) => Math.max(0, ((dniOd(start, d) + 1) / (dniOd(start, ostatni) + 1)) * 292);
  const y = (zostalo: number) => 110 - (zostalo / c.total) * 106;
  const xDue = x(due);

  // Przed startem nie ma jeszcze punktów
  const teraz = actual.length > 0 ? { x: x(koniec), y: y(actual.at(-1)![1]), tekst: p.finishedOn ? "oddany" : "dziś" } : null;
  // Prognoza ucina się na prawym brzegu
  const xPrognozy = forecastEnd ? x(forecastEnd) : 0;
  const prognoza = teraz && forecastEnd && (xPrognozy > 292 ? { x: 292, y: teraz.y + ((110 - teraz.y) * (292 - teraz.x)) / (xPrognozy - teraz.x) } : { x: xPrognozy, y: 110 });
  const kolor = KOLOR_KONDYCJI[c.key];
  const kotwica = !teraz ? undefined : teraz.x > 276 ? "end" : teraz.x < 16 ? "start" : "middle";

  return (
    <>
      <svg
        role="img"
        aria-label={`Spalanie zadań: zostało ${c.open} z ${c.total}${forecastEnd ? `, prognoza zera ${dm(forecastEnd)}` : ""}, linia idealna do ${dm(due)}`}
        viewBox="0 0 292 132"
        className="mx-6 mt-3 block w-[calc(100%-48px)] max-w-[420px] overflow-visible"
        fill="none"
      >
        <line x1="0" y1="110" x2="292" y2="110" stroke="rgba(0,0,0,.12)" />
        {teraz && <line x1={teraz.x} y1="4" x2={teraz.x} y2="110" stroke="#18181b" />}
        <line x1="0" y1="4" x2={xDue} y2="110" stroke="#a1a1aa" strokeWidth="1.5" strokeDasharray="4 4" />
        {teraz && prognoza && <line x1={teraz.x} y1={teraz.y} x2={prognoza.x} y2={prognoza.y} stroke={kolor} strokeWidth="1.5" strokeDasharray="2 3" />}
        {teraz && (
          <>
            {/* Poziomo do dnia punktu, potem pionowo */}
            <path d={`M0 4${actual.map(([d, n]) => `H${x(d)}V${y(n)}`).join("")}`} stroke="#3f7350" strokeWidth="2" strokeLinejoin="round" />
            <circle cx={teraz.x} cy={teraz.y} r="3.5" fill="#fff" stroke="#3f7350" strokeWidth="2" />
          </>
        )}
        {/* Daty, które zaszłyby na „dziś”, wypadają */}
        <g className="fill-[#56616f] font-mono text-[11px]">
          {(!teraz || teraz.x > 46) && xDue > 60 && (
            <text x="0" y="126">
              {dm(start)}
            </text>
          )}
          {teraz && (
            <text x={teraz.x} y="126" textAnchor={kotwica}>
              {teraz.tekst}
            </text>
          )}
          {(!teraz || Math.abs(xDue - teraz.x) > 48) && (
            <text x={Math.max(28, xDue)} y="126" textAnchor="end">
              {dm(due)}
            </text>
          )}
        </g>
      </svg>
      <div className={LEGENDA}>
        <span>
          <i aria-hidden="true" className="size-2 rounded-[2px] bg-[#3f7350]" />
          zostało
        </span>
        <span>
          <i aria-hidden="true" className="w-3 border-t-[1.5px] border-dashed border-[#a1a1aa]" />
          idealnie
        </span>
        {prognoza && (
          <span>
            <i aria-hidden="true" className="w-3 border-t-[1.5px] border-dotted" style={{ borderColor: kolor }} />
            prognoza
          </span>
        )}
      </div>
    </>
  );
}

function Dziennik({ p }: { p: Project }) {
  // Wpisy dodane po otwarciu strony są wyróżnione
  const [naPoczatku] = useState(p.logCount);
  return (
    <section aria-labelledby="dz-t" className={cn(PANEL, "[animation-delay:220ms]")}>
      <Naglowek id="dz-t" nr="07" tytul="Dziennik">
        <span className="kk">{p.logCount}</span>
      </Naglowek>
      {p.log.length === 0 ? (
        <p className={PUSTO}>Jeszcze nic się nie wydarzyło.</p>
      ) : (
        <ol className="m-0 list-none px-6 pt-2 pb-3">
          {p.log.map((w, i) => {
            // Numer wpisu od najstarszego: nie zmienia się, gdy dochodzą nowe
            const nr = p.logCount - i;
            const nowy = nr > naPoczatku;
            return (
              <li
                key={nr}
                className={cn(
                  "grid h-[34px] grid-cols-[44px_minmax(0,1fr)] items-center gap-2.5 border-t border-black/[.07] text-[13px] first:border-t-0",
                  nowy && "animate-[rh-rise_.4s_cubic-bezier(.16,1,.3,1)_both]",
                )}
              >
                <span className="font-mono text-xs text-muted-foreground">{dm(w.day)}</span>
                <span title={w.text} className={cn("truncate", nowy && "font-medium text-[#2f5239]")}>
                  {w.text}
                </span>
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}
