"use client";

// Wspólne części prawej kolumny wyjazdu i jej okien (CMTrip): panel, pole z etykietą, segmenty i wybór konta
import type { ComponentProps, ReactNode } from "react";

import { Input } from "@/components/ui/input";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { ETYKIETA } from "@/features/learn/genres-dialog";
import { NAGLOWEK, PANEL } from "@/features/projects/portfolio-side";
import { FLD, POLE, SEG } from "@/features/sport/sport-dialog";
import { CHIP } from "@/features/today/move-dialog";
import { cn } from "@/lib/utils";
import type { TripPage } from "./model";

export const LINK =
  "ml-auto inline-flex flex-none cursor-pointer items-center gap-1 rounded-sm border-0 bg-transparent p-0 font-sans text-[13px] font-medium text-[#3f7350] no-underline underline-offset-3 outline-none hover:underline focus-visible:shadow-focus disabled:pointer-events-none disabled:opacity-50";
// .tp-pv
export const PODGLAD = "flex items-baseline gap-2.5 rounded-[6px] border border-black/[.07] bg-[#fafaf8] px-3 py-2.5 whitespace-nowrap";
// .inp w panelach prawej kolumny
export const POLE_PANELU = cn(POLE, "h-8 w-full font-sans text-[13.5px]");

export function SidePanel({
  id,
  nr,
  title,
  count,
  right,
  footer,
  delay,
  highlight = false,
  children,
}: {
  id: string;
  nr: string;
  title: string;
  count?: ReactNode;
  right: ReactNode;
  footer: ReactNode;
  // Opóźnienie wejścia w ms
  delay: number;
  highlight?: boolean;
  children: ReactNode;
}) {
  return (
    <section
      id={id}
      aria-labelledby={`${id}-t`}
      className={cn(PANEL, "scroll-mt-4", highlight && "shadow-[0_0_0_2px_#18181b,0_1px_2px_rgba(0,0,0,.05)]")}
      style={{ animationDelay: `${delay}ms` }}
    >
      <div className={NAGLOWEK}>
        <span id={`${id}-t`} className="kk whitespace-nowrap">
          :: {nr} · <b className="font-medium text-[#18181b]">{title}</b>
          {count !== undefined && <> · {count}</>}
        </span>
        {right}
      </div>
      {children}
      <p className="m-0 flex items-center gap-1.5 border-t border-black/[.07] px-6 py-3 font-mono text-[11.5px] leading-5 whitespace-nowrap text-muted-foreground [&_b]:font-medium [&_b]:text-[#18181b] [&>span:first-child]:min-w-0 [&>span:first-child]:truncate">
        {footer}
      </p>
    </section>
  );
}

// .fld: etykieta, pole i jednostka po prawej
export function Field({ id, label, unit, className, ...props }: ComponentProps<typeof Input> & { id: string; label: string; unit?: string }) {
  return (
    <div className={FLD}>
      <label htmlFor={id} className={ETYKIETA}>
        {label}
      </label>
      <span className="relative block">
        <Input id={id} autoComplete="off" {...props} className={cn(POLE, "w-full font-sans", unit && "pr-9", className)} />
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
      <span className={ETYKIETA}>{label}</span>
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
