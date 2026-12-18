"use client";

import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger } from "@/components/ui/select";
import type { ProjectOption } from "@/features/projects/load-projects";
import { PROJECT_COLORS } from "@/features/projects/model";

// Only a project in progress has its color, the others are gray
export const projectDot = (p: ProjectOption) => (p.status === "wip" ? PROJECT_COLORS[p.color].col : "#a1a1aa");

// Radix Select does not accept an empty value
const NO_PROJECT = "none";
// A project on hold or finished is in the list only as the block's current one
const STATUS = { wip: "w toku", plan: "planowany", hold: "", done: "" };
export const SELECT_FIELD =
  "w-full gap-2.5 rounded-[6px] border-black/10 bg-white px-2.5 hover:border-[#c4c4cc] focus-visible:border-[#3f7350] focus-visible:ring-[#3f7350]/15 aria-expanded:border-[#3f7350] aria-expanded:shadow-[0_0_0_3px_rgba(63,115,80,.15)] [&>svg]:size-3.5 [&>svg]:text-muted-foreground [&>svg]:opacity-100";
export const LIST =
  "max-h-[min(270px,var(--radix-select-content-available-height))] w-[340px] rounded-[8px] border-black/[.07] shadow-[0_10px_15px_-3px_rgba(0,0,0,.1),0_4px_6px_-4px_rgba(0,0,0,.1)] [&>[data-radix-select-viewport]]:min-w-0";
export const OPTION =
  "h-[30px] cursor-pointer rounded-[6px] px-2.5 py-0 text-[13px] focus:bg-[#f4f4f5] data-[state=checked]:bg-[#18181b] data-[state=checked]:font-semibold data-[state=checked]:text-white [&>[data-slot=select-item-indicator]]:hidden *:[span]:last:min-w-0 *:[span]:last:flex-1 *:[span]:last:justify-between";

export function ProjectField({
  options,
  value,
  onChange,
}: {
  options: ProjectOption[];
  value: ProjectOption | null;
  onChange: (p: ProjectOption | null) => void;
}) {
  const projectName = value?.title ?? "Bez projektu";
  return (
    <div className="mb-1.5 flex min-w-0 flex-col gap-1.5">
      <span className="block font-mono text-[11px] font-normal tracking-[.07em] text-muted-foreground uppercase">
        Projekt <span className="font-normal text-[#52525b]">opcjonalnie</span>
      </span>
      <Select value={value?.id ?? NO_PROJECT} onValueChange={(id) => onChange(options.find((p) => p.id === id) ?? null)}>
        <SelectTrigger
          aria-label={`Projekt: ${projectName}`}
          className={SELECT_FIELD}
        >
          <i
            aria-hidden="true"
            className="size-[7px] flex-none rounded-full"
            style={{ background: value ? projectDot(value) : "#d4d4d8" }}
          />
          <span className="min-w-0 flex-1 truncate text-left">{projectName}</span>
        </SelectTrigger>
        <SelectContent
          position="popper"
          align="start"
          sideOffset={2}
          className={LIST}
        >
          <SelectGroup className="flex flex-col gap-0.5">
            <SelectLabel className="pt-1.5 pb-1 text-[11px] leading-5 font-medium text-muted-foreground">W toku i planowane</SelectLabel>
            <SelectItem value={NO_PROJECT} className={OPTION}>
              Bez projektu
            </SelectItem>
            {options.map((p) => (
              <SelectItem key={p.id} value={p.id} className={OPTION}>
                <span className="truncate">{p.title}</span>
                {STATUS[p.status] && <span className="flex-none text-xs font-normal opacity-75">{STATUS[p.status]}</span>}
              </SelectItem>
            ))}
          </SelectGroup>
        </SelectContent>
      </Select>
      {value && <span className="text-xs text-[#52525b]">Po oznaczeniu „Zrobione” czas bloku doliczy się do projektu.</span>}
    </div>
  );
}
