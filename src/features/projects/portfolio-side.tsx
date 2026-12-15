"use client";

// Prawa kolumna portfela (CMProjects, aside): 04 wymaga uwagi, 05 najbliższe terminy, 06 czas w tygodniu
import { useState, type CSSProperties } from "react";
import Link from "next/link";
import { Calendar } from "lucide-react";
import { toast } from "sonner";

import { MIESIACE, type IsoDate } from "@/components/controls/calendar-math";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { DNI_PELNE } from "@/features/calendar/pl";
import { viewRange, weekdayOf } from "@/features/calendar/view-range";
import { hm, weekLabel } from "@/features/learn/model";
import { plPlural } from "@/features/sport/model";
import { Wynik } from "@/features/sport/sport-readouts";
import { formatClockTime } from "@/lib/time/timezones";
import { cn } from "@/lib/utils";
import { freeSlots } from "./blocks-model";
import { ConditionBadge } from "./condition-badge";
import { condition, deadlines, dm, PROJECT_COLORS, relDays, ulamek, type Project, type ProjectsData } from "./model";
import { loadProjectBusy } from "./project-actions";
import { PASEK } from "./projects-table";

export const PANEL = "rounded-[12px] border border-black/[.07] bg-white shadow-xs animate-[rh-rise_.6s_cubic-bezier(.16,1,.3,1)_both]";
export const NAGLOWEK = "flex min-h-14 items-center justify-between gap-3 border-b border-black/[.07] px-6 py-2.5";
export const PRZYCISK = "self-start border-black/10 bg-white text-[13.5px] hover:bg-[#f6f6f6] has-[>svg]:px-3";
const LICZBA = "flex min-w-0 flex-col gap-0.5 border-l border-black/[.07] px-2.5 py-2 font-mono text-[11px] leading-5 tracking-[.06em] whitespace-nowrap text-muted-foreground uppercase first:border-l-0 [&_b]:text-[13px] [&_b]:leading-5 [&_b]:font-medium [&_b]:tracking-normal [&_b]:text-[#18181b] [&_b]:normal-case";

const bloki = (n: number) => plPlural(n, "blok", "bloki", "bloków");
export type Slot = { date: IsoDate; startMin: number };

