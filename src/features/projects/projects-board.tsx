"use client";

// Tablica projektów według stanu (CMProjects .pf-kb): przeciągnięcie karty zmienia stan, z klawiatury to samo robi menu „…”
import { useState } from "react";
import Link from "next/link";

import { Progress } from "@/components/ui/progress";
import { cn } from "@/lib/utils";
import { ConditionBadge } from "./condition-badge";
import { condition, dm, type Project, type ProjectsData, type ProjectStatus } from "./model";
import { PASEK, ProjectMenu, type QuickChange } from "./projects-table";

export const COLUMNS: Record<ProjectStatus, { label: string; color: string }> = {
  wip: { label: "W toku", color: "#3f7350" },
  plan: { label: "Planowane", color: "#a1a1aa" },
  hold: { label: "Wstrzymane", color: "#b45309" },
  done: { label: "Zrobione", color: "#2f5239" },
};

export function ProjectsBoard({
  data,
  projects,
  onChange,
  onDrop,
}: {
  data: ProjectsData;
  // przefiltrowane i posortowane
  projects: Project[];
  onChange: (p: Project, ch: QuickChange) => void;
  onDrop: (p: Project, to: ProjectStatus) => void;
}) {
  const [przeciagana, setPrzeciagana] = useState<string | null>(null);
  const [nad, setNad] = useState<ProjectStatus | null>(null);
  function koniec() {
    setPrzeciagana(null);
    setNad(null);
  }

  return (
    <div className="grid grid-cols-4 items-start gap-3 px-6 py-4">
      {(Object.keys(COLUMNS) as ProjectStatus[]).map((stan) => {
        const karty = projects.filter((p) => p.status === stan);
        return (
          <section
            key={stan}
            aria-label={COLUMNS[stan].label}
            // Tylko nasze karty: plik upuszczony z pulpitu nie jest przyjmowany
            onDragOver={(e) => {
              if (przeciagana === null) return;
              e.preventDefault();
              setNad(stan);
            }}
            onDrop={(e) => {
              e.preventDefault();
              const p = projects.find((x) => x.id === przeciagana);
              koniec();
              if (p && p.status !== stan) onDrop(p, stan);
            }}
            className={cn(
              "flex min-h-[380px] min-w-0 flex-col gap-2 rounded-[8px] border border-dashed border-transparent bg-[#f6f6f5] p-2 transition-colors duration-150",
              nad === stan && "border-[#93bb9e] bg-[#ecf5ee]",
            )}
          >
            <header className="flex h-7 items-center gap-2 px-1 text-[13px]">
              <i aria-hidden="true" className="size-2 flex-none rounded-[2px]" style={{ background: COLUMNS[stan].color }} />
              <b className="truncate font-semibold">{COLUMNS[stan].label}</b>
              <span className="font-mono text-[11px] text-muted-foreground">{karty.length}</span>
            </header>
            {karty.map((p) => {
              const c = condition(p, data.today);
              const termin = stan === "done" ? (p.finishedOn ?? p.due) : p.due;
              return (
                <article
                  key={p.id}
                  aria-label={p.title}
                  draggable
                  onDragStart={(e) => {
                    e.dataTransfer.effectAllowed = "move";
                    e.dataTransfer.setData("text/plain", p.title);
                    setPrzeciagana(p.id);
                  }}
                  onDragEnd={koniec}
                  className={cn(
                    "flex min-w-0 cursor-grab animate-[rh-rise_.35s_cubic-bezier(.16,1,.3,1)_backwards] flex-col gap-2 rounded-[8px] border border-black/[.07] bg-white px-3 py-2.5 shadow-xs hover:shadow-[0_4px_12px_rgba(0,0,0,.07)]",
                    przeciagana === p.id && "opacity-40",
                  )}
                >
                  <div className="-mr-1.5 flex h-6 items-center justify-between gap-1.5">
                    <span className="truncate font-mono text-[11px] tracking-[.06em] text-muted-foreground uppercase">{data.areas.find((a) => a.id === p.areaId)?.name}</span>
                    <ProjectMenu p={p} onChange={onChange} className="size-6 [&_svg]:size-3.5!" />
                  </div>
                  {/* Link sam jest przeciągalny i zabrałby przeciąganie karcie */}
                  <Link
                    href={`/projekty/${p.id}`}
                    title={p.title}
                    draggable={false}
                    className={cn(
                      "truncate rounded-sm leading-5 font-semibold no-underline underline-offset-3 outline-none hover:underline focus-visible:shadow-focus",
                      stan === "done" ? "text-muted-foreground" : "text-[#18181b]",
                    )}
                  >
                    {p.title}
                  </Link>
                  <div className="flex items-center gap-1 font-mono text-[11.5px] leading-5 whitespace-nowrap text-muted-foreground">
                    <span className="font-sans">
                      <ConditionBadge p={p} today={data.today} short />
                    </span>
                    <span className="ml-auto">{termin ? dm(termin) : "bez terminu"}</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <Progress aria-hidden="true" value={c.total ? Math.round((c.done / c.total) * 100) : 0} className={PASEK} />
                    <span className="font-mono text-xs leading-5 text-[#52525b] tabular-nums">{`${c.done}/${c.total}`}</span>
                  </div>
                </article>
              );
            })}
            {karty.length === 0 && (
              <div className="grid h-16 place-items-center rounded-[8px] border border-dashed border-black/[.12] text-center text-xs text-muted-foreground">Przeciągnij tutaj</div>
            )}
          </section>
        );
      })}
    </div>
  );
}
