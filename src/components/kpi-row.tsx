"use client";

// The row of four equal number tiles at the top of a screen (.kpi in the mockups). Each tile has the same three lines:
// the full name, the number with its unit, one sentence.
import { useState } from "react";

import { ChangeBadge } from "@/components/change-badge";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

export type Kpi = {
  name: string;
  value: string;
  text: string;
  // A number that is bad news, such as kcal over the need: red
  bad?: boolean;
  // A tile that filters the screen (passwords): a button, pressed while its filter is on
  // Not together with `tri`: its badge is focusable and must not sit inside a button
  onClick?: () => void;
  pressed?: boolean;
  // The change badge beside the number, with its own tooltip
  tri?: { dir: "up" | "dn" | "eq"; h: string; d: string };
  // The tooltip of the whole tile: a table and a note under it
  tip?: { rows: [string, string][]; note?: string };
  // A number that is bad news, in red (.kpi-v.dn)
  bad?: boolean;
  // The end of `text` that stays visible when a long name before it does not fit
  textEnd?: string;
};

export function KpiRow({ label, items }: { label: string; items: Kpi[] }) {
  // Over the change badge, which has its own tooltip, the tile's tooltip stays closed
  const [openTile, setOpenTile] = useState<string | null>(null);
  const [overBadge, setOverBadge] = useState(false);
  return (
    <TooltipProvider>
      <section aria-label={label} className="grid grid-cols-4 rounded-[12px] border border-black/[.07] bg-white shadow-xs">
        {items.map((kpi) => {
          const Tag = kpi.onClick ? "button" : "div";
          const tile = (
            <Tag
              key={kpi.name}
              // A button is named by its text, so it keeps the value too
              {...(kpi.onClick ? { type: "button" as const, onClick: kpi.onClick, "aria-pressed": kpi.pressed } : { role: "group", "aria-label": kpi.name, tabIndex: kpi.tip && 0 })}
              className={cn(
                "min-w-0 border-l border-black/[.07] px-6 pt-5 pb-[22px] text-left outline-none first:rounded-l-[11px] first:border-l-0 last:rounded-r-[11px] focus-visible:shadow-[inset_0_0_0_2px_#1f3a2b] [&[tabindex]]:hover:bg-[#fafaf8] [&[tabindex]]:focus-visible:bg-[#fafaf8]",
                kpi.onClick && "cursor-pointer bg-transparent hover:bg-[#fafaf8] focus-visible:bg-[#fafaf8] aria-pressed:bg-[#f4f4f3] aria-pressed:shadow-[inset_0_-2px_0_#18181b] aria-pressed:hover:bg-[#efefed]",
              )}
            >
              <span className="block truncate text-sm leading-5 font-medium text-[#52525b]">{kpi.name}</span>
              <span className="mt-1.5 flex h-[38px] items-center">
                <b className={cn("min-w-0 truncate text-[30px] leading-[38px] font-semibold tracking-[-.03em] tabular-nums", kpi.bad && "text-[#b42318]")}>{kpi.value}</b>
                {kpi.tri && (
                  <span
                    className="ml-2 flex flex-none"
                    onPointerEnter={() => setOverBadge(true)}
                    onPointerLeave={() => setOverBadge(false)}
                    onFocus={() => setOverBadge(true)}
                    onBlur={() => setOverBadge(false)}
                  >
                    <ChangeBadge tri={kpi.tri} />
                  </span>
                )}
              </span>
              {kpi.textEnd ? (
                <span className="mt-1 flex text-sm leading-5 whitespace-nowrap text-muted-foreground" title={kpi.tip ? undefined : kpi.text + kpi.textEnd}>
                  <span className="truncate">{kpi.text}</span>
                  <span className="flex-none">{kpi.textEnd}</span>
                </span>
              ) : (
                <span className="mt-1 block truncate text-sm leading-5 text-muted-foreground" title={kpi.tip ? undefined : kpi.text}>
                  {kpi.text}
                </span>
              )}
            </Tag>
          );
          if (!kpi.tip) return tile;
          return (
            <Tooltip
              key={kpi.name}
              open={openTile === kpi.name && !overBadge}
              onOpenChange={(o) => setOpenTile((openName) => (o ? kpi.name : openName === kpi.name ? null : openName))}
            >
              <TooltipTrigger asChild>{tile}</TooltipTrigger>
              <TooltipContent side="bottom" align="start" className="flex max-w-[300px] min-w-[220px] flex-col gap-0.5 text-xs leading-[17px]">
                <b className="mb-1 font-mono text-xs font-medium tracking-[.06em] text-[#a1a1aa] uppercase">{kpi.name}</b>
                {kpi.tip.rows.map(([k, v], i) => (
                  <span key={`${i}-${k}`} className="flex items-baseline justify-between gap-5 py-0.5">
                    <span className="whitespace-nowrap text-[#a1a1aa]">{k}</span>
                    <em className="text-right font-medium text-[#fafafa] not-italic tabular-nums">{v}</em>
                  </span>
                ))}
                {kpi.tip.note && <span className="mt-1.5 border-t border-white/[.14] pt-1.5 text-[#a1a1aa]">{kpi.tip.note}</span>}
              </TooltipContent>
            </Tooltip>
          );
        })}
      </section>
    </TooltipProvider>
  );
}