function Uwaga({ p, data, pending, onPlan }: { p: Project; data: ProjectsData; pending: boolean; onPlan: (p: Project, slots: Slot[]) => Promise<boolean> }) {
  const { today } = data;
  // Terminy policzone dla tej wersji projektu: zmiana terminu je unieważnia, samo odświeżenie danych nie
  const [propozycja, setPropozycja] = useState<{ id: string; wersja: string; terminy: Slot[] } | null>(null);
  const [szuka, setSzuka] = useState(false);
  const c = condition(p, today);
  const otwarte = p.tasks.filter((t) => t.status !== "done");
  const bezBloku = otwarte.filter((t) => !t.block).length;
  // Bloki zadań nie zmieniają wersji projektu, więc terminów nie może być więcej niż zadań bez bloku
  const terminy = bezBloku > 0 && propozycja?.id === p.id && propozycja.wersja === p.updatedAt ? propozycja.terminy.slice(0, bezBloku) : null;
  // Jeden blok może mieć kilka zadań
  const zaplanowane = [...new Map(otwarte.flatMap((t) => (t.block ? [[`${t.block.blockId} ${t.block.date}`, t.block.date] as const] : []))).values()].sort();
  const due = p.due!;

  const brakuje = `Brakuje ${plPlural(c.open, "zadania", "zadań", "zadań")}, tempo ${ulamek(c.tempo)}/tydz.`;
  const rada =
    due <= today
      ? `; termin ${due < today ? "minął" : "jest dziś"}, przesuń go na stronie projektu.`
      : bezBloku === 0
        ? "; wszystkie mają już bloki."
        : terminy?.length === 0
          ? `; przed ${dm(due)} nie ma już wolnych 2 h, przesuń termin na stronie projektu.`
          : `; dodaj ${bloki(bezBloku)} przed ${dm(due)}, żeby zdążyć.`;
  const godzina = (min: number) => formatClockTime(Math.floor(min / 60), min % 60, data.clock);

  // Bez useTransition: przejście czekałoby na trwające zapisy projektów
  async function szukaj() {
    setSzuka(true);
    const w = await loadProjectBusy().catch(() => null);
    setSzuka(false);
    if (w?.ok) setPropozycja({ id: p.id, wersja: p.updatedAt, terminy: freeSlots(w.busy, today, due, bezBloku) });
    else toast.error("Nie udało się wczytać Kalendarza. Spróbuj ponownie.");
  }

  async function dodaj(wybrane: Slot[]) {
    if (await onPlan(p, wybrane)) setPropozycja(null);
  }

  return (
    <div className="flex flex-col gap-2.5 border-t border-black/[.07] px-6 py-4 first-of-type:border-t-0">
      <div className="flex items-center justify-between gap-2">
        <ConditionBadge p={p} today={today} />
        <span className="kk">
          {"termin "}
          <b>{dm(due)}</b>
        </span>
      </div>
      <Link
        href={`/projekty/${p.id}`}
        title={p.title}
        className="truncate rounded-sm leading-5 font-semibold text-[#18181b] no-underline underline-offset-3 outline-none hover:underline focus-visible:shadow-focus"
      >
        {p.title}
      </Link>
      <p className="m-0 -mt-1 text-[13px] leading-[18px] text-[#52525b]">{brakuje + rada}</p>
      <div className="grid grid-cols-3 rounded-sm border border-black/[.07]">
        <span className={LICZBA}>
          prognoza
          <b className="text-[#c2410c]!">{c.forecast ? dm(c.forecast) : "—"}</b>
        </span>
        <span className={LICZBA}>
          zostało
          <b>{c.open}</b>
        </span>
        <span className={LICZBA}>
          tempo
          <b>{`${ulamek(c.tempo)}/tydz.`}</b>
        </span>
      </div>

      {bezBloku === 0 && (
        <span className="inline-flex h-6 items-center gap-1.5 self-start rounded-[4px] bg-[#ecf5ee] px-[9px] text-xs font-medium whitespace-nowrap text-[#2f5239]">
          <i aria-hidden="true" className="size-1.5 rounded-[2px] bg-current" />
          {`${bloki(zaplanowane.length)} w Kalendarzu · ${zaplanowane.length > 2 ? `${dm(zaplanowane[0])}–${dm(zaplanowane.at(-1)!)}` : zaplanowane.map(dm).join(" i ")}`}
        </span>
      )}
      {bezBloku > 0 && due > today && terminy === null && (
        <Button variant="outline" size="sm" disabled={szuka || pending} className={PRZYCISK} onClick={() => void szukaj()}>
          <Calendar aria-hidden="true" className="size-3.5" />
          Zaplanuj w Kalendarzu
        </Button>
      )}
      {terminy !== null && terminy.length > 0 && (
        <>
          <ul aria-label="Proponowane wolne terminy" className="m-0 flex list-none flex-col gap-1.5 p-0 text-[13px] leading-5">
            {terminy.map((s) => (
              <li key={s.date} className="flex justify-between gap-3">
                <span>{`${DNI_PELNE[weekdayOf(s.date)]}, ${dm(s.date)}`}</span>
                <span className="font-mono tabular-nums">{`${godzina(s.startMin)}–${godzina(s.startMin + 120)}`}</span>
              </li>
            ))}
          </ul>
          <div className="flex gap-2">
            {/* Przycisk, który miał fokus, właśnie zniknął */}
            <Button autoFocus size="sm" disabled={pending} className="text-[13.5px] shadow-none" onClick={() => void dodaj(terminy)}>
              {`Dodaj ${bloki(terminy.length)}`}
            </Button>
            <Button variant="outline" size="sm" disabled={pending} className={PRZYCISK} onClick={() => setPropozycja(null)}>
              Anuluj
            </Button>
          </div>
        </>
      )}
    </div>
  );
}

