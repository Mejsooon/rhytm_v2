"use client";

// 03 · Oś czasu (CMProjects .pf-g): pasek od startu do terminu, wypełnienie = zadania, romb = prognoza, kreska = dziś
import Link from "next/link";

import { MIESIACE } from "@/components/controls/calendar-math";
import { cn } from "@/lib/utils";
import { axisPct, timeline, timelineAxis, timelineMonths, type Condition, type ProjectsData } from "./model";

const KROPKA: Partial<Record<Condition["key"], string>> = { ok: "bg-[#3f7350]", all: "bg-[#3f7350]", risk: "bg-[#c2410c]", late: "bg-[#b42318]", new: "bg-[#2643a8]" };
const SIATKA = "grid grid-cols-[168px_minmax(0,1fr)] items-center @min-[1000px]/projekty:grid-cols-[260px_minmax(0,1fr)]";
const miesiac = (d: string) => `${MIESIACE[Number(d.slice(5, 7)) - 1].slice(0, 3)} ${d.slice(0, 4)}`;

// areaId: null = wszystkie obszary
export function Timeline({ data, areaId }: { data: ProjectsData; areaId: string | null }) {
  const wiersze = timeline(data, areaId);
  const os = timelineAxis(data.today);
  const miesiace = timelineMonths(data.today);
  const bezDat = wiersze.filter((w) => !w.bar).map((w) => w.project.title);

  return (
    <section aria-labelledby="gt-t" className="@container/projekty rounded-[12px] border border-black/[.07] bg-white shadow-xs">
      <div className="flex min-h-14 flex-wrap items-center justify-between gap-x-3 gap-y-1 border-b border-black/[.07] px-6 py-2.5">
        <span id="gt-t" className="kk whitespace-nowrap">
          {":: 03 · "}
          <b>Oś czasu</b>
          {` · ${miesiac(os.from)} – ${miesiac(os.to)}`}
        </span>
        <span className="flex gap-3 font-mono text-[11px] tracking-[.06em] whitespace-nowrap text-muted-foreground uppercase *:inline-flex *:items-center *:gap-1.5 [&_i]:size-2 [&_i]:rounded-[2px]">
          <span>
            <i aria-hidden="true" className="bg-[#3f7350]" />
            na czas
          </span>
          <span>
            <i aria-hidden="true" className="bg-[#c2410c]" />
            zagrożony
          </span>
          <span>
            <i aria-hidden="true" className="bg-[repeating-linear-gradient(135deg,rgba(0,0,0,.25)_0_2px,rgba(0,0,0,.08)_2px_4px)]" />
            planowany
          </span>
          <span>
            <i aria-hidden="true" className="mx-px size-[7px]! rotate-45 rounded-[1px]! border-[1.5px] border-[#18181b]" />
            prognoza
          </span>
        </span>
      </div>

      <div className="relative px-6 py-2">
        {wiersze.length > 0 && (
          <>
            <div aria-hidden="true" className="pointer-events-none absolute top-2 right-6 bottom-2 left-[192px] @min-[1000px]/projekty:left-[284px]">
              {miesiace.map((m) => (
                <i key={m.label} className="absolute inset-y-0 w-0 border-l border-black/[.07]" style={{ left: `${m.left}%` }} />
              ))}
              <span className="absolute top-[22px] bottom-0 z-3 w-0 border-l border-dashed border-[#18181b]" style={{ left: `${axisPct(os, data.today, data.nowMin / 1440)}%` }}>
                <em className="absolute -top-[17px] -left-4 w-8 bg-white text-center font-mono text-[11px] leading-[14px] tracking-[.06em] text-[#18181b] uppercase not-italic">dziś</em>
              </span>
            </div>
            <div aria-hidden="true" className={cn(SIATKA, "h-7")}>
              <span />
              <div className="relative h-7">
                {miesiace.map((m) => (
                  <span
                    key={m.label}
                    className="absolute top-[7px] pl-1.5 font-mono text-[11px] tracking-[.07em] whitespace-nowrap text-muted-foreground uppercase"
                    style={{ left: `${m.left}%` }}
                  >
                    {m.label}
                  </span>
                ))}
              </div>
            </div>
          </>
        )}
        {wiersze.map(({ project: p, condition: c, ...w }, i) => {
          const plan = p.status === "plan";
          return (
            <div key={p.id} className={cn(SIATKA, "group/g relative h-11 border-t border-black/[.07] hover:bg-black/[.015]")}>
              <Link
                href={`/projekty/${p.id}`}
                aria-describedby={`os-${p.id}`}
                className="group/n mr-3 flex min-w-0 items-center gap-2 rounded-sm text-[13.5px] text-[#18181b] no-underline outline-none focus-visible:shadow-focus"
              >
                <i aria-hidden="true" className={cn("size-2 flex-none rounded-[2px]", (!plan && KROPKA[c.key]) || "bg-[#d4d4d8]")} />
                <b className="truncate font-medium underline-offset-3 group-hover/n:underline">{p.title}</b>
              </Link>
              <div className="relative h-full">
                {w.bar ? (
                  <>
                    <span
                      className={cn(
                        "absolute top-1/2 -mt-1.5 h-3 origin-left animate-[rh-sgin_.7s_cubic-bezier(.16,1,.3,1)_both] overflow-hidden rounded-full",
                        plan ? "bg-[repeating-linear-gradient(135deg,rgba(0,0,0,.09)_0_4px,rgba(0,0,0,.035)_4px_8px)]" : "bg-[#d5e4d9]",
                        c.key === "risk" && "bg-[#fde3cf]",
                        c.key === "late" && "bg-[#fbd5d1]",
                        w.bar.cutStart && "rounded-l-none",
                        w.bar.cutEnd && "rounded-r-none",
                      )}
                      style={{ left: `${w.bar.left}%`, width: `${w.bar.width}%`, animationDelay: `${200 + i * 70}ms` }}
                    >
                      <i
                        className={cn(
                          "absolute inset-y-0 left-0 rounded-full bg-[#3f7350] transition-[width] duration-500 ease-[cubic-bezier(.16,1,.3,1)]",
                          c.key === "risk" && "bg-[#c2410c]",
                          c.key === "late" && "bg-[#b42318]",
                          w.bar.cutStart && "rounded-l-none",
                        )}
                        style={{ width: `${w.fill}%` }}
                      />
                    </span>
                    {w.over && (
                      <span className="absolute top-1/2 -mt-px border-t-2 border-dashed border-[#c2410c]" style={{ left: `${w.over.left}%`, width: `${w.over.width}%` }} />
                    )}
                    {w.milestones.map((m) => (
                      <span
                        key={m.id}
                        className={cn("absolute top-1/2 z-1 -mt-1 -ml-1 size-2 rounded-[2px] border-[1.5px] bg-white", m.current ? "border-[#18181b]" : "border-[#71717a]")}
                        style={{ left: `${m.left}%` }}
                      />
                    ))}
                    {w.forecast !== null && (
                      <span
                        className={cn(
                          "absolute top-1/2 z-2 -mt-[5px] -ml-[5px] size-2.5 rotate-45 rounded-[2px] border-2 border-[#3f7350] bg-white",
                          c.key === "risk" && "border-[#c2410c]",
                          c.key === "late" && "border-[#b42318]",
                        )}
                        style={{ left: `${w.forecast}%` }}
                      />
                    )}
                  </>
                ) : (
                  <span className="absolute top-1/2 left-2 z-4 -translate-y-1/2 bg-white px-1 font-mono text-[11px] whitespace-nowrap text-muted-foreground">{w.none}</span>
                )}
                <span
                  role="tooltip"
                  id={`os-${p.id}`}
                  className="pointer-events-none absolute top-[calc(50%+12px)] z-30 hidden w-max max-w-[260px] flex-col gap-0.5 rounded-md bg-[#18181b] px-3 py-1.5 text-xs leading-4 text-[#fafafa] group-focus-within/g:flex group-hover/g:flex"
                  style={{ left: `${Math.min(w.bar?.left ?? 0, 52)}%` }}
                >
                  <b className="font-mono text-[11px] font-medium tracking-[.06em] break-words text-[#a1a1aa] uppercase">{p.title}</b>
                  {w.tip}
                </span>
              </div>
            </div>
          );
        })}
        {wiersze.length === 0 && (
          <div className="flex flex-col items-center gap-1.5 py-7 text-center">
            <b>Brak projektów na osi</b>
            <span className="text-[13px] leading-[18px] text-[#52525b]">W tym obszarze nie ma aktywnych ani planowanych projektów.</span>
          </div>
        )}
      </div>

      <p className="m-0 border-t border-black/[.07] px-6 py-3 font-mono text-[11.5px] leading-5 text-muted-foreground">
        {`pasek: start → termin · wypełnienie: zadania zamknięte · romb: prognoza końca${bezDat.length > 0 ? ` · bez dat: ${bezDat.join(", ")}` : ""}`}
      </p>
    </section>
  );
}
