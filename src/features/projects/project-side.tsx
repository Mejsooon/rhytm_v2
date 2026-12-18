"use client";

import { useState } from "react";
import Link from "next/link";

import { MONTHS } from "@/components/controls/calendar-math";
import { weekdayOf } from "@/features/calendar/view-range";
import { hm } from "@/features/learn/model";
import { plPlural } from "@/features/sport/model";
import { ReadoutValue } from "@/features/sport/sport-readouts";
import { formatClockTime } from "@/lib/time/timezones";
import { cn } from "@/lib/utils";
import { ConditionBadge } from "./condition-badge";
import { NoDates } from "./milestones";
import { burndown, condition, DAYS, dm, daysBetween, planFor, projectAxis, relDays, decimal, windowStart, type Condition, type Project, type ProjectsData } from "./model";
import { HEADER, PANEL } from "./portfolio-side";

const FOOTER = "m-0 flex items-center gap-1.5 border-t border-black/[.07] px-6 py-3 font-mono text-[11.5px] leading-5 whitespace-nowrap text-muted-foreground";
const LINK = "ml-auto rounded-sm font-sans text-[13px] font-medium text-[#3f7350] no-underline underline-offset-3 outline-none hover:underline focus-visible:shadow-focus";
const LEGEND = "flex gap-3.5 px-6 pt-3 pb-4 font-mono text-[11px] leading-5 tracking-[.06em] whitespace-nowrap text-muted-foreground uppercase *:inline-flex *:items-center *:gap-1.5";
const EMPTY = "m-0 px-6 pt-3 pb-4 text-[13px] leading-[18px] text-[#52525b]";
export const CONDITION_COLOR: Record<Condition["key"], string> = { ok: "#3f7350", all: "#3f7350", done: "#3f7350", risk: "#c2410c", late: "#b42318", new: "#2643a8", none: "#52525b" };
const NEAREST_LIMIT = 6;

const hoursText = (min: number) => `${decimal(min / 60)} h`;

function SectionHeader({ id, number, title, children }: { id: string; number: string; title: string; children?: React.ReactNode }) {
  return (
    <div className={HEADER}>
      <span id={id} className="kk whitespace-nowrap">
        {`:: ${number} · `}
        <b>{title}</b>
      </span>
      {children}
    </div>
  );
}

export function ProjectSide({ data, project: p, onEdit }: { data: ProjectsData; project: Project; onEdit: (() => void) | undefined }) {
  return (
    <aside className="flex min-w-0 flex-col gap-4">
      <WorkTime p={p} />
      <Blocks data={data} p={p} />
      <ConditionCard data={data} p={p} onEdit={onEdit} />
      <Log p={p} />
    </aside>
  );
}

function WorkTime({ p }: { p: Project }) {
  const plan = p.planHours * 60;
  // The plan from the project dialog applies to the current week, earlier ones have the plan that applied then
  const weeks = p.weeks.map((w, i) => ({ ...w, plan: i === p.weeks.length - 1 ? plan : planFor(p, w.from) }));
  const now = weeks.at(-1)?.done ?? 0;
  const percent = Math.round((now / plan) * 100);
  // The scale is at least 10 h, with a margin above the plan
  const scale = Math.max(600, ...weeks.map((w) => Math.max(w.done, (w.plan ?? 0) + 60)));
  const total = weeks.reduce((a, w) => a + w.done, 0);
  const planSince = p.planHistory.at(-1)?.from;

  return (
    <section aria-labelledby="cz-t" className={cn(PANEL, "[animation-delay:100ms]")}>
      <SectionHeader id="cz-t" number="04" title="Czas z Kalendarza">
        <span className="kk">6 tyg.</span>
      </SectionHeader>
      <div className="flex items-center justify-between gap-2 px-6 pt-4">
        <ReadoutValue v={hm(now)} u={`/ ${p.planHours} h w tym tygodniu`} isTime />
        <span className={cn("inline-flex h-6 items-center rounded-md px-[9px] text-xs font-medium tabular-nums", percent >= 60 ? "bg-[#ecf5ee] text-[#2f5239]" : "bg-[#f4f4f5] text-[#52525b]")}>{`${percent}%`}</span>
      </div>
      <div
        role="img"
        aria-label={`Czas pracy w 6 tygodniach: ${weeks.map((w) => hm(w.done)).join(", ")}; plan w tym tygodniu ${p.planHours} h`}
        className="mx-6 mt-3.5 grid h-[150px] grid-cols-6 gap-2.5"
      >
        {weeks.map((w, i) => {
          const current = i === weeks.length - 1;
          const height = (w.done / scale) * 100;
          return (
            <div key={w.from} className="flex min-w-0 flex-col gap-1.5">
              <span className={cn("relative flex-1 rounded-[4px] bg-black/[.035]", current && "shadow-[inset_0_0_0_1px_rgba(63,115,80,.45)]")}>
                {w.plan !== null && <u className="absolute -inset-x-[3px] z-1 h-0 border-t-[1.5px] border-dashed border-[#18181b]" style={{ bottom: `${(w.plan / scale) * 100}%` }} />}
                <i
                  className={cn(
                    "absolute inset-x-0 bottom-0 origin-bottom animate-[rh-grow_.7s_cubic-bezier(.16,1,.3,1)_both] rounded-[3px]",
                    w.plan !== null && w.done < w.plan ? "bg-[#a9c7b2]" : "bg-[#3f7350]",
                  )}
                  style={{ height: `${height}%`, animationDelay: `${200 + i * 60}ms` }}
                />
                <em className="absolute inset-x-0 text-center font-mono text-[11px] leading-3 text-[#3f3f46] not-italic" style={{ bottom: `calc(${height}% + 3px)` }}>
                  {w.done ? hm(w.done) : "0"}
                </em>
              </span>
              <span className={cn("text-center font-mono text-[11px] leading-3 tracking-[.04em]", current ? "font-medium text-[#18181b]" : "text-muted-foreground")}>{dm(w.from)}</span>
            </div>
          );
        })}
      </div>
      <div className={LEGEND}>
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
      <p className={FOOTER}>
        <span>
          {"6 tyg. · "}
          <b className="font-medium text-[#18181b]">{hm(total)}</b>
          {planSince && ` · plan od ${dm(planSince)}`}
        </span>
        <Link href="/kalendarz" className={LINK}>
          Kalendarz →
        </Link>
      </p>
    </section>
  );
}

