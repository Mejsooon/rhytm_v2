"use client";

// Odznaka kondycji projektu (CMProjects .pf-kd) z wyjaśnieniem w dymku
import type { IsoDate } from "@/components/controls/calendar-math";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { condition, conditionTip, PROJECT_STATUS, type Condition, type Project } from "./model";

const KOLOR: Record<Condition["key"], string> = {
  late: "bg-[#fdecec] text-[#b42318]",
  risk: "bg-[#fff7ed] text-[#c2410c]",
  ok: "bg-[#ecf5ee] text-[#3f7350]",
  all: "bg-[#ecf5ee] text-[#3f7350]",
  new: "bg-[#eef2fd] text-[#2643a8]",
  none: "bg-[#f4f4f5] text-muted-foreground",
  done: "gap-1 bg-[#f4f4f5] px-[5px] tracking-[-.01em] text-[#2f5239]",
};

// short: na karcie tablicy, sama ocena bez wyniku „14/24” i bez fokusu
export function ConditionBadge({ p, today, short = false }: { p: Project; today: IsoDate; short?: boolean }) {
  const c = condition(p, today);
  const opis = conditionTip(c, p, today);
  const wyglad = cn(
    "inline-flex h-6 cursor-default items-center gap-1.5 rounded-sm px-2 text-xs font-medium whitespace-nowrap outline-none focus-visible:shadow-[0_0_0_2px_#1f3a2b]",
    KOLOR[c.key],
  );
  const kropka = <i aria-hidden="true" className="size-1.5 flex-none rounded-[1px] bg-current" />;
  if (short) {
    if (c.key === "none") return null;
    return (
      <span title={opis} className={cn(wyglad, "h-[22px] px-[7px]", c.key === "new" && "gap-1 px-[5px]")}>
        {kropka}
        {c.label.split(" · ")[0]}
      </span>
    );
  }
  return (
    <TooltipProvider>
      <Tooltip>
        <TooltipTrigger asChild>
          <span tabIndex={0} className={wyglad}>
            {kropka}
            {c.label}
          </span>
        </TooltipTrigger>
        <TooltipContent side="bottom" align="start" className="flex w-[280px] flex-col gap-0.5 text-left text-xs leading-4 text-wrap">
          <b className="font-mono text-[11px] font-medium tracking-[.06em] text-[#a1a1aa] uppercase">{c.key === "none" ? PROJECT_STATUS[p.status] : c.label}</b>
          {opis}
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}
