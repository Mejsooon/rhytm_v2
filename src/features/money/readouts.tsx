"use client";

// Wspólne dla obu ekranów Pieniędzy (CMMoney, CMMoneySubs): odczyt sześciu liczb z dymkami i przełącznik widoków.
import type { CSSProperties } from "react";
import Link from "next/link";

import { TooltipProvider } from "@/components/ui/tooltip";
import { ReadoutCard, type ReadoutCardItem } from "@/features/habits/habits-readouts";
import { SEG } from "@/features/sport/sport-filters";
import { cn } from "@/lib/utils";

// fitUnits: na szerokość liczby wpływa też „/ 100 000” obok niej (budżet wyjazdu)
export function MoneyReadouts({ items, label, fitUnits = false }: { items: ReadoutCardItem[]; label: string; fitUnits?: boolean }) {
  // Znaki najdłuższej kwoty (znaczek zmiany zajmuje tyle co dwa): od nich i od szerokości karty zależy wielkość wszystkich liczb
  const znaki = Math.max(1, ...items.filter((r) => !r.nazwa && /^[−\d]/.test(r.v)).map((r) => r.v.length + (r.tri ? 2 : 0)));
  const zJednostka = fitUnits ? items.filter((r) => r.u.startsWith("/")).map((r) => `calc((100cqi - ${r.u.length * 7.2 + 6}px)/${r.v.length * 0.57})`) : [];
  return (
    <TooltipProvider>
      <section
        aria-label={label}
        style={{ "--znaki": znaki, "--maks": `min(${["30px", ...zJednostka].join(",")})` } as CSSProperties}
        // Najwyżej 30 px i tyle, żeby „12 345,67 zł” zmieściło się w karcie: znak ma 0,57 em, waluta 20 px. Od 1400 px etykieta bez skracania.
        className="grid grid-cols-6 rounded-[12px] border border-black/[.07] bg-white shadow-xs max-[1280px]:grid-cols-3 [&_[data-slot=progress-indicator]]:rounded-full *:[container-type:inline-size] [&_b]:text-[length:min(var(--maks),calc((100cqi-20px)/(var(--znaki)*.57)))] min-[1400px]:[&_.kk]:overflow-visible"
      >
        {/* Klucz z miejsca, nie z nazwy: liczba przesuwa się też przy zmianie miesiąca */}
        {items.map((r, i) => (
          <ReadoutCard key={i} r={r} last={i === items.length - 1} />
        ))}
      </section>
    </TooltipProvider>
  );
}

const WIDOKI = [
  ["miesiac", "Miesiąc", "/pieniadze"],
  ["subskrypcje", "Subskrypcje", "/pieniadze/subskrypcje"],
] as const;

export function ViewSwitch({ active }: { active: "miesiac" | "subskrypcje" }) {
  return <ModuleSwitch label="Widok modułu Pieniądze" items={WIDOKI} active={active} />;
}

// Przełącznik widoków modułu (Pieniądze, Nauka): linki w wyglądzie ToggleGroup
export function ModuleSwitch({ label, items, active }: { label: string; items: readonly (readonly [klucz: string, nazwa: string, href: string])[]; active: string }) {
  return (
    <nav aria-label={label} className={cn(SEG, "inline-flex")}>
      {items.map(([k, nazwa, href]) => (
        <Link
          key={k}
          href={href}
          aria-current={k === active ? "page" : undefined}
          className={cn(
            "inline-flex h-8 items-center border-l border-black/10 px-3.5 text-sm font-medium whitespace-nowrap text-[#52525b] no-underline outline-none first:border-l-0 hover:bg-black/[.04] hover:text-[#18181b] focus-visible:shadow-focus-inset",
            k === active && "bg-black/[.06] text-[#18181b]",
          )}
        >
          {nazwa}
        </Link>
      ))}
    </nav>
  );
}
