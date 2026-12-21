"use client";

import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

// A change against the average, next to a number. Needs TooltipProvider
export function ChangeBadge({
  tri,
  side = "bottom",
  className,
}: {
  tri: { dir: "up" | "dn" | "eq"; h: string; d: string };
  side?: "top" | "bottom";
  className?: string;
}) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span
          tabIndex={0}
          role="img"
          aria-label={`${tri.h}: ${tri.d}`}
          className={cn(
            "inline-grid size-[18px] flex-none cursor-help place-items-center self-center rounded-[4px] outline-none focus-visible:shadow-[0_0_0_2px_#fff,0_0_0_4px_#3f7350]",
            tri.dir === "up"
              ? "bg-[rgba(63,115,80,.12)] text-[#2f5239]"
              : tri.dir === "dn"
                ? "bg-[rgba(208,138,42,.15)] text-[#b45309]"
                : "bg-black/5 text-muted-foreground",
            className,
          )}
        >
          {tri.dir === "eq" ? (
            // "=" drawn with two dashes
            <i aria-hidden="true" className="h-1.5 w-2 border-y-[1.5px] border-current" />
          ) : (
            <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true" className={cn(tri.dir === "dn" && "rotate-180")}>
              <path d="M5 1.5 9.2 8.5H.8z" fill="currentColor" />
            </svg>
          )}
        </span>
      </TooltipTrigger>
      <TooltipContent side={side} className="flex max-w-60 flex-col gap-0.5 text-xs leading-4">
        <b className="font-semibold text-white">{tri.h}</b>
        <span className="text-[#d4d4d8]">{tri.d}</span>
      </TooltipContent>
    </Tooltip>
  );
}