export function PortfolioSide({ data, pending, onPlan }: { data: ProjectsData; pending: boolean; onPlan: (p: Project, slots: Slot[]) => Promise<boolean> }) {
  const wToku = data.projects.filter((p) => p.status === "wip");
  const uwaga = wToku.filter((p) => ["risk", "late"].includes(condition(p, data.today).key)).sort((a, b) => a.due!.localeCompare(b.due!));
  const terminy = deadlines(data);
  const czasy = wToku.map((p) => ({ p, czas: p.weeks.at(-1)?.done ?? 0, plan: p.planHours * 60 }));
  const razem = czasy.reduce((a, x) => a + x.czas, 0);
  const plan = czasy.reduce((a, x) => a + x.plan, 0);
  const procent = plan ? Math.round((razem / plan) * 100) : 0;

  return (
    <aside className="flex min-w-0 flex-col gap-4">
      <section aria-labelledby="at-t" className={cn(PANEL, "[animation-delay:100ms]")}>
        <div className={NAGLOWEK}>
          <span id="at-t" className="kk whitespace-nowrap">
            {":: 04 · "}
            <b>Wymaga uwagi</b>
          </span>
          <span className="kk">{uwaga.length}</span>
        </div>
        <div>
          {uwaga.map((p) => (
            <Uwaga key={p.id} p={p} data={data} pending={pending} onPlan={onPlan} />
          ))}
        </div>
        {uwaga.length === 0 && (
          <div className="flex flex-col gap-1 px-6 py-4">
            <b className="text-[13px] leading-[18px]">Wszystko idzie na czas</b>
            <span className="text-xs leading-4 text-[#52525b]">Żaden projekt w toku nie ma prognozy później niż 3 dni przed terminem.</span>
          </div>
        )}
      </section>

      <section aria-labelledby="nt-t" className={cn(PANEL, "[animation-delay:140ms]")}>
        <div className={NAGLOWEK}>
          <span id="nt-t" className="kk whitespace-nowrap">
            {":: 05 · "}
            <b>Najbliższe terminy</b>
          </span>
          <span className="kk">{terminy.length}</span>
        </div>
        {terminy.length === 0 ? (
          <p className="m-0 px-6 pt-3 pb-4 text-[13px] leading-[18px] text-[#52525b]">Brak terminów w projektach w toku.</p>
        ) : (
          <ol className="m-0 flex list-none flex-col gap-1 px-6 pt-2 pb-3">
            {terminy.map((t, i) => (
              <li
                key={`${t.projectId}-${i}`}
                className="relative -mx-2 grid animate-[rh-rise_.4s_cubic-bezier(.16,1,.3,1)_both] grid-cols-[40px_minmax(0,1fr)_auto] items-center gap-2.5 rounded-md px-2 py-1.5 hover:bg-[#fafafa]"
              >
                <span className={cn("flex flex-col items-center rounded-[3px] border py-1 font-mono leading-none", t.days <= 3 ? "border-[#ecd77d] bg-[#fffbea]" : "border-black/[.07]")}>
                  <em className="text-[11px] tracking-[.06em] text-muted-foreground uppercase not-italic">{MIESIACE[Number(t.date.slice(5, 7)) - 1].slice(0, 3)}</em>
                  <b className="mt-0.5 text-[15px] leading-none font-medium">{t.date.slice(8)}</b>
                </span>
                <span className="flex min-w-0 flex-col">
                  {/* Klika się cały wiersz */}
                  <Link
                    href={`/projekty/${t.projectId}`}
                    title={t.title}
                    className="truncate text-[13px] leading-[18px] font-medium text-[#18181b] no-underline outline-none after:absolute after:inset-0 after:rounded-md focus-visible:after:shadow-focus-inset"
                  >
                    {t.title}
                  </Link>
                  <span title={t.sub} className="truncate text-xs leading-4 text-[#52525b]">
                    {t.sub}
                  </span>
                </span>
                <span
                  className={cn(
                    "inline-flex h-[22px] items-center rounded-[4px] px-2 font-mono text-[11.5px] font-medium whitespace-nowrap",
                    t.days <= 3 ? "bg-[#fdf4d7] text-[#7a5a06]" : "bg-[#f4f4f5] text-[#52525b]",
                  )}
                >
                  {relDays(t.days)}
                </span>
              </li>
            ))}
          </ol>
        )}
      </section>

      <section aria-labelledby="cz-t" className={cn(PANEL, "[animation-delay:180ms]")}>
        <div className={NAGLOWEK}>
          <span id="cz-t" className="kk whitespace-nowrap">
            {":: 06 · "}
            <b>Czas w tygodniu</b>
          </span>
          <span
            className={cn("inline-flex h-6 items-center rounded-[4px] px-[9px] text-xs font-medium tabular-nums", procent >= 100 ? "bg-[#ecf5ee] text-[#2f5239]" : "bg-[#f4f4f5] text-[#52525b]")}
          >
            {`${procent}%`}
          </span>
        </div>
        <div className="px-6 pt-4">
          <Wynik v={hm(razem)} u={`/ ${plan / 60} h`} czas />
        </div>
        {czasy.length === 0 ? (
          <p className="m-0 px-6 pt-1 pb-4 text-[13px] leading-[18px] text-[#52525b]">Nie masz projektów w toku.</p>
        ) : (
          <>
            {/* Szerokość = plan, wypełnienie = wykonanie */}
            <div
              role="img"
              aria-label={`Czas w tygodniu: ${hm(razem)} z ${plan / 60} h. ${czasy.map((x) => `${x.p.title} ${hm(x.czas)} z ${hm(x.plan)}`).join(", ")}`}
              className="mx-6 mt-3 mb-1 flex h-3 gap-0.5"
            >
              {czasy.map((x) => (
                <span key={x.p.id} className="relative h-full min-w-0 overflow-hidden rounded-full" style={{ flex: `${x.plan} 1 0`, background: PROJECT_COLORS[x.p.color].tint }}>
                  <i
                    className="absolute inset-y-0 left-0 animate-[rh-fill_.8s_cubic-bezier(.16,1,.3,1)_backwards] rounded-full transition-[width] duration-500 ease-[cubic-bezier(.16,1,.3,1)]"
                    style={{ width: `${Math.min(100, Math.round((x.czas / x.plan) * 100))}%`, background: PROJECT_COLORS[x.p.color].col }}
                  />
                </span>
              ))}
            </div>
            <table className="mx-6 mt-1 mb-2 w-[calc(100%-48px)] border-collapse">
              <tbody>
                {czasy.map((x) => (
                  <tr key={x.p.id} className="h-9 border-t border-black/[.07] whitespace-nowrap first:border-t-0">
                    {/* max-w-0: nazwa bierze resztę szerokości i się ucina */}
                    <td title={x.p.title} className="w-full max-w-0 truncate p-0">
                      <i aria-hidden="true" className="mr-2.5 inline-block size-2 rounded-[2px] align-[1px]" style={{ background: PROJECT_COLORS[x.p.color].col }} />
                      {x.p.title}
                    </td>
                    <td aria-hidden="true" className="px-3 py-0">
                      <Progress
                        value={Math.min(100, Math.round((x.czas / x.plan) * 100))}
                        style={{ "--kolor": PROJECT_COLORS[x.p.color].col } as CSSProperties}
                        className={cn(PASEK, "w-[76px] *:data-[slot=progress-indicator]:bg-(--kolor)")}
                      />
                    </td>
                    <td className="p-0 text-right tabular-nums">{`${hm(x.czas)} / ${hm(x.plan)}`}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </>
        )}
        <p className="m-0 flex items-center justify-between gap-1.5 border-t border-black/[.07] px-6 py-3 font-mono text-[11px] leading-5 whitespace-nowrap text-muted-foreground">
          {`z bloków w Kalendarzu · ${weekLabel(viewRange("tydzien", data.today, data.weekStart).days.map((date) => ({ date })))}`}
          <Link href="/kalendarz" className="rounded-sm font-sans text-[13px] font-medium text-[#3f7350] no-underline underline-offset-3 outline-none hover:underline focus-visible:shadow-focus">
            Kalendarz →
          </Link>
        </p>
      </section>
    </aside>
  );
}
