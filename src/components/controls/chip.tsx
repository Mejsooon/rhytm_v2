import * as React from "react";

import { cn } from "@/lib/utils";

export function Chip({
  selected = false,
  variant = "outline",
  dashed = false,
  dotColor,
  onClick,
  disabled = false,
  ariaLabel,
  className,
  style,
  children,
}: {
  selected?: boolean;
  variant?: "outline" | "solid";
  dashed?: boolean;
  dotColor?: string;
  onClick?: () => void;
  disabled?: boolean;
  // Accessible name when the chip shows an abbreviation
  ariaLabel?: string;
  className?: string;
  style?: React.CSSProperties;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      aria-label={ariaLabel}
      disabled={disabled}
      onClick={onClick}
      style={style}
      className={cn(
        // enabled:hover only, so a disabled chip does not flash
        "relative inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-[8px] border bg-white px-[9px] text-sm font-medium whitespace-nowrap text-foreground shadow-xs transition-[box-shadow,background-color] duration-150 outline-none focus-visible:shadow-focus disabled:cursor-not-allowed disabled:opacity-[.64]",
        !selected && "enabled:hover:bg-panel",
        dashed
          ? "border-dashed border-input text-muted-foreground shadow-none"
          : "border-input",
        selected &&
          variant === "outline" &&
          "border-brand-border bg-brand-soft text-brand-foreground shadow-none enabled:hover:bg-brand-soft",
        selected &&
          variant === "solid" &&
          "border-primary bg-primary text-primary-foreground shadow-none enabled:hover:bg-primary-hover",
        className,
      )}
    >
      {dotColor && (
        <span
          aria-hidden="true"
          className="size-2 rounded-full"
          style={{ background: dotColor }}
        />
      )}
      {children}
    </button>
  );
}
