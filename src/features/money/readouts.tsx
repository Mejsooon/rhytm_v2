"use client";

import type { CSSProperties } from "react";
import Link from "next/link";

import { TooltipProvider } from "@/components/ui/tooltip";
import { ReadoutCard, type ReadoutCardItem } from "@/features/habits/habits-readouts";
import { SEG } from "@/features/sport/sport-filters";
import { cn } from "@/lib/utils";

// fitUnits: "/ 100 000" next to the number also takes up width (trip budget)
export function MoneyReadouts({ items, label, fitUnits = false }: { items: ReadoutCardItem[]; label: string; fitUnits?: boolean }) {
  // Characters of the longest amount (the change badge takes as much as two): together with the card's width they set
  // the size of all numbers
  const chars = Math.max(1, ...items.filter((r) => !r.isName && /^[−\d]/.test(r.v)).map((r) => r.v.length + (r.tri ? 2 : 0)));
  const withUnit = fitUnits ? items.filter((r) => r.u.startsWith("/")).map((r) => `calc((100cqi - ${r.u.length * 7.2 + 6}px)/${r.v.length * 0.57})`) : [];
  return (
    <TooltipProvider>
      <section
        aria-label={label}
        style={{ "--chars": chars, "--max-size": `min(${["30px", ...withUnit].join(",")})` } as CSSProperties}
        // At most 30 px and only so much that "12 345,67 zł" fits the card: a character is 0.57 em, the currency 20 px.
        // From 1400 px the label is not shortened.
        className="grid grid-cols-6 rounded-[12px] border border-black/[.07] bg-white shadow-xs max-[1280px]:grid-cols-3 [&_[data-slot=progress-indicator]]:rounded-full *:[container-type:inline-size] [&_b]:text-[length:min(var(--max-size),calc((100cqi-20px)/(var(--chars)*.57)))] min-[1400px]:[&_.kk]:overflow-visible"
      >
        {/* Key by position, not name: the number should also roll when the month changes */}
        {items.map((r, i) => (
          <ReadoutCard key={i} r={r} last={i === items.length - 1} />
        ))}
      </section>
    </TooltipProvider>
  );
}

const VIEWS = [
  ["month", "Miesiąc", "/pieniadze"],
  ["subscriptions", "Subskrypcje", "/pieniadze/subskrypcje"],
] as const;

export function ViewSwitch({ active }: { active: "month" | "subscriptions" }) {
  return <ModuleSwitch label="Widok modułu Pieniądze" items={VIEWS} active={active} className="[&>a]:h-[34px]" />;
}

export function ModuleSwitch({
  label,
  items,
  active,
  className,
}: {
  label: string;
  items: readonly (readonly [key: string, name: string, href: string])[];
  active: string;
  className?: string;
}) {
  return (
    <nav aria-label={label} className={cn(SEG, "inline-flex", className)}>
      {items.map(([k, name, href]) => (
        <Link
          key={k}
          href={href}
          aria-current={k === active ? "page" : undefined}
          className={cn(
            "inline-flex h-8 items-center border-l border-black/10 px-3.5 text-sm font-medium whitespace-nowrap text-[#52525b] no-underline outline-none first:border-l-0 hover:bg-black/[.04] hover:text-[#18181b] focus-visible:shadow-focus-inset",
            k === active && "bg-black/[.06] text-[#18181b]",
          )}
        >
          {name}
        </Link>
      ))}
    </nav>
  );
}
