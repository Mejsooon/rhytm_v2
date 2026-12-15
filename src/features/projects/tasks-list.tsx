"use client";

// Zadania jako lista pogrupowana kamieniami (CMProjectList .pj-lt)
import { Fragment } from "react";

import type { IsoDate } from "@/components/controls/calendar-math";
import { cn } from "@/lib/utils";
import { blockLabel } from "./blocks-model";
import { dm, type Milestone, type Project, type Task, type TaskStatus } from "./model";
import { PRIORITY, TASK_STATUS, TaskCheck, TaskDue, TaskMenu, TaskName, wgTerminu, type TaskHandlers } from "./tasks-board";

const TH = "h-10 border-b border-black/[.07] bg-[#fafafa] px-3 text-left font-mono text-[11px] font-medium tracking-[.07em] whitespace-nowrap text-muted-foreground uppercase first:pl-6 last:pr-6";
const TD = "h-11 border-t border-black/[.07] px-3 py-0 whitespace-nowrap first:pl-6 last:pr-6";
const KOLEJNOSC: Record<TaskStatus, number> = { doing: 0, todo: 1, done: 2 };
const ODZNAKA: Record<TaskStatus, string> = { todo: "bg-[#f4f4f5] text-[#52525b]", doing: "bg-[#eef2fd] text-[#2643a8]", done: "bg-[#ecf5ee] text-[#2f5239]" };

export function TasksList({
  project: p,
  milestone,
  today,
  ...akcje
}: TaskHandlers & {
  project: Project;
  // z filtra; null = wszystkie
  milestone: Milestone | null;
  today: IsoDate;
}) {
  const bezKamienia = p.tasks.filter((t) => t.milestoneId === null);
  const grupy = [
    ...(milestone ? [milestone] : p.milestones).map((m) => ({ id: m.id, nazwa: m.name, daty: ` · ${dm(m.from)}–${dm(m.to)}`, zadania: p.tasks.filter((t) => t.milestoneId === m.id) })),
    ...(!milestone && bezKamienia.length > 0 ? [{ id: "bez", nazwa: "Bez kamienia", daty: "", zadania: bezKamienia }] : []),
  ];
  if (grupy.length === 0) return <p className="m-0 px-6 py-7 text-center text-[13px] leading-[18px] text-[#52525b]">Projekt nie ma jeszcze zadań.</p>;

  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[760px] border-collapse text-sm">
        <thead>
          <tr>
            {["Zadanie", "Status", "Priorytet", "Termin", "Blok w Kalendarzu"].map((n) => (
              <th key={n} scope="col" className={TH}>
                {n}
              </th>
            ))}
            <th scope="col" className={cn(TH, "w-11")}>
              <span className="sr-only">Akcje</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {grupy.map((g, i) => (
            <Fragment key={g.id}>
              <tr>
                <th
                  scope="rowgroup"
                  colSpan={6}
                  className={cn("h-9 bg-[#fafafa] px-6 text-left font-mono text-[11px] font-normal tracking-[.07em] whitespace-nowrap text-muted-foreground uppercase", i > 0 && "border-t border-black/[.07]")}
                >
                  <b className="font-medium text-[#18181b]">{g.nazwa}</b>
                  {` · ${g.zadania.filter((t) => t.status === "done").length}/${g.zadania.length}${g.daty}`}
                </th>
              </tr>
              {g.zadania
                .toSorted((a: Task, b: Task) => KOLEJNOSC[a.status] - KOLEJNOSC[b.status] || wgTerminu(a, b))
                .map((t) => {
                  const pominiete = p.status === "done" && t.status !== "done";
                  return (
                    <tr key={t.id} className="hover:bg-[#fcfcfb]">
                      {/* max-w-0: długa nazwa się ucina, zamiast wypychać menu poza tabelę */}
                      <td className={cn(TD, "w-[26%] max-w-0")}>
                        <span className="flex min-w-0 items-center gap-2.5">
                          <TaskCheck task={t} onStatus={akcje.onStatus} />
                          <TaskName task={t} skipped={pominiete} onOpen={akcje.onOpen} />
                        </span>
                      </td>
                      <td className={TD}>
                        <span className={cn("inline-flex h-[22px] items-center gap-1.5 rounded-md px-2 text-xs font-medium", ODZNAKA[pominiete ? "todo" : t.status])}>
                          <i aria-hidden="true" className="size-1.5 rounded-[2px] bg-current" />
                          {pominiete ? "Pominięte" : TASK_STATUS[t.status].label}
                        </span>
                      </td>
                      <td className={TD}>
                        <span className={cn("inline-flex items-center gap-[5px]", pominiete && "opacity-50")}>
                          <i aria-hidden="true" className="size-2 flex-none rounded-[2px]" style={{ background: PRIORITY[t.priority].color }} />
                          {PRIORITY[t.priority].label}
                        </span>
                      </td>
                      <td className={TD}>
                        <TaskDue task={t} project={p} today={today} />
                      </td>
                      <td className={TD}>
                        {t.block && t.status !== "done" ? (
                          <span className="text-[12.5px] text-[#2f5239]">{blockLabel(t.block, today)}</span>
                        ) : (
                          <span className="text-[12.5px] text-muted-foreground">—</span>
                        )}
                      </td>
                      <td className={cn(TD, "text-right")}>
                        <TaskMenu task={t} {...akcje} className="size-7" />
                      </td>
                    </tr>
                  );
                })}
            </Fragment>
          ))}
        </tbody>
      </table>
    </div>
  );
}
