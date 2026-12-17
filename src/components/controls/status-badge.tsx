import * as React from "react";

import { cn } from "@/lib/utils";

export type BadgeTone =
  "green" | "orange" | "blue" | "red" | "gray" | "outline" | "dark";

const DOT = "before:content-[''] before:size-1.5 before:flex-none before:rounded-full before:bg-current";
const TONES: Record<BadgeTone, string> = {
  green: `bg-success-soft text-success ${DOT}`,
  orange: `bg-warning-soft text-warning-foreground ${DOT}`,
  blue: `bg-info-soft text-info-foreground ${DOT}`,
  red: `bg-destructive-soft text-destructive-foreground ${DOT}`,
  gray: "bg-subtle text-foreground",
  outline: "border-input bg-white text-foreground",
  dark: "bg-primary text-primary-foreground",
};

const SIZES = {
  sm: "h-5 px-[7px] text-xs",
  lg: "h-[22px] px-[7px] text-[13px]",
};

export function StatusBadge({
  tone,
  size = "sm",
  children,
  className,
}: {
  tone: BadgeTone;
  size?: "sm" | "lg";
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex min-w-[18px] items-center justify-center gap-[5px] rounded-sm border border-transparent leading-none font-medium whitespace-nowrap",
        SIZES[size],
        TONES[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}