function Blocks({ data, p }: { data: ProjectsData; p: Project }) {
  const total = p.future.reduce((a, b) => a + b.endMin - b.startMin, 0);
  const rest = p.future.length - NEAREST_LIMIT;
  const clock = (min: number) => formatClockTime(Math.floor(min / 60), min % 60, data.clock);
  const clockRange = (b: { startMin: number; endMin: number }) => `${clock(b.startMin)}–${clock(b.endMin)}`;

  return (
    <section aria-labelledby="bl-t" className={cn(PANEL, "[animation-delay:140ms]")}>
      <SectionHeader id="bl-t" number="05" title="Bloki projektu">
        <span className="kk">{`${p.future.length} · ${hoursText(total)}`}</span>
      </SectionHeader>
      {p.future.length === 0 ? (
        <p className={EMPTY}>Brak zaplanowanych bloków.</p>
      ) : (
        <ol className="m-0 flex list-none flex-col gap-1 px-6 pt-2 pb-3">
          {p.future.slice(0, NEAREST_LIMIT).map((b, i) => (
            <li
              key={`${b.blockId} ${b.date} ${b.startMin}`}
              className="-mx-2 grid animate-[rh-rise_.4s_cubic-bezier(.16,1,.3,1)_both] grid-cols-[40px_minmax(0,1fr)_auto] items-center gap-2.5 rounded-md px-2 py-1.5 hover:bg-[#fafafa]"
            >
              <span className={cn("flex flex-col items-center rounded-[3px] border py-1 font-mono leading-none", i === 0 ? "border-[#ecd77d] bg-[#fffbea]" : "border-black/[.07]")}>
                <em className="text-[11px] tracking-[.06em] text-muted-foreground uppercase not-italic">{MONTHS[Number(b.date.slice(5, 7)) - 1].slice(0, 3)}</em>
                <b className="mt-0.5 text-[15px] leading-none font-medium">{b.date.slice(8)}</b>
              </span>
              <span className="flex min-w-0 flex-col">
                <b title={b.taskTitle ?? b.title} className="truncate text-[13px] leading-[18px] font-medium">
                  {b.taskTitle ?? b.title}
                </b>
                <span className="truncate text-xs leading-4 text-[#52525b]">{`${b.date === data.today ? "dziś" : DAYS[weekdayOf(b.date)]} · ${clockRange(b)}`}</span>
              </span>
              <span className={cn("inline-flex h-[22px] items-center rounded-md px-2 font-mono text-[11.5px] font-medium whitespace-nowrap", i === 0 ? "bg-[#fdf4d7] text-[#7a5a06]" : "bg-[#f4f4f5] text-[#52525b]")}>
                {hoursText(b.endMin - b.startMin)}
              </span>
            </li>
          ))}
          {rest > 0 && <li className="pt-1 text-xs leading-4 text-[#52525b]">{`i jeszcze ${plPlural(rest, "blok", "bloki", "bloków")} w Kalendarzu`}</li>}
        </ol>
      )}
      <div className="flex flex-col gap-2 border-t border-black/[.07] px-6 pt-3 pb-3.5">
        <span className="kk">Zrobione w tym tygodniu</span>
        {p.doneWeek.map((b) => (
          <div key={b.key} className="flex items-baseline gap-2.5">
            <span title={b.title} className="min-w-0 flex-1 truncate text-[13px] leading-[18px]">
              {b.title}
            </span>
            <span className="font-mono text-xs leading-4 whitespace-nowrap text-[#52525b]">{`${DAYS[weekdayOf(b.date)]} ${clockRange(b)}`}</span>
            <b className="font-mono text-[12.5px] leading-5 font-medium whitespace-nowrap">{hoursText(b.endMin - b.startMin)}</b>
          </div>
        ))}
        {p.doneWeek.length === 0 && <span className="text-[13px] leading-[18px] text-[#52525b]">Jeszcze nic.</span>}
      </div>
      <p className={FOOTER}>
        liczą się zrobione
        {/* The calendar pins new blocks only to projects in progress and planned ones */}
        {(p.status === "wip" || p.status === "plan") && (
          <Link href={`/kalendarz?projekt=${p.id}`} className={LINK}>
            Zaplanuj blok
          </Link>
        )}
      </p>
    </section>
  );
}

