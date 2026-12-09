"use client";

// Wspólne drobiazgi Sportu: ikona rodzaju, dzień „wt 17.11” i plakietka statusu
import { StatusBadge } from "@/components/controls";
import { cn } from "@/lib/utils";
import type { SportItem } from "./model";
import { sportStatus } from "./sport-table-model";

// Litera i kolory rodzaju (B bieg, S siłownia, I inny sport)
const RODZAJ = {
  run: { litera: "B", klasa: "bg-[#fef6e0] text-[#92400e]" },
  gym: { litera: "S", klasa: "bg-[#f4f4f5] text-[#3f3f46]" },
  other: { litera: "I", klasa: "bg-[#fef3c7] text-[#713f12]" },
} as const;

export function KindIcon({ kind, className }: { kind: SportItem["kind"]; className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={cn("grid size-[22px] flex-none place-items-center rounded-md text-xs font-semibold", RODZAJ[kind].klasa, className)}
    >
      {RODZAJ[kind].litera}
    </span>
  );
}

const DNI = ["nd", "pn", "wt", "śr", "cz", "pt", "sb"];
export const dzienKrotko = (iso: string) => `${DNI[new Date(`${iso}T00:00:00Z`).getUTCDay()]} ${Number(iso.slice(8, 10))}.${iso.slice(5, 7)}`;

// Tony plakietek statusu (Zaplanowany szary, W toku niebieski, Zrobiony zielony, Pominięty czerwony)
export const STATUS_NAZWA = { planned: "Zaplanowany", in_progress: "W toku", done: "Zrobiony", skipped: "Pominięty" } as const;
export const STATUS_TON = { planned: "gray", in_progress: "blue", done: "green", skipped: "red" } as const;

export function StatusPill({ item, today }: { item: SportItem; today: string }) {
  const s = sportStatus(item, today);
  return (
    <StatusBadge tone={STATUS_TON[s]} className={s === "planned" ? "before:content-[''] before:size-1.5 before:flex-none before:rounded-full before:bg-current" : undefined}>
      {STATUS_NAZWA[s]}
    </StatusBadge>
  );
}
