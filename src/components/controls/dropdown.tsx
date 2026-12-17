"use client";

import * as React from "react";
import { Popover } from "radix-ui";
import { ChevronDownIcon, ChevronsUpDownIcon } from "lucide-react";

import { cn } from "@/lib/utils";
import { FIELD } from "./field";
import { StatusBadge, type BadgeTone } from "./status-badge";

export type DropdownOption<T extends string> = {
  value: T;
  label: string;
  hint?: string;
  badge?: { label: string; tone: BadgeTone };
  node?: React.ReactNode;
};

// The list is in a portal, so overflow: hidden of a parent does not clip it.
export function Dropdown<T extends string>({
  value,
  onChange,
  options,
  placeholder = "Wybierz…",
  ariaLabel,
  width,
  compact = false,
  variant = "menu",
  disabled = false,
}: {
  value: T | null;
  onChange: (v: T) => void;
  options: DropdownOption<T>[];
  placeholder?: string;
  ariaLabel: string;
  width?: number;
  compact?: boolean;
  variant?: "menu" | "select";
  disabled?: boolean;
}) {
  const [open, setOpen] = React.useState(false);
  const [active, setActive] = React.useState(0);
  const list = React.useRef<HTMLDivElement>(null);
  const baseId = React.useId();

  const selected = options.find((o) => o.value === value) ?? null;

  function changeOpen(next: boolean) {
    if (next) {
      setActive(
        Math.max(
          0,
          options.findIndex((o) => o.value === value),
        ),
      );
    }
    setOpen(next);
  }

  function choose(index: number) {
    onChange(options[index].value);
    setOpen(false);
  }

  function onKey(e: React.KeyboardEvent) {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActive((i) => Math.min(options.length - 1, i + 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((i) => Math.max(0, i - 1));
    } else if (e.key === "Home") {
      e.preventDefault();
      setActive(0);
    } else if (e.key === "End") {
      e.preventDefault();
      setActive(options.length - 1);
    } else if (e.key === "Enter") {
      e.preventDefault();
      choose(active);
    }
  }

  return (
    <Popover.Root open={open} onOpenChange={changeOpen}>
      <Popover.Trigger asChild>
        <button
          type="button"
          aria-label={ariaLabel}
          aria-haspopup="listbox"
          disabled={disabled}
          style={width && !compact ? { width } : undefined}
          className={cn(
            FIELD,
            "flex cursor-pointer items-center justify-between gap-2 text-left aria-expanded:border-ring aria-expanded:shadow-halo",
            compact && "inline-flex h-7 w-auto justify-start gap-1.5 px-2 text-xs whitespace-nowrap",
          )}
        >
          {selected ? (
            selected.node ? (
              selected.node
            ) : selected.badge ? (
              <StatusBadge tone={selected.badge.tone}>
                {selected.badge.label}
              </StatusBadge>
            ) : (
              <span>
                {selected.label}
                {variant === "select" && selected.hint && (
                  <>
                    {" "}
                    <span className="text-xs tabular-nums text-muted-foreground">
                      {selected.hint}
                    </span>
                  </>
                )}
              </span>
            )
          ) : (
            <span className="text-faint-foreground">{placeholder}</span>
          )}
          {variant === "select" ? (
            <ChevronsUpDownIcon
              aria-hidden="true"
              className="size-4 flex-none text-muted-foreground"
            />
          ) : (
            <ChevronDownIcon
              aria-hidden="true"
              className="size-3 flex-none text-muted-foreground"
            />
          )}
        </button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          align="start"
          sideOffset={6}
          avoidCollisions
          collisionPadding={8}
          // Focus goes to the list so that arrows and Enter work right away
          onOpenAutoFocus={(e) => {
            e.preventDefault();
            list.current?.focus();
          }}
          style={{ width: width ?? "var(--radix-popover-trigger-width)" }}
          className="z-[70] rounded-lg border border-border bg-white bg-clip-padding p-1 shadow-lg outline-none"
        >
          <div
            ref={list}
            role="listbox"
            aria-label={ariaLabel}
            tabIndex={-1}
            aria-activedescendant={`${baseId}-${active}`}
            onKeyDown={onKey}
            className="flex flex-col gap-px outline-none"
          >
            {options.map((option, i) => {
              const isSelected = option.value === value;
              return (
                <div
                  key={option.value}
                  id={`${baseId}-${i}`}
                  role="option"
                  aria-selected={isSelected}
                  onClick={() => choose(i)}
                  onMouseMove={() => setActive(i)}
                  className={cn(
                    "flex min-h-8 w-full cursor-pointer items-center justify-between gap-2 rounded-sm px-2 text-left text-sm font-normal text-foreground",
                    i === active && "bg-accent",
                    isSelected && "font-medium",
                  )}
                >
                  {option.node ? (
                    option.node
                  ) : option.badge ? (
                    <StatusBadge tone={option.badge.tone}>
                      {option.badge.label}
                    </StatusBadge>
                  ) : (
                    <span>{option.label}</span>
                  )}
                  <span className="flex items-center gap-2">
                    {option.hint && (
                      <span
                        className={cn(
                          "text-xs font-normal text-muted-foreground",
                          variant === "select" ? "tabular-nums" : "font-mono",
                        )}
                      >
                        {option.hint}
                      </span>
                    )}
                    {isSelected && (
                      <span aria-hidden="true" className="text-success">
                        ✓
                      </span>
                    )}
                  </span>
                </div>
              );
            })}
          </div>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