function ConditionCard({ data, p, onEdit }: { data: ProjectsData; p: Project; onEdit: (() => void) | undefined }) {
  const { today } = data;
  const c = condition(p, today);
  const color = { color: CONDITION_COLOR[c.key] };
  const rated = c.key === "ok" || c.key === "risk" || c.key === "late";
  const pace = c.evalOn
    ? `ocena od ${dm(c.evalOn)}`
    : // Under 7 days the pace says nothing; for "Po terminie" the forecast is based on it
      c.total === 0 || (c.span < 7 && c.key !== "late")
      ? "—"
      : `${decimal(c.pace)} zad./tydz.`;
  const windowFrom = windowStart(c, today);
  const finishedText = p.finishedOn ? `oddany ${dm(p.finishedOn)}` : "oddany";
  const rows: [name: string, value: string, colored?: boolean][] = [
    ["Tempo", pace],
    // Before the start the pace window lies in the future
    ...(windowFrom <= today ? [[`Zamknięte od ${dm(windowFrom)}`, String(c.closed)] as [string, string]] : []),
    [c.key === "done" && c.open ? "Pominięte" : "Zostało", plPlural(c.open, "zadanie", "zadania", "zadań")],
    ["Prognoza końca", c.forecast ? `${dm(c.forecast)} · ${relDays(daysBetween(today, c.forecast))}` : "—", c.forecast !== null],
    ["Termin", p.due ? `${dm(p.due)} · ${c.key === "done" ? finishedText : relDays(daysBetween(today, p.due))}` : "—"],
    ["Zapas", rated ? slackText(c.slack) : "—", rated],
  ];

  return (
    <section aria-labelledby="kd-t" className={cn(PANEL, "[animation-delay:180ms]")}>
      <SectionHeader id="kd-t" number="06" title="Kondycja">
        <ConditionBadge p={p} today={today} />
      </SectionHeader>
      <dl className="m-0 px-6 pt-2 text-[13.5px]">
        {rows.map(([name, value, colored]) => (
          <div key={name} className="flex h-9 items-center justify-between gap-2 border-t border-black/[.07] whitespace-nowrap first:border-t-0">
            <dt>{name}</dt>
            <dd className="m-0 font-mono text-[12.5px]" style={colored ? color : undefined}>
              {value}
            </dd>
          </div>
        ))}
      </dl>
      {!projectAxis(p) ? (
        <div className="pb-4">
          <NoDates p={p} what="wykres spalania" onEdit={onEdit} />
        </div>
      ) : c.total === 0 ? (
        <p className={EMPTY}>Wykres spalania pojawi się po dodaniu zadań.</p>
      ) : (
        <BurndownChart p={p} c={c} data={data} />
      )}
      <p className={FOOTER}>na czas = prognoza ≥ 3 dni przed terminem</p>
    </section>
  );
}

export const slackText = (slack: number | null) => (slack === null ? "brak tempa" : `${slack >= 0 ? "zapas" : "spóźnienie"} ${plPlural(Math.abs(slack), "dzień", "dni", "dni")}`);

