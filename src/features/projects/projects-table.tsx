"use client";

// Tabela projektów (CMProjects .pf-t) i menu projektu, wspólne z tablicą
import Link from "next/link";
import { ChevronDown, Ellipsis } from "lucide-react";

import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Progress } from "@/components/ui/progress";
import { hm } from "@/features/learn/model";
import { plPlural } from "@/features/sport/model";
import { cn } from "@/lib/utils";
import { ConditionBadge } from "./condition-badge";
import { condition, currentMilestone, dm, dniOd, milestoneState, relDays, type Project, type ProjectsData, type ProjectStatus } from "./model";
import type { ProjectChange } from "./project-change";

export type ProjectSort = "condition" | "due";
// Zmiana z menu albo z przeciągnięcia; edycja ma własne okno
export type QuickChange = Exclude<ProjectChange, { kind: "edit" }>;

export const MENU =
  "flex flex-col gap-0.5 rounded-[12px] border-[#e4e4e7] p-1.5 shadow-[0_16px_40px_rgba(16,24,40,.16)] data-[state=closed]:pointer-events-none data-[state=open]:[animation:rh-mnin_.18s_cubic-bezier(.16,1,.3,1)_both]!";
export const POZYCJA = "cursor-pointer gap-2.5 rounded-lg px-2 py-1.5 text-[13px] leading-5 font-medium text-foreground no-underline focus:bg-[#f4f4f5]";
export const PASEK =
  "min-w-0 flex-1 bg-black/[.06] *:data-[slot=progress-indicator]:animate-[rh-fill_.8s_cubic-bezier(.16,1,.3,1)_backwards] *:data-[slot=progress-indicator]:rounded-full *:data-[slot=progress-indicator]:bg-[#3f7350]";
const TH =
  "h-10 border-b border-black/[.07] bg-[#fafafa] px-2 text-left font-mono text-[11px] font-medium tracking-[.07em] whitespace-nowrap text-muted-foreground uppercase first:pl-6 last:pr-4";
const TD = "h-[52px] border-t border-black/[.07] px-2 py-0 whitespace-nowrap group-first/k:border-t-0 first:pl-6 last:pr-4";
const LINIA = "truncate text-xs leading-4 text-muted-foreground";
const LICZBA = "truncate font-mono text-[12.5px] leading-5 font-medium tabular-nums";

const AKCJE: Record<ProjectStatus, [nazwa: string, to: ProjectStatus][]> = {
  wip: [["Wstrzymaj", "hold"], ["Zakończ projekt", "done"]],
  hold: [["Wznów", "wip"], ["Zakończ projekt", "done"]],
  plan: [["Zacznij teraz", "wip"], ["Zakończ projekt", "done"]],
  done: [["Przywróć do W toku", "wip"]],
};

