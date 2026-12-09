// Ikona sportu z makiety CMSport (.ico / .swk-ti): kafelek w kolorze sportu z ikoną biegu, hantli albo globu.
// Kolory jak w makiecie (SC): bieg pomarańczowy, siłownia zielona, inny sport — własny kolor rodzaju.
import type { CSSProperties } from "react";

import { cn } from "@/lib/utils";
import type { SportItem } from "./model";

export const SCIEZKA = {
  run: "M17 4a2 2 0 1 1-4 0 2 2 0 0 1 4 0M13 8l-1.5 5M11.5 13 8 16H5M11.5 13l3 3-.5 5M13 8l3 2 3-1M13 8l-3 1-2 2",
  gym: "M17.596 12.768a2 2 0 1 0 2.829-2.829l-1.768-1.767a2 2 0 0 0 2.828-2.829l-2.828-2.828a2 2 0 0 0-2.829 2.828l-1.767-1.768a2 2 0 1 0-2.829 2.829zM2.5 21.5l1.4-1.4M20.1 3.9l1.4-1.4M5.343 21.485a2 2 0 1 0 2.829-2.828l1.767 1.768a2 2 0 1 0 2.829-2.829l-6.364-6.364a2 2 0 1 0-2.829 2.829l1.768 1.767a2 2 0 0 0-2.828 2.829zM9.6 14.4l4.8-4.8",
  other: "M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zM2 12h20M12 2a15 15 0 0 1 0 20M12 2a15 15 0 0 0 0 20",
} as const;

// Kolor sportu: c (kropki, obwódki), bg i ink (kafelek ikony)
export function sportColor(kind: SportItem["kind"], color?: string): { c: string; bg: string; ink: string } {
  if (kind === "run") return { c: "#c2410c", bg: "#fff1e8", ink: "#9a3412" };
  if (kind === "gym") return { c: "#3f7350", bg: "#ecf5ee", ink: "#2f5239" };
  const c = color ?? "#475569";
  return { c, bg: `color-mix(in srgb, ${c} 10%, white)`, ink: c };
}

export function SportIcon({
  kind,
  color,
  size = 15,
  planned = false,
  className,
}: {
  kind: SportItem["kind"];
  color?: string;
  size?: number;
  // Plan: puste białe tło z obwódką w kolorze sportu (.ha-t.plan .swk-ti)
  planned?: boolean;
  className?: string;
}) {
  const k = sportColor(kind, color);
  const styl: CSSProperties = planned
    ? { background: "#fff", color: k.ink, boxShadow: `inset 0 0 0 1px ${k.c}` }
    : { background: k.bg, color: k.ink };
  return (
    <span aria-hidden="true" className={cn("grid size-[30px] flex-none place-items-center rounded-[8px]", className)} style={styl}>
      {/* Klasa text-current i styl rozmiaru: pozycje DropdownMenu nadpisują kolor i rozmiar ikon bez nich */}
      <svg width={size} height={size} className="text-current" style={{ width: size, height: size }} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
        <path d={SCIEZKA[kind]} />
      </svg>
    </span>
  );
}
