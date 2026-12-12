// Ikony i kolory nawyków z makiety CMHabits (ICON, ICL, HC, COLS) oraz kafelek ikony (.ico w tabeli, .hpv w oknie,
// .sx-hi w szczegółach).
import { cn } from "@/lib/utils";
import type { HabitColorKey, HabitIconKey } from "./model";

export const HABIT_ICONS: { key: HabitIconKey; label: string; d: string }[] = [
  { key: "act", label: "Ruch", d: "M22 12h-4l-3 9L9 3l-3 9H2" },
  { key: "water", label: "Woda", d: "M12 3s6 6.5 6 11a6 6 0 0 1-12 0c0-4.5 6-11 6-11z" },
  { key: "book", label: "Książka", d: "M4 19.5A2.5 2.5 0 0 1 6.5 17H20V3H6.5A2.5 2.5 0 0 0 4 5.5zM4 19.5A2.5 2.5 0 0 0 6.5 22H20v-5" },
  { key: "pill", label: "Tabletka", d: "M10.5 20.5 3.5 13.5a5 5 0 0 1 7-7l7 7a5 5 0 0 1-7 7zM8.5 8.5l7 7" },
  { key: "phone", label: "Telefon", d: "M8 3h8a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H8a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1zM3 3l18 18" },
  { key: "cookie", label: "Słodycze", d: "M12 2a10 10 0 1 0 10 10 4 4 0 0 1-5-5 4 4 0 0 1-5-5zM8.5 8.5h.01M16 15.5h.01M12 12h.01M11 17h.01" },
  { key: "moon", label: "Księżyc", d: "M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z" },
  { key: "leaf", label: "Liść", d: "M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.48 19 2c1 2 2 4.18 2 8 0 5.5-4.78 10-10 10ZM2 21c0-3 1.85-5.36 5.08-6" },
  { key: "pen", label: "Pióro", d: "M12 20h9M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z" },
  { key: "sun", label: "Słońce", d: "M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" },
];

export const HABIT_PALETTE: {
  key: HabitColorKey;
  label: string;
  bg: string;
  fg: string;
  dot: string;
}[] = [
  { key: "szalwia", label: "Szałwia", bg: "#ecf5ee", fg: "#2f5239", dot: "#6b9a78" },
  { key: "oliwka", label: "Oliwka", bg: "#f7fee7", fg: "#3f6212", dot: "#8aa05a" },
  { key: "piasek", label: "Piasek", bg: "#f5f5f4", fg: "#57534e", dot: "#a8a29e" },
  { key: "grafit", label: "Grafit", bg: "#f4f4f5", fg: "#3f3f46", dot: "#71717a" },
  { key: "lupek", label: "Łupek", bg: "#eef2fd", fg: "#1d3b8f", dot: "#7b93d6" },
];

export function HabitIcon({
  icon,
  color,
  size = "sm",
}: {
  icon: HabitIconKey;
  color: HabitColorKey;
  size?: "xs" | "sm" | "lg";
}) {
  const kolor = HABIT_PALETTE.find((k) => k.key === color);
  const bok = { xs: 12, sm: 15, lg: 22 }[size];
  return (
    <span
      aria-hidden="true"
      className={cn(
        "grid flex-none place-items-center transition-colors duration-200",
        { xs: "size-[22px] rounded-[4px]", sm: "size-7 rounded-[6px]", lg: "size-[52px] rounded-[14px]" }[size],
      )}
      style={{ background: kolor?.bg, color: kolor?.fg }}
    >
      <svg
        width={bok}
        height={bok}
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={size === "xs" ? 2.5 : 2}
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d={HABIT_ICONS.find((i) => i.key === icon)?.d} />
      </svg>
    </span>
  );
}
