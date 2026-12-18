"use client";

import { useState, type CSSProperties } from "react";
import Link from "next/link";
import { Calendar } from "lucide-react";
import { toast } from "sonner";

import { MONTHS, type IsoDate } from "@/components/controls/calendar-math";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { DNI_PELNE } from "@/features/calendar/pl";
import { viewRange, weekdayOf } from "@/features/calendar/view-range";
import { hm, weekLabel } from "@/features/learn/model";
import { plPlural } from "@/features/sport/model";
import { ReadoutValue } from "@/features/sport/sport-readouts";
import { formatClockTime } from "@/lib/time/timezones";
import { cn } from "@/lib/utils";
import { freeSlots } from "./blocks-model";
import { ConditionBadge } from "./condition-badge";
import { condition, deadlines, dm, PROJECT_COLORS, relDays, decimal, type Project, type ProjectsData } from "./model";
import { loadProjectBusy } from "./project-actions";
import { BAR } from "./projects-table";

export const PANEL = "rounded-[12px] border border-black/[.07] bg-white shadow-xs animate-[rh-rise_.6s_cubic-bezier(.16,1,.3,1)_both]";
export const HEADER = "flex min-h-14 items-center justify-between gap-3 border-b border-black/[.07] px-6 py-2.5";
export const BUTTON = "self-start border-black/10 bg-white text-[13.5px] hover:bg-[#f6f6f6] has-[>svg]:px-3";
const NUMBER = "flex min-w-0 flex-col gap-0.5 border-l border-black/[.07] px-2.5 py-2 font-mono text-[11px] leading-5 tracking-[.06em] whitespace-nowrap text-muted-foreground uppercase first:border-l-0 [&_b]:text-[13px] [&_b]:leading-5 [&_b]:font-medium [&_b]:tracking-normal [&_b]:text-[#18181b] [&_b]:normal-case";

const blocksText = (n: number) => plPlural(n, "blok", "bloki", "bloków");
export type Slot = { date: IsoDate; startMin: number };

function Attention({ p, data, pending, onPlan }: { p: Project; data: ProjectsData; pending: boolean; onPlan: (p: Project, slots: Slot[]) => Promise<boolean> }) {
  const { today } = data;
  // Slots computed for this version of the project: changing the due date invalidates them, a mere data refresh does
  // not
  const [proposal, setProposal] = useState<{ id: string; version: string; slots: Slot[] } | null>(null);
  const [searching, setSearching] = useState(false);
  const c = condition(p, today);
  const openTasks = p.tasks.filter((t) => t.status !== "done");
  const withoutBlock = openTasks.filter((t) => !t.block).length;
  // Task blocks do not change the project version, so there cannot be more slots than tasks without a block
  const slots = withoutBlock > 0 && proposal?.id === p.id && proposal.version === p.updatedAt ? proposal.slots.slice(0, withoutBlock) : null;
  // One block may have several tasks
  const plannedDays = [...new Map(openTasks.flatMap((t) => (t.block ? [[`${t.block.blockId} ${t.block.date}`, t.block.date] as const] : []))).values()].sort();
  const due = p.due!;

  const missingText = `Brakuje ${plPlural(c.open, "zadania", "zadań", "zadań")}, tempo ${decimal(c.pace)}/tydz.`;
  const advice =
    due <= today
      ? `; termin ${due < today ? "minął" : "jest dziś"}, przesuń go na stronie projektu.`
      : withoutBlock === 0
        ? "; wszystkie mają już bloki."
        : slots?.length === 0
          ? `; przed ${dm(due)} nie ma już wolnych 2 h, przesuń termin na stronie projektu.`
          : `; dodaj ${blocksText(withoutBlock)} przed ${dm(due)}, żeby zdążyć.`;
  const clock = (min: number) => formatClockTime(Math.floor(min / 60), min % 60, data.clock);

  // Without useTransition: a transition would wait for project saves in progress
  async function search() {
    setSearching(true);
    const result = await loadProjectBusy().catch(() => null);
    setSearching(false);
    if (result?.ok) setProposal({ id: p.id, version: p.updatedAt, slots: freeSlots(result.busy, today, due, withoutBlock) });
    else toast.error("Nie udało się wczytać Kalendarza. Spróbuj ponownie.");
  }

  async function add(chosen: Slot[]) {
    if (await onPlan(p, chosen)) setProposal(null);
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
      <p className="m-0 -mt-1 text-[13px] leading-[18px] text-[#52525b]">{missingText + advice}</p>
      <div className="grid grid-cols-3 rounded-sm border border-black/[.07]">
        <span className={NUMBER}>
          prognoza
          <b className="text-[#c2410c]!">{c.forecast ? dm(c.forecast) : "—"}</b>
        </span>
        <span className={NUMBER}>
          zostało
          <b>{c.open}</b>
        </span>
        <span className={NUMBER}>
          tempo
          <b>{`${decimal(c.pace)}/tydz.`}</b>
        </span>
      </div>

      {withoutBlock === 0 && (
        <span className="inline-flex h-6 items-center gap-1.5 self-start rounded-[4px] bg-[#ecf5ee] px-[9px] text-xs font-medium whitespace-nowrap text-[#2f5239]">
          <i aria-hidden="true" className="size-1.5 rounded-[2px] bg-current" />
          {`${blocksText(plannedDays.length)} w Kalendarzu · ${plannedDays.length > 2 ? `${dm(plannedDays[0])}–${dm(plannedDays.at(-1)!)}` : plannedDays.map(dm).join(" i ")}`}
        </span>
      )}
      {withoutBlock > 0 && due > today && slots === null && (
        <Button variant="outline" size="sm" disabled={searching || pending} className={BUTTON} onClick={() => void search()}>
          <Calendar aria-hidden="true" className="size-3.5" />
          Zaplanuj w Kalendarzu
        </Button>
      )}
      {slots !== null && slots.length > 0 && (
        <>
          <ul aria-label="Proponowane wolne terminy" className="m-0 flex list-none flex-col gap-1.5 p-0 text-[13px] leading-5">
            {slots.map((s) => (
              <li key={s.date} className="flex justify-between gap-3">
                <span>{`${DNI_PELNE[weekdayOf(s.date)]}, ${dm(s.date)}`}</span>
                <span className="font-mono tabular-nums">{`${clock(s.startMin)}–${clock(s.startMin + 120)}`}</span>
              </li>
            ))}
          </ul>
          <div className="flex gap-2">
            {/* The button that had the focus has just disappeared */}
            <Button autoFocus size="sm" disabled={pending} className="text-[13.5px] shadow-none" onClick={() => void add(slots)}>
              {`Dodaj ${blocksText(slots.length)}`}
            </Button>
            <Button variant="outline" size="sm" disabled={pending} className={BUTTON} onClick={() => setProposal(null)}>
              Anuluj
            </Button>
          </div>
        </>
      )}
    </div>
  );
}

