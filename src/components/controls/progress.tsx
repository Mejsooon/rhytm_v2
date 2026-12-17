import * as React from "react";

import { cn } from "@/lib/utils";

export function Progress({
  value,
  max = 100,
  ariaLabel,
  className,
  color,
}: {
  value: number;
  max?: number;
  ariaLabel: string;
  className?: string;
  color?: string;
}) {
  // max <= 0 gives 0% instead of NaN
  const percent = max > 0 ? Math.min(100, Math.max(0, (value / max) * 100)) : 0;
  return (
    <div
      role="progressbar"
      aria-label={ariaLabel}
      aria-valuenow={value}
      aria-valuemin={0}
      aria-valuemax={max}
      className={cn("h-1.5 overflow-hidden rounded-full bg-muted", className)}
    >
      <div
        className={cn("h-full", !color && "bg-data")}
        style={{ width: `${percent}%`, ...(color && { background: color }) }}
      />
    </div>
  );
}
