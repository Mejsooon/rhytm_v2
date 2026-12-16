"use client";

// Wspólne części Ustawień wg CMSettings: sekcja z opisem po lewej, panel z wierszami 56 px, stopka i kontrolki.
import * as React from "react";
import { ChevronsUpDown, Minus, Plus } from "lucide-react";
import { Select as SelectPrimitive } from "radix-ui";

import { Select, SelectContent, SelectItem, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { cn } from "@/lib/utils";

// .btn.s i .btn.s.dng
export const BTN_S = "h-8 border-black/10 bg-white px-3 text-[13.5px] hover:bg-[#f6f6f6] hover:text-[#18181b]";
export const BTN_DNG = cn(BTN_S, "border-[#f3d4d2] text-[#b42318] hover:bg-[#fef2f2] hover:text-[#b42318]");
const LINIA = "border-black/[.07]";

export function Section({
  title,
  description,
  nr,
  name = title,
  meta,
  testId,
  children,
}: {
  title: string;
  description: React.ReactNode;
  // Numer w etykiecie „:: 02 · NAZWA”
  nr: string;
  name?: string;
  // Po prawej w nagłówku panelu
  meta?: React.ReactNode;
  testId?: string;
  children: React.ReactNode;
}) {
  const id = React.useId();
  return (
    <section
      aria-labelledby={id}
      data-testid={testId}
      className={cn("grid grid-cols-[260px_minmax(0,1fr)] gap-x-10 border-t py-6 first:border-t-0 first:pt-1", LINIA)}
    >
      <div>
        <h3 id={id} className="m-0 mb-1.5 font-[family-name:var(--font-dm-sans)] text-base leading-[22px] font-medium tracking-[-.01em]">
          {title}
        </h3>
        <p className="m-0 text-[13.5px] leading-5 text-[#52525b]">{description}</p>
      </div>
      <div className={cn("min-w-0 rounded-[12px] border bg-white shadow-xs", LINIA)}>
        <div className="flex min-h-12 items-center justify-between gap-3 px-6 py-2">
          <span className="kk">
            :: {nr} · <b>{name}</b>
          </span>
          {typeof meta === "string" ? <span className="kk">{meta}</span> : meta}
        </div>
        {children}
      </div>
    </section>
  );
}

// .srw: etykieta i opis po lewej, kontrolka po prawej
export function Row({
  title,
  description,
  icon,
  warn = false,
  muted = false,
  label,
  children,
}: {
  title: React.ReactNode;
  description?: React.ReactNode;
  icon?: React.ReactNode;
  // Bursztynowy opis (limit wykorzystany)
  warn?: boolean;
  muted?: boolean;
  // Nazwa wiersza jako grupy, gdy ma kilka kontrolek
  label?: string;
  children?: React.ReactNode;
}) {
  return (
    <div role={label ? "group" : undefined} aria-label={label} className={cn("flex min-h-14 items-center gap-4 border-t px-6 py-2", LINIA)}>
      {icon}
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <div className={cn("truncate text-sm leading-5 font-medium", muted && "text-muted-foreground")}>{title}</div>
        {description && <div className={cn("truncate text-[12.5px] leading-[17px] text-muted-foreground", warn && "text-[#b45309]")}>{description}</div>}
      </div>
      {children && <div className="flex flex-none items-center gap-2">{children}</div>}
    </div>
  );
}

// .sp-ic: kwadrat z inicjałami albo ikoną
export function RowIcon({ color = "#3f3f46", background = "#f4f4f5", children }: { color?: string; background?: string; children: React.ReactNode }) {
  return (
    <span
      aria-hidden="true"
      style={{ color, background }}
      className="grid size-8 flex-none place-items-center rounded-[6px] font-mono text-[11px] font-medium tracking-[.02em] [&_svg]:size-4"
    >
      {children}
    </span>
  );
}

// .st-ft: mono po lewej, akcja po prawej
export function Foot({ text, tone, danger = false, children }: { text: React.ReactNode; tone?: "ok" | "bad"; danger?: boolean; children?: React.ReactNode }) {
  return (
    <div className={cn("flex min-h-[52px] items-center justify-between gap-3 rounded-b-[12px] border-t bg-[#fafafa] px-6 py-2", LINIA, danger && "bg-[#fef6f6]")}>
      <span
        role="status"
        className={cn(
          "font-mono text-[11.5px] leading-[15px] tracking-[.05em] text-muted-foreground",
          tone === "ok" && "text-[#2f5239]",
          tone === "bad" && "text-[#b42318]",
        )}
      >
        {text}
      </span>
      {children}
    </div>
  );
}

// Błąd zapisu pod wierszami karty
export function RowError({ children }: { children?: React.ReactNode }) {
  if (!children) return null;
  return (
    <p role="alert" className={cn("m-0 border-t px-6 py-2.5 text-[13px] leading-[18px] text-[#b42318]", LINIA)}>
      {children}
    </p>
  );
}

export function Pill({ tone, dot = false, children }: { tone: "ok" | "warn" | "gray"; dot?: boolean; children: React.ReactNode }) {
  return (
    <span
      className={cn(
        "inline-flex h-6 flex-none items-center gap-1.5 rounded-[6px] px-[9px] text-xs font-medium whitespace-nowrap",
        tone === "ok" ? "bg-[#ecf5ee] text-[#2f5239]" : tone === "warn" ? "bg-[#fdf4d7] text-[#7a5a06]" : "bg-[#f4f4f5] text-[#52525b]",
      )}
    >
      {dot && <i aria-hidden="true" className="size-1.5 rounded-[2px] bg-current" />}
      {children}
    </span>
  );
}

export function Seg<T extends string>({
  label,
  value,
  options,
  mono = false,
  disabled = false,
  onChange,
}: {
  label: string;
  value: T;
  options: readonly { value: T; label: string }[];
  mono?: boolean;
  disabled?: boolean;
  onChange?: (v: T) => void;
}) {
  return (
    <ToggleGroup
      type="single"
      aria-label={label}
      value={value}
      disabled={disabled}
      // Pusta wartość = klik w zaznaczoną; zawsze coś musi być wybrane
      onValueChange={(v) => v && onChange?.(v as T)}
      className="overflow-hidden rounded-[6px] border border-black/10 bg-white shadow-xs"
    >
      {options.map((o) => (
        <ToggleGroupItem
          key={o.value}
          value={o.value}
          className={cn(
            "h-8 border-l border-black/10 px-3 text-sm font-medium text-[#52525b] first:border-l-0 hover:bg-black/[.04] hover:text-[#18181b] focus-visible:ring-inset data-[state=on]:bg-black/[.06] data-[state=on]:text-[#18181b]",
            mono && "font-mono text-[12.5px]",
          )}
        >
          {o.label}
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  );
}

// .stp3
export function Step({
  label,
  value,
  narrow = false,
  decDisabled = false,
  incDisabled = false,
  onDec,
  onInc,
}: {
  label: string;
  value: string;
  narrow?: boolean;
  decDisabled?: boolean;
  incDisabled?: boolean;
  onDec: () => void;
  onInc: () => void;
}) {
  const przycisk =
    "grid h-full w-8 cursor-pointer place-items-center border-0 bg-white p-0 text-[#3f3f46] outline-none hover:bg-black/[.04] focus-visible:shadow-focus-inset disabled:cursor-default disabled:opacity-40 disabled:hover:bg-white";
  return (
    <span role="group" aria-label={label} className="inline-flex h-8 w-fit items-center overflow-hidden rounded-[6px] border border-black/10 bg-white shadow-xs">
      <button type="button" aria-label={`${label}: mniej`} disabled={decDisabled} onClick={onDec} className={przycisk}>
        <Minus aria-hidden="true" className="size-3.5" />
      </button>
      <b
        aria-live="polite"
        className={cn(
          "border-x border-black/10 px-2 text-center font-mono text-[12.5px] leading-[30px] font-medium whitespace-nowrap tabular-nums",
          narrow ? "min-w-[62px]" : "min-w-[104px]",
        )}
      >
        {value}
      </b>
      <button type="button" aria-label={`${label}: więcej`} disabled={incDisabled} onClick={onInc} className={przycisk}>
        <Plus aria-hidden="true" className="size-3.5" />
      </button>
    </span>
  );
}

// .dd: lista rozwijana
export function Pick<T extends string>({
  label,
  value,
  options,
  width = 170,
  mono = false,
  disabled = false,
  className,
  onChange,
}: {
  label: string;
  value: T;
  options: readonly { value: T; label: string; hint?: string }[];
  width?: number | string;
  mono?: boolean;
  disabled?: boolean;
  className?: string;
  onChange?: (v: T) => void;
}) {
  return (
    <Select value={value} disabled={disabled} onValueChange={(v) => onChange?.(v as T)}>
      <SelectPrimitive.Trigger
        aria-label={label}
        style={{ width }}
        className={cn(
          "flex h-8 cursor-pointer items-center justify-between gap-2 rounded-[6px] border border-black/10 bg-white px-2.5 text-[13.5px] text-[#18181b] shadow-xs outline-none focus-visible:shadow-focus disabled:cursor-not-allowed disabled:opacity-50 data-[state=open]:border-[#a1a1aa]",
          mono && "font-mono text-[12.5px] tabular-nums",
          className,
        )}
      >
        <span className="truncate">
          <SelectValue>{options.find((o) => o.value === value)?.label}</SelectValue>
        </span>
        <ChevronsUpDown aria-hidden="true" className="size-3.5 flex-none text-muted-foreground" />
      </SelectPrimitive.Trigger>
      <SelectContent position="popper" align="end" className="max-h-[260px] rounded-[8px] border-black/[.07]">
        {options.map((o) => (
          <SelectItem key={o.value} value={o.value} className={cn("rounded-[6px] text-[13.5px]", mono && "font-mono text-[12.5px] tabular-nums")}>
            <span className="flex flex-col">
              {o.label}
              {o.hint && <span className="font-mono text-[11px] text-muted-foreground">{o.hint}</span>}
            </span>
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

// .swi: kwadratowy przełącznik 36 × 20
export function Toggle({ label, checked, disabled = false, onChange }: { label: string; checked: boolean; disabled?: boolean; onChange: (v: boolean) => void }) {
  return (
    <Switch
      aria-label={label}
      checked={checked}
      disabled={disabled}
      onCheckedChange={onChange}
      className="rounded-[6px] border-2 shadow-none data-[size=default]:h-5 data-[size=default]:w-9 data-[state=checked]:bg-[#3f7350] data-[state=unchecked]:bg-[#d4d4d8] [&>[data-slot=switch-thumb]]:rounded-[4px] [&>[data-slot=switch-thumb]]:shadow-xs [&>[data-slot=switch-thumb]]:data-[state=checked]:translate-x-4"
    />
  );
}

// Godziny „HH:MM” co `step` minut; `extra` to zapisana godzina spoza siatki
export function hourOptions(fromMin: number, toMin: number, step: number, extra?: string) {
  const lista = Array.from({ length: Math.floor((toMin - fromMin) / step) + 1 }, (_, i) => {
    const m = (fromMin + i * step) % 1440;
    return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
  });
  const pelna = extra && !lista.includes(extra) ? [extra, ...lista] : lista;
  return pelna.map((t) => ({ value: t, label: t }));
}
