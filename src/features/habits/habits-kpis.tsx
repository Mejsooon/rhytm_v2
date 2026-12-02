// Kafelki podsumowania ekranu Nawyki i sen (NWHabits, `nw-kpis`): Dziś, seria, tydzień/miesiąc, sen
import { cn } from "@/lib/utils";
import type { HabitsKpi } from "./model";

const PILL: Record<HabitsKpi["tone"], string> = {
  up: "bg-[#e3ede5] text-brand-foreground",
  dn: "bg-warning-soft text-warning-foreground",
  eq: "bg-subtle text-[#52525b]",
};

export function HabitsKpis({ items }: { items: HabitsKpi[] }) {
  return (
    <section
      aria-label="Podsumowanie"
      className="grid grid-cols-4 rounded-lg border border-border bg-white max-[1100px]:grid-cols-2"
    >
      {items.map((k) => (
        <div
          key={k.label}
          data-testid="kafelek"
          className="flex min-w-0 flex-col gap-1.5 px-5 py-4 [&+&]:border-l [&+&]:border-black/[.07]"
        >
          <span className="text-[13px] text-muted-foreground">{k.label}</span>
          <span className="flex flex-wrap items-center gap-2">
            <b className="text-2xl leading-[30px] font-semibold tracking-[-0.02em] tabular-nums">{k.value}</b>
            {k.unit && <small className="text-sm text-muted-foreground">{k.unit}</small>}
            <span
              className={cn(
                "inline-flex h-5 items-center rounded-md px-1.5 text-xs font-medium whitespace-nowrap tabular-nums",
                PILL[k.tone],
              )}
            >
              {k.delta}
            </span>
          </span>
        </div>
      ))}
    </section>
  );
}
