"use client";

import * as React from "react";

import { cn } from "@/lib/utils";

export function Segment<T extends string>({
  value,
  onChange,
  options,
  ariaLabel,
  fill = false,
}: {
  value: T;
  onChange: (v: T) => void;
  options: { value: T; label: string }[];
  ariaLabel: string;
  fill?: boolean;
}) {
  const buttons = React.useRef<(HTMLButtonElement | null)[]>([]);

  // Arrows change the selection and move focus (roving tabindex, as in a radiogroup)
  function onKey(e: React.KeyboardEvent, index: number) {
    let target = index;
    if (e.key === "ArrowRight" || e.key === "ArrowDown") {
      target = (index + 1) % options.length;
    } else if (e.key === "ArrowLeft" || e.key === "ArrowUp") {
      target = (index - 1 + options.length) % options.length;
    } else {
      return;
    }
    e.preventDefault();
    onChange(options[target].value);
    buttons.current[target]?.focus();
  }

  return (
    <div
      role="radiogroup"
      aria-label={ariaLabel}
      className={cn(
        "inline-flex w-max max-w-full flex-wrap items-center gap-0.5 rounded-[9px] bg-subtle p-0.5 text-sm",
        fill && "flex w-full",
      )}
    >
      {options.map((option, i) => {
        const selected = option.value === value;
        return (
          <button
            key={option.value}
            ref={(el) => {
              buttons.current[i] = el;
            }}
            type="button"
            role="radio"
            aria-checked={selected}
            tabIndex={selected ? 0 : -1}
            onClick={() => onChange(option.value)}
            onKeyDown={(e) => onKey(e, i)}
            className={cn(
              "inline-flex h-7 cursor-pointer items-center justify-center rounded-[7px] border-0 px-2.5 font-medium whitespace-nowrap transition-[box-shadow,background-color,color] duration-150 outline-none focus-visible:shadow-focus",
              fill && "flex-1",
              selected
                ? "bg-white text-foreground shadow-[0_1px_2px_rgba(0,0,0,.08),0_0_0_1px_rgba(0,0,0,.06)]"
                : "bg-transparent text-muted-foreground hover:text-foreground",
            )}
          >
            <span>{option.label}</span>
          </button>
        );
      })}
    </div>
  );
}
