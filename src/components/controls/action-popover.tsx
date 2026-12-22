"use client";

import * as React from "react";
import { Popover } from "radix-ui";

import { cn } from "@/lib/utils";

export const MENU_ITEM =
  "flex min-h-8 w-full cursor-pointer items-center gap-2 rounded-sm border-0 bg-transparent px-2 text-left text-sm text-foreground no-underline outline-none hover:bg-accent focus-visible:bg-accent";
export const MENU_ITEM_DANGER =
  "text-destructive-foreground hover:bg-destructive/[.06] focus-visible:bg-destructive/[.06]";
export const MENU_SEPARATOR = "-mx-1 my-1 h-px bg-border";
export const MENU_LABEL =
  "px-2 pt-1.5 pb-1 text-xs font-medium text-muted-foreground";

// `trigger` must be a single element such as <Button>, because Radix takes over its click.
export function ActionPopover({
  trigger,
  open,
  onOpenChange,
  width,
  align = "start",
  alignOffset,
  side = "bottom",
  ariaLabel,
  onCloseAutoFocus,
  onEscapeKeyDown,
  className,
  children,
}: {
  trigger: React.ReactNode;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  width?: number;
  align?: "start" | "end";
  alignOffset?: number;
  side?: "top" | "bottom";
  ariaLabel?: string;
  // preventDefault keeps focus off the trigger, for example when another popover opens right away
  onCloseAutoFocus?: (e: Event) => void;
  // preventDefault keeps the popover open, for example when Esc should only leave an inner panel
  onEscapeKeyDown?: (e: KeyboardEvent) => void;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <Popover.Root open={open} onOpenChange={onOpenChange}>
      <Popover.Trigger asChild>{trigger}</Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          align={align}
          alignOffset={alignOffset}
          side={side}
          aria-label={ariaLabel}
          onCloseAutoFocus={onCloseAutoFocus}
          onEscapeKeyDown={onEscapeKeyDown}
          sideOffset={6}
          avoidCollisions
          collisionPadding={8}
          style={width ? { width } : undefined}
          className={cn(
            "z-[70] rounded-lg border border-border bg-white bg-clip-padding p-2.5 text-sm text-foreground shadow-lg outline-none",
            className,
          )}
        >
          {children}
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
