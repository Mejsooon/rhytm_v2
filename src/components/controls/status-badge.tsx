import * as React from "react";

import { cn } from "@/lib/utils";

export type BadgeTone =
  "green" | "orange" | "blue" | "red" | "gray" | "outline" | "dark";

// Tony wg .bdg z coss.css: green → .ok, orange → .warn, blue → .info, red → .bad,
// gray → .sec, outline → .out, dark → domyślny ciemny.
// Northwind: tony kolorowe to statusy i mają kropkę w kolorze tekstu
const KROPKA = "before:content-[''] before:size-1.5 before:flex-none before:rounded-full before:bg-current";
const TONY: Record<BadgeTone, string> = {
  green: `bg-success-soft text-success ${KROPKA}`,
  orange: `bg-warning-soft text-warning-foreground ${KROPKA}`,
  blue: `bg-info-soft text-info-foreground ${KROPKA}`,
  red: `bg-destructive-soft text-destructive-foreground ${KROPKA}`,
  gray: "bg-subtle text-foreground",
  outline: "border-input bg-white text-foreground",
  dark: "bg-primary text-primary-foreground",
};

// Rozmiary: sm 20 px, lg 22 px
const ROZMIARY = {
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
        ROZMIARY[size],
        TONY[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}