export function ProjectMenu({ p, onChange, className }: { p: Project; onChange: (p: Project, ch: QuickChange) => void; className: string }) {
  return (
    // modal={false}: menu modalne blokowałoby kliknięcia w oknie, które się z niego otwiera
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon-sm" aria-label={`Akcje: ${p.title}`} className={cn("flex-none rounded-md text-[#18181b]", className)}>
          <Ellipsis aria-hidden="true" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" sideOffset={6} className={cn(MENU, "w-[210px]")}>
        <DropdownMenuItem asChild className={POZYCJA}>
          <Link href={`/projekty/${p.id}`}>Otwórz projekt</Link>
        </DropdownMenuItem>
        {AKCJE[p.status].map(([nazwa, to]) => (
          <DropdownMenuItem key={nazwa} className={POZYCJA} onSelect={() => onChange(p, { kind: "status", to })}>
            {nazwa}
          </DropdownMenuItem>
        ))}
        <DropdownMenuSeparator className="-mx-1.5 my-1 bg-[#f0f0f2]" />
        <DropdownMenuItem className={cn(POZYCJA, "text-[#b42318] focus:text-[#b42318]")} onSelect={() => onChange(p, { kind: "delete" })}>
          Usuń projekt
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function ProjectsTable({
  data,
  projects,
  sort,
  onSort,
  onChange,
}: {
  data: ProjectsData;
  // przefiltrowane i posortowane
  projects: Project[];
  sort: ProjectSort;
  onSort: (s: ProjectSort) => void;
  onChange: (p: Project, ch: QuickChange) => void;
}) {
  const { today, areas } = data;
  const sortuj = (klucz: ProjectSort, nazwa: string) => (
    <button
      type="button"
      onClick={() => onSort(klucz)}
      className={cn(
        "relative inline-flex after:absolute after:-inset-1 cursor-pointer items-center gap-1 rounded-sm border-0 bg-transparent p-0 tracking-[inherit] uppercase outline-none hover:text-[#18181b] focus-visible:shadow-focus",
        sort === klucz ? "text-[#18181b]" : "[&_svg]:opacity-35",
      )}
    >
      {nazwa}
      <ChevronDown aria-hidden="true" strokeWidth={2.5} className="size-[11px]" />
    </button>
  );

  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[780px] table-fixed border-collapse text-sm">
        <thead>
          <tr>
            <th scope="col" className={TH}>Projekt</th>
            <th scope="col" className={cn(TH, "w-[116px]")} aria-sort={sort === "condition" ? "ascending" : "none"}>
              {sortuj("condition", "Kondycja")}
            </th>
            <th scope="col" className={cn(TH, "w-[90px] @min-[1000px]/projekty:w-[140px]")}>Postęp</th>
            <th scope="col" className={cn(TH, "w-[120px] @min-[1000px]/projekty:w-[22%]")}>Bieżący kamień</th>
            <th scope="col" className={cn(TH, "w-[80px] @min-[1000px]/projekty:w-[116px]")} aria-sort={sort === "due" ? "ascending" : "none"}>
              {sortuj("due", "Termin")}
            </th>
            <th scope="col" className={cn(TH, "w-[92px]")}>Prognoza</th>
            <th scope="col" className={cn(TH, "w-[94px] text-right")}>Czas tydz.</th>
            <th scope="col" className={cn(TH, "w-[42px]")}>
              <span className="sr-only">Akcje</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {projects.map((p) => {
            const c = condition(p, today);
            const kamien = currentMilestone(p, today);
            const stan = kamien && milestoneState(p, kamien, today);
            const oddany = p.status === "done";
            const termin = oddany ? (p.finishedOn ?? p.due) : p.due;
            const czas = p.weeks.at(-1)?.done ?? 0;
            return (
              <tr key={p.id} className="group/k hover:bg-[#fcfcfb]">
                <td className={TD}>
                  <Link href={`/projekty/${p.id}`} title={p.title} className="group/n flex min-w-0 flex-col rounded-sm text-inherit no-underline outline-none focus-visible:shadow-focus">
                    <b className={cn("truncate leading-5 font-medium underline-offset-3 group-hover/n:underline", oddany && "text-muted-foreground")}>{p.title}</b>
                    <span className={LINIA}>
                      {areas.find((a) => a.id === p.areaId)?.name}
                      {p.repo && (
                        <>
                          {" · "}
                          <em className="font-mono text-[11.5px] not-italic">{p.repo}</em>
                        </>
                      )}
                    </span>
                  </Link>
                </td>
                <td className={TD}>
                  <ConditionBadge p={p} today={today} />
                </td>
                <td className={TD}>
                  <span className="flex items-center gap-1.5">
                    <Progress value={c.total ? Math.round((c.done / c.total) * 100) : 0} aria-label={`Postęp: ${p.title}`} className={PASEK} />
                    <span className="font-mono text-xs text-[#52525b] tabular-nums">{`${c.done}/${c.total}`}</span>
                  </span>
                </td>
                <td className={TD}>
                  <b title={kamien?.name} className="block truncate text-[13.5px] leading-5 font-medium">
                    {kamien?.name ?? "—"}
                  </b>
                  {kamien && <span className={cn(LINIA, "block")}>{`${stan?.total ? `${stan.done}/${stan.total} · ` : ""}do ${dm(kamien.to)}`}</span>}
                </td>
                <td className={TD}>
                  <b className={cn(LICZBA, "block")}>{termin ? dm(termin) : "—"}</b>
                  <span className={cn(LINIA, "block", c.key === "late" && "text-[#b42318]", !termin && !oddany && "text-muted-foreground")}>
                    {oddany ? "oddany" : termin ? relDays(dniOd(today, termin)) : "bez terminu"}
                  </span>
                </td>
                <td className={TD}>
                  <b className={cn(LICZBA, "block")}>{c.forecast ? dm(c.forecast) : "—"}</b>
                  {c.slack !== null && (
                    <span className={cn(LINIA, "block", { ok: "text-[#3f7350]", risk: "text-[#c2410c]", late: "text-[#b42318]" }[c.key as "ok" | "risk" | "late"])}>
                      {`${c.slack >= 0 ? "zapas " : "+"}${plPlural(Math.abs(c.slack), "dzień", "dni", "dni")}`}
                    </span>
                  )}
                </td>
                <td className={TD}>
                  <span className="flex flex-col items-end gap-1.5 font-mono text-[12.5px] leading-[19px] tabular-nums">
                    {p.status === "wip" ? `${hm(czas)} / ${hm(p.planHours * 60)}` : <span className="text-muted-foreground">—</span>}
                    <Progress
                      aria-hidden="true"
                      value={p.status === "wip" ? Math.min(100, Math.round((czas / (p.planHours * 60)) * 100)) : 0}
                      className={cn(PASEK, "w-[76px] flex-none")}
                    />
                  </span>
                </td>
                <td className={TD}>
                  <span className="flex justify-end">
                    <ProjectMenu p={p} onChange={onChange} className="size-7" />
                  </span>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
