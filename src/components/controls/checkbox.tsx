"use client";

import * as React from "react";
import { CheckIcon } from "lucide-react";

import { cn } from "@/lib/utils";

// The label is a separate element because it can contain links; aria-labelledby gives the box its name.
export function Checkbox({
  checked,
  onChange,
  label,
  ariaLabel,
  disabled = false,
  className,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label?: React.ReactNode;
  ariaLabel?: string;
  disabled?: boolean;
  className?: string;
}) {
  const labelId = React.useId();
  return (
    <div className="inline-flex items-center gap-2.5">
      <button
        type="button"
        role="checkbox"
        aria-checked={checked}
        aria-label={label ? undefined : ariaLabel}
        aria-labelledby={label ? labelId : undefined}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={cn(
          "relative inline-flex size-4 flex-none cursor-pointer items-center justify-center rounded-[4px] border p-0 shadow-xs after:absolute after:-inset-1.5 transition-[box-shadow,background-color] duration-150 outline-none focus-visible:shadow-focus disabled:cursor-not-allowed disabled:opacity-[.64] disabled:shadow-none",
          checked
            ? "border-primary bg-primary text-primary-foreground"
            : "border-[#8a8a86] bg-white text-transparent",
          className,
        )}
      >
        {checked && (
          <CheckIcon aria-hidden="true" strokeWidth={3} className="size-3" />
        )}
      </button>
      {label && (
        <span
          id={labelId}
          className="text-sm text-foreground"
          onClick={(e) => {
            // A click on a link in the label, such as the terms, does not toggle the box
            if ((e.target as HTMLElement).closest("a")) return;
            if (disabled) return;
            onChange(!checked);
          }}
        >
          {label}
        </span>
      )}
    </div>
  );
}
