"use client";

import { useEffect, useState } from "react";
import { CheckIcon, ChevronDownIcon } from "lucide-react";
import { Popover as PopoverPrimitive } from "radix-ui";

import type { IsoDate } from "@/components/controls/calendar-math";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent } from "@/components/ui/popover";
import { loadBlockTaskOptions, type BlockTaskOption } from "@/features/projects/block-tasks";
import { plPlural } from "@/features/sport/model";
import { cn } from "@/lib/utils";
import { SELECT_FIELD } from "./project-field";

export type TaskOptions = Awaited<ReturnType<typeof loadBlockTaskOptions>>;
export const tasksText = (n: number) => plPlural(n, "zadanie", "zadania", "zadań");

// null = still loading
export function useTaskOptions(projectId: string | null, at: { blockId: string; date: IsoDate } | null): TaskOptions | null {
  const [state, setState] = useState<{ key: string; result: TaskOptions } | null>(null);
  const blockId = at?.blockId ?? "";
  const date = at?.date ?? "";
  const key = `${projectId}|${blockId}|${date}`;
  useEffect(() => {
    if (projectId === null) return;
    let active = true;
    loadBlockTaskOptions(projectId, blockId ? { blockId, date } : null)
      .catch(() => ({ ok: false as const, message: "Nie udało się wczytać zadań projektu." }))
      .then((result) => active && setState({ key, result }));
    return () => {
      active = false;
    };
  }, [projectId, blockId, date, key]);
  return projectId !== null && state?.key === key ? state.result : null;
}

export function ProjectTaskList({ options, selected, onToggle }: { options: BlockTaskOption[]; selected: string[]; onToggle: (id: string) => void }) {
  const milestones = [...new Set(options.map((o) => o.milestone))];
  return milestones.map((milestone) => (
    <div key={milestone} role="group" aria-label={milestone}>
      <span aria-hidden="true" className="block px-2 pt-2 pb-1 font-mono text-[11px] tracking-[.06em] text-muted-foreground uppercase">
        {milestone}
      </span>
      {options
        .filter((o) => o.milestone === milestone)
        .map((o) => {
          const on = selected.includes(o.id);
          return (
            <button
              key={o.id}
              type="button"
              role="checkbox"
              aria-checked={on}
              onClick={() => onToggle(o.id)}
              className="flex w-full cursor-pointer items-start gap-2.5 rounded-[6px] border-0 bg-transparent px-2 py-1.5 text-left text-[13px] leading-[18px] text-[#18181b] outline-none hover:bg-black/[.04] focus-visible:shadow-focus"
            >
              <i
                aria-hidden="true"
                className={cn("mt-px grid size-4 flex-none place-items-center rounded-[4px] border border-[#8a8a86] text-transparent", on && "border-[#3f7350] bg-[#3f7350] text-white")}
              >
                <CheckIcon className="size-[11px]" strokeWidth={3} />
              </i>
              <span className="min-w-0 break-words">
                {o.title}
                {o.sub && <small className="block text-xs leading-4 text-muted-foreground">{o.sub}</small>}
              </span>
            </button>
          );
        })}
    </div>
  ));
}

export function ProjectTaskField({
  options,
  selected,
  onToggle,
  series,
}: {
  options: BlockTaskOption[];
  selected: string[];
  onToggle: (id: string) => void;
  // A recurring block: the tasks go to one occurrence only
  series: string | null;
}) {
  const text = options.filter((o) => selected.includes(o.id)).map((o) => o.title).join(", ") || "Bez zadań, wybierz z listy";
  return (
    <div className="mb-1.5 flex min-w-0 flex-col gap-1.5">
      <span className="block font-mono text-[11px] font-normal tracking-[.07em] text-muted-foreground uppercase">
        Zadania z projektu <span className="font-normal text-[#52525b]">opcjonalnie</span>
      </span>
      {/* modal: without it the block dialog blocks wheel scrolling of the list */}
      <Popover modal>
        <PopoverPrimitive.Trigger asChild>
          <Button type="button" variant="outline" aria-label={`Zadania z projektu: ${text}`} className={cn(SELECT_FIELD, "h-9 justify-between text-sm font-normal shadow-xs has-[>svg]:px-2.5")}>
            <span className="min-w-0 flex-1 truncate text-left">{text}</span>
            <ChevronDownIcon aria-hidden="true" />
          </Button>
        </PopoverPrimitive.Trigger>
        <PopoverContent align="start" sideOffset={2} aria-label="Zadania z projektu" className="max-h-[min(300px,var(--radix-popover-content-available-height))] w-[460px] max-w-[calc(100vw-32px)] overflow-y-auto rounded-[8px] border-black/[.07] p-1.5">
          <ProjectTaskList options={options} selected={selected} onToggle={onToggle} />
        </PopoverContent>
      </Popover>
      {series && selected.length > 0 && <span className="text-xs text-[#52525b]">{series}</span>}
    </div>
  );
}
