"use client";

import { useState, type ReactNode } from "react";

import { ChangeBadge } from "@/components/change-badge";
import { Progress } from "@/components/ui/progress";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { ReadoutValue } from "@/features/sport/sport-readouts";
import type { Readout } from "@/features/sport/stats-model";
import { cn } from "@/lib/utils";
import type { HabitReadout } from "./overview-model";

// Money uses the same card: descriptions are optional there, and noteTone sets the color of the line under the result
export type ReadoutCardItem = Omit<HabitReadout, "note" | "sub" | "tri" | "tip"> & {
  // v is a name, not a number; its size depends on the card width, so the card must be a container (MoneyReadouts)
  isName?: boolean;
  // v is "3:20" and a change should count up
  isTime?: boolean;
  note?: string;
  // the end of the line that is never cut
  noteEnd?: string;
  noteTone?: "up" | "down" | "warn";
  // The bar takes the color of the line under the result instead of green
  barTone?: boolean;
  // A red result (trash: the next item disappears in 3 days or sooner)
  alarm?: boolean;
  // A custom bar instead of the usual one (Food: eaten and planned)
  customBar?: ReactNode;
  sub?: string;
  tri?: Readout["tri"];
  tip: { rows: { k: string; v: string }[]; note?: string };
  // The card is a button (Passwords: table filter)
  onClick?: () => void;
  pressed?: boolean;
};

const CAPTION = "truncate text-[13px] leading-5 text-[#52525b]";

export function ReadoutCard({ r, last }: { r: ReadoutCardItem; last: boolean }) {
  // Over the change badge the card tooltip goes quiet
  const [open, setOpen] = useState(false);
  const [overBadge, setOverBadge] = useState(false);
  const Wrapper = r.onClick ? "button" : "div";
  return (
    <Tooltip open={open && !overBadge} onOpenChange={setOpen}>
      <TooltipTrigger asChild>
        <Wrapper
          {...(r.onClick ? { type: "button" as const, onClick: r.onClick, "aria-pressed": r.pressed } : { tabIndex: 0, role: "group", "aria-label": r.k })}
          className={cn(
            "flex min-w-0 cursor-default flex-col gap-1.5 border-l border-black/[.07] px-6 py-5 outline-none first:rounded-l-[11px] first:border-l-0 last:rounded-r-[11px] hover:bg-[#fafaf8] focus-visible:bg-[#fafaf8] focus-visible:shadow-[inset_0_0_0_2px_#1f3a2b]",
            r.onClick &&
              "cursor-pointer text-left aria-pressed:bg-[#f4f4f3] aria-pressed:shadow-[inset_0_-2px_0_#18181b] aria-pressed:hover:bg-[#efefed] aria-pressed:focus-visible:shadow-[inset_0_0_0_2px_#1f3a2b]",
          )}
        >
          <span className="kk truncate">{r.k}</span>
          {r.isName ? (
            <b
              className="truncate leading-9 font-semibold tracking-[-.03em]"
              style={{ fontSize: `clamp(18px, calc(100cqi / ${r.v.length * 0.56}), 28px)` }}
            >
              {r.v}
            </b>
          ) : (
            <span className={cn("flex items-baseline [&_b]:font-mono", r.alarm && "[&_b]:text-[#b42318]")}>
              <ReadoutValue v={r.v} u={r.u} isTime={r.isTime} />
              {r.tri && (
                <span
                  className="ml-3 flex self-center"
                  onPointerEnter={() => setOverBadge(true)}
                  onPointerLeave={() => setOverBadge(false)}
                  onFocus={() => setOverBadge(true)}
                  onBlur={() => setOverBadge(false)}
                >
                  <ChangeBadge tri={r.tri} />
                </span>
              )}
            </span>
          )}
          {r.bar !== undefined && (
            <Progress
              value={r.bar}
              aria-label={r.k}
              className={cn(
                "bg-black/[.06] *:data-[slot=progress-indicator]:bg-[#3f7350] *:data-[slot=progress-indicator]:duration-700",
                r.barTone && r.noteTone === "down" && "*:data-[slot=progress-indicator]:bg-[#b42318]",
                r.barTone && r.noteTone === "warn" && "*:data-[slot=progress-indicator]:bg-[#c2410c]",
              )}
            />
          )}
          {r.customBar}
          {r.note && (
            <span
              className={cn(
                CAPTION,
                r.noteEnd && "flex",
                r.k === "Ostatnia noc" && (r.note.startsWith("−") ? "text-[#b42318]" : "text-[#2f5239]"),
                r.noteTone && { up: "text-[#2f5239]", down: "text-[#b42318]", warn: "text-[#c2410c]" }[r.noteTone],
              )}
            >
              {r.noteEnd ? <span className="truncate">{r.note}</span> : r.note}
              {r.noteEnd && <span className="flex-none whitespace-pre">{r.noteEnd}</span>}
            </span>
          )}
          {/* A caption without a second line is darker */}
          {r.sub && (
            <span className={cn("flex min-w-0", r.note || r.tri ? "text-xs leading-5 text-muted-foreground" : CAPTION, r.pressed && "text-[#18181b]")}>
              <span className="truncate">{r.sub}</span>
              {r.subEnd && <span className="flex-none whitespace-pre">{r.subEnd}</span>}
            </span>
          )}
        </Wrapper>
      </TooltipTrigger>
      <TooltipContent
        side="bottom"
        align={last ? "end" : "start"}
        alignOffset={12}
        // Radix adds 10 px for the arrow: the tooltip overlaps the card by 6 px
        sideOffset={-16}
        className="flex max-w-[300px] min-w-[220px] flex-col gap-0.5 text-xs leading-4"
      >
        <b className="mb-1 font-mono text-[11px] font-medium tracking-[.06em] text-[#a1a1aa] uppercase">{r.k}</b>
        {r.tip.rows.map((x, i) => (
          <span key={i} className="flex items-baseline justify-between gap-5 py-0.5">
            <span title={x.k} className="max-w-[180px] flex-none truncate text-[#a1a1aa]">{x.k}</span>
            <em className="text-right font-medium text-[#fafafa] not-italic tabular-nums">{x.v}</em>
          </span>
        ))}
        {r.tip.note && (
          <span className={cn(r.tip.rows.length > 0 && "mt-1.5 border-t border-white/[.14] pt-1.5 text-[#a1a1aa]")}>{r.tip.note}</span>
        )}
      </TooltipContent>
    </Tooltip>
  );
}

export function HabitsReadouts({ items }: { items: HabitReadout[] }) {
  return (
    <TooltipProvider>
      <section
        aria-label="Odczyt nawyków i snu"
        className="grid grid-cols-6 rounded-[12px] border border-black/[.07] bg-white shadow-xs max-[1100px]:grid-cols-3"
      >
        {items.map((r, i) => (
          <ReadoutCard key={r.k} r={r} last={i === items.length - 1} />
        ))}
      </section>
    </TooltipProvider>
  );
}