// Task burndown: x 0–292 from the start to the latest of start, due date and today or the finish day; y 4–110
function BurndownChart({ p, c, data }: { p: Project; c: Condition; data: ProjectsData }) {
  const start = p.start!;
  const due = p.due!;
  const { actual, forecastEnd } = burndown(p, data.today)!;
  const end = p.finishedOn ?? data.today;
  const last = [start, due, end].sort().at(-1)!;
  const x = (d: string) => Math.max(0, ((daysBetween(start, d) + 1) / (daysBetween(start, last) + 1)) * 292);
  const y = (remaining: number) => 110 - (remaining / c.total) * 106;
  const xDue = x(due);

  // Before the start there are no points yet
  const now = actual.length > 0 ? { x: x(end), y: y(actual.at(-1)![1]), text: p.finishedOn ? "oddany" : "dziś" } : null;
  // The forecast is cut at the right edge
  const forecastX = forecastEnd ? x(forecastEnd) : 0;
  const forecast = now && forecastEnd && (forecastX > 292 ? { x: 292, y: now.y + ((110 - now.y) * (292 - now.x)) / (forecastX - now.x) } : { x: forecastX, y: 110 });
  const color = CONDITION_COLOR[c.key];
  const anchor = !now ? undefined : now.x > 276 ? "end" : now.x < 16 ? "start" : "middle";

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
        {now && <line x1={now.x} y1="4" x2={now.x} y2="110" stroke="#18181b" />}
        <line x1="0" y1="4" x2={xDue} y2="110" stroke="#a1a1aa" strokeWidth="1.5" strokeDasharray="4 4" />
        {now && forecast && <line x1={now.x} y1={now.y} x2={forecast.x} y2={forecast.y} stroke={color} strokeWidth="1.5" strokeDasharray="2 3" />}
        {now && (
          <>
            {/* Horizontally to the day of the point, then vertically */}
            <path d={`M0 4${actual.map(([d, n]) => `H${x(d)}V${y(n)}`).join("")}`} stroke="#3f7350" strokeWidth="2" strokeLinejoin="round" />
            <circle cx={now.x} cy={now.y} r="3.5" fill="#fff" stroke="#3f7350" strokeWidth="2" />
          </>
        )}
        {/* Dates that would overlap "dziś" are left out */}
        <g className="fill-[#56616f] font-mono text-[11px]">
          {(!now || now.x > 46) && xDue > 60 && (
            <text x="0" y="126">
              {dm(start)}
            </text>
          )}
          {now && (
            <text x={now.x} y="126" textAnchor={anchor}>
              {now.text}
            </text>
          )}
          {(!now || Math.abs(xDue - now.x) > 48) && (
            <text x={Math.max(28, xDue)} y="126" textAnchor="end">
              {dm(due)}
            </text>
          )}
        </g>
      </svg>
      <div className={LEGEND}>
        <span>
          <i aria-hidden="true" className="size-2 rounded-[2px] bg-[#3f7350]" />
          zostało
        </span>
        <span>
          <i aria-hidden="true" className="w-3 border-t-[1.5px] border-dashed border-[#a1a1aa]" />
          idealnie
        </span>
        {forecast && (
          <span>
            <i aria-hidden="true" className="w-3 border-t-[1.5px] border-dotted" style={{ borderColor: color }} />
            prognoza
          </span>
        )}
      </div>
    </>
  );
}

function Log({ p }: { p: Project }) {
  // Entries added after the page was opened are highlighted
  const [initialCount] = useState(p.logCount);
  return (
    <section aria-labelledby="dz-t" className={cn(PANEL, "[animation-delay:220ms]")}>
      <SectionHeader id="dz-t" number="07" title="Dziennik">
        <span className="kk">{p.logCount}</span>
      </SectionHeader>
      {p.log.length === 0 ? (
        <p className={EMPTY}>Jeszcze nic się nie wydarzyło.</p>
      ) : (
        <ol className="m-0 list-none px-6 pt-2 pb-3">
          {p.log.map((entry, i) => {
            // The entry number counted from the oldest: it does not change when new ones arrive
            const number = p.logCount - i;
            const isNew = number > initialCount;
            return (
              <li
                key={number}
                className={cn(
                  "grid h-[34px] grid-cols-[44px_minmax(0,1fr)] items-center gap-2.5 border-t border-black/[.07] text-[13px] first:border-t-0",
                  isNew && "animate-[rh-rise_.4s_cubic-bezier(.16,1,.3,1)_both]",
                )}
              >
                <span className="font-mono text-xs text-muted-foreground">{dm(entry.day)}</span>
                <span title={entry.text} className={cn("truncate", isNew && "font-medium text-[#2f5239]")}>
                  {entry.text}
                </span>
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}
