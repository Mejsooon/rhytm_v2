import { cn } from "@/lib/utils";
import { HABIT_ICONS } from "./icons";
import type { HabitColorKey, HabitIconKey } from "./model";

export { HABIT_ICONS };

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
  const swatch = HABIT_PALETTE.find((c) => c.key === color);
  const side = { xs: 12, sm: 15, lg: 22 }[size];
  return (
    <span
      aria-hidden="true"
      className={cn(
        "grid flex-none place-items-center transition-colors duration-200",
        { xs: "size-[22px] rounded-[4px]", sm: "size-7 rounded-[6px]", lg: "size-[52px] rounded-[14px]" }[size],
      )}
      style={{ background: swatch?.bg, color: swatch?.fg }}
    >
      <svg
        width={side}
        height={side}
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
