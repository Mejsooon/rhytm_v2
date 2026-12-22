"use client";

import Link from "next/link";

import { SEG } from "@/features/sport/sport-filters";
import { cn } from "@/lib/utils";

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
