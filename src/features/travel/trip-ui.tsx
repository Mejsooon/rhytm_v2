"use client";

import type { ComponentProps } from "react";

import { Input } from "@/components/ui/input";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { FLD, INPUT, LBL_12, SEG } from "@/features/sport/sport-dialog";
import { CHIP } from "@/features/today/move-dialog";
import { cn } from "@/lib/utils";
import type { TripPage } from "./model";

export const LINK =
  "ml-auto inline-flex flex-none cursor-pointer items-center gap-1 rounded-sm border-0 bg-transparent p-0 font-sans text-[13px] font-medium text-[#3f7350] no-underline underline-offset-3 outline-none hover:underline focus-visible:shadow-focus disabled:pointer-events-none disabled:opacity-50";
export const ENTRANCE = "animate-[rh-rise_.6s_cubic-bezier(.16,1,.3,1)_both]";
// The line at the bottom of a section
export const FOOT = "m-0 flex items-center gap-1.5 border-t border-black/[.07] px-6 py-3 font-mono text-xs leading-5 text-muted-foreground";
// The line at the bottom of a block opened from the heading
export const PANEL_FOOT = "flex items-center justify-between gap-3 border-t border-black/[.07] px-5 py-3 text-[13px] leading-5 text-[#52525b] [&_b]:font-medium [&_b]:text-[#18181b]";
// The label of SportDialog is 11 px on the screens that still wait for the new layout
export const DIALOG_LABEL = "[&_.kk]:text-xs";
export const PREVIEW = "flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5 rounded-[6px] border border-black/[.07] bg-[#fafaf8] px-3 py-2.5 whitespace-nowrap";
export const PANEL_FIELD = cn(INPUT, "h-8 w-full font-sans text-[13.5px]");

export function Field({ id, label, unit, className, ...props }: ComponentProps<typeof Input> & { id: string; label: string; unit?: string }) {
  return (
    <div className={FLD}>
      <label htmlFor={id} className={LBL_12}>
        {label}
      </label>
      <span className="relative block">
        <Input id={id} autoComplete="off" {...props} className={cn(INPUT, "w-full font-sans", unit && "pr-9", className)} />
        {unit && (
          <span aria-hidden="true" className="pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 text-xs text-muted-foreground">
            {unit}
          </span>
        )}
      </span>
    </div>
  );
}

export function Segment<T extends string>({
  label,
  value,
  options,
  onChange,
  className,
}: {
  label: string;
  value: T;
  options: readonly (readonly [T, string])[];
  onChange: (v: T) => void;
  className?: string;
}) {
  return (
    <ToggleGroup type="single" variant="outline" aria-label={label} value={value} onValueChange={(v) => v && onChange(v as T)} className="bg-white">
      {options.map(([v, t]) => (
        <ToggleGroupItem key={v} value={v} className={cn(SEG, className)}>
          {t}
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  );
}

export function AccountChips({ label, accounts, value, onChange }: { label: string; accounts: TripPage["accounts"]; value: string; onChange: (id: string) => void }) {
  return (
    <div className={FLD}>
      <span className={LBL_12}>{label}</span>
      <ToggleGroup type="single" aria-label={label} value={value} onValueChange={(v) => v && onChange(v)} spacing={1.5} className="w-full flex-wrap">
        {accounts.map((a) => (
          <ToggleGroupItem key={a.id} value={a.id} className={cn(CHIP, "max-w-full font-medium")}>
            <span className="truncate">{a.name}</span>
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
    </div>
  );
}