export function PortfolioSide({ data, pending, onPlan }: { data: ProjectsData; pending: boolean; onPlan: (p: Project, slots: Slot[]) => Promise<boolean> }) {
  const active = data.projects.filter((p) => p.status === "wip");
  const attention = active.filter((p) => ["risk", "late"].includes(condition(p, data.today).key)).sort((a, b) => a.due!.localeCompare(b.due!));
  const upcoming = deadlines(data);
  const workTimes = active.map((p) => ({ p, worked: p.weeks.at(-1)?.done ?? 0, plan: p.planHours * 60 }));
  const total = workTimes.reduce((a, x) => a + x.worked, 0);
  const plan = workTimes.reduce((a, x) => a + x.plan, 0);
  const percent = plan ? Math.round((total / plan) * 100) : 0;

  return (
    <aside className="flex min-w-0 flex-col gap-4">
      <section aria-labelledby="at-t" className={cn(PANEL, "[animation-delay:100ms]")}>
        <div className={HEADER}>
          <span id="at-t" className="kk whitespace-nowrap">
            {":: 04 · "}
            <b>Wymaga uwagi</b>
          </span>
          <span className="kk">{attention.length}</span>
        </div>
        <div>
          {attention.map((p) => (
            <Attention key={p.id} p={p} data={data} pending={pending} onPlan={onPlan} />
          ))}
        </div>
        {attention.length === 0 && (
          <div className="flex flex-col gap-1 px-6 py-4">
            <b className="text-[13px] leading-[18px]">Wszystko idzie na czas</b>
            <span className="text-xs leading-4 text-[#52525b]">Żaden projekt w toku nie ma prognozy później niż 3 dni przed terminem.</span>
          </div>
        )}
      </section>

      <section aria-labelledby="nt-t" className={cn(PANEL, "[animation-delay:140ms]")}>
        <div className={HEADER}>
          <span id="nt-t" className="kk whitespace-nowrap">
            {":: 05 · "}
            <b>Najbliższe terminy</b>
          </span>
          <span className="kk">{upcoming.length}</span>
        </div>
        {upcoming.length === 0 ? (
          <p className="m-0 px-6 pt-3 pb-4 text-[13px] leading-[18px] text-[#52525b]">Brak terminów w projektach w toku.</p>
        ) : (
          <ol className="m-0 flex list-none flex-col gap-1 px-6 pt-2 pb-3">
            {upcoming.map((t, i) => (
              <li
                key={`${t.projectId}-${i}`}
                className="relative -mx-2 grid animate-[rh-rise_.4s_cubic-bezier(.16,1,.3,1)_both] grid-cols-[40px_minmax(0,1fr)_auto] items-center gap-2.5 rounded-md px-2 py-1.5 hover:bg-[#fafafa]"
              >
                <span className={cn("flex flex-col items-center rounded-[3px] border py-1 font-mono leading-none", t.days <= 3 ? "border-[#ecd77d] bg-[#fffbea]" : "border-black/[.07]")}>
                  <em className="text-[11px] tracking-[.06em] text-muted-foreground uppercase not-italic">{MONTHS[Number(t.date.slice(5, 7)) - 1].slice(0, 3)}</em>
                  <b className="mt-0.5 text-[15px] leading-none font-medium">{t.date.slice(8)}</b>
                </span>
                <span className="flex min-w-0 flex-col">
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
        <div className={HEADER}>
          <span id="cz-t" className="kk whitespace-nowrap">
            {":: 06 · "}
            <b>Czas w tygodniu</b>
          </span>
          <span
            className={cn("inline-flex h-6 items-center rounded-[4px] px-[9px] text-xs font-medium tabular-nums", percent >= 100 ? "bg-[#ecf5ee] text-[#2f5239]" : "bg-[#f4f4f5] text-[#52525b]")}
          >
            {`${percent}%`}
          </span>
        </div>
        <div className="px-6 pt-4">
          <ReadoutValue v={hm(total)} u={`/ ${plan / 60} h`} isTime />
        </div>
        {workTimes.length === 0 ? (
          <p className="m-0 px-6 pt-1 pb-4 text-[13px] leading-[18px] text-[#52525b]">Nie masz projektów w toku.</p>
        ) : (
          <>
            {/* Width = plan, fill = done */}
            <div
              role="img"
              aria-label={`Czas w tygodniu: ${hm(total)} z ${plan / 60} h. ${workTimes.map((x) => `${x.p.title} ${hm(x.worked)} z ${hm(x.plan)}`).join(", ")}`}
              className="mx-6 mt-3 mb-1 flex h-3 gap-0.5"
            >
              {workTimes.map((x) => (
                <span key={x.p.id} className="relative h-full min-w-0 overflow-hidden rounded-full" style={{ flex: `${x.plan} 1 0`, background: PROJECT_COLORS[x.p.color].tint }}>
                  <i
                    className="absolute inset-y-0 left-0 animate-[rh-fill_.8s_cubic-bezier(.16,1,.3,1)_backwards] rounded-full transition-[width] duration-500 ease-[cubic-bezier(.16,1,.3,1)]"
                    style={{ width: `${Math.min(100, Math.round((x.worked / x.plan) * 100))}%`, background: PROJECT_COLORS[x.p.color].col }}
                  />
                </span>
              ))}
            </div>
            <table className="mx-6 mt-1 mb-2 w-[calc(100%-48px)] border-collapse">
              <tbody>
                {workTimes.map((x) => (
                  <tr key={x.p.id} className="h-9 border-t border-black/[.07] whitespace-nowrap first:border-t-0">
                    {/* max-w-0: the name takes the rest of the width and gets truncated */}
                    <td title={x.p.title} className="w-full max-w-0 truncate p-0">
                      <i aria-hidden="true" className="mr-2.5 inline-block size-2 rounded-[2px] align-[1px]" style={{ background: PROJECT_COLORS[x.p.color].col }} />
                      {x.p.title}
                    </td>
                    <td aria-hidden="true" className="px-3 py-0">
                      <Progress
                        value={Math.min(100, Math.round((x.worked / x.plan) * 100))}
                        style={{ "--color": PROJECT_COLORS[x.p.color].col } as CSSProperties}
                        className={cn(BAR, "w-[76px] *:data-[slot=progress-indicator]:bg-(--color)")}
                      />
                    </td>
                    <td className="p-0 text-right tabular-nums">{`${hm(x.worked)} / ${hm(x.plan)}`}</td>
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
