"use client";

// The top of a screen: the label ":: 01 · …", a large title and the buttons on the right. Blocks that used to stand in a
// right column open from those buttons (HeadingPanel).
import { createContext, useContext, useLayoutEffect, useRef, useState, type ComponentProps, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import { Popover as PopoverPrimitive } from "radix-ui";

import { Button } from "@/components/ui/button";
import { Popover, PopoverContent } from "@/components/ui/popover";
import type { SourceKey } from "@/features/assistant/sources";
import { cn } from "@/lib/utils";

export const HEADING_BUTTON =
  "h-9 rounded-md border-black/10 bg-white px-4 shadow-xs hover:bg-[#f6f6f6] hover:text-foreground has-[>svg]:px-4";

export function PageHeading({
  icon,
  label,
  title,
  after,
  spaceBelow = false,
  children,
}: {
  // Before the label
  icon?: ReactNode;
  label: ReactNode;
  title: ReactNode;
  // The gray part of the title, such as the time
  after?: ReactNode;
  // Screens that had a gray sentence under the title keep its line empty
  spaceBelow?: boolean;
  // Buttons
  children?: ReactNode;
}) {
  return (
    <div className="flex animate-[rh-rise_.5s_cubic-bezier(.16,1,.3,1)_both] items-end justify-between gap-4">
      <div className="max-w-[70%] flex-none">
        <span className={cn("kk-13", icon && "flex items-center gap-2")}>
          {icon}
          <span>:: {label}</span>
        </span>
        <h1 className={cn("m-0 mt-1.5 wrap-anywhere font-[family-name:var(--font-dm-sans)] text-[44px] leading-[46px] font-medium tracking-[-.04em]", spaceBelow && "mb-[26px]")}>
          {title}
          {after !== undefined && <span className="text-[#8a8a86]"> / {after}</span>}
        </h1>
      </div>
      {children && <div tabIndex={-1} data-heading-buttons="" className="flex min-w-0 flex-wrap items-center justify-end gap-2 outline-none">{children}</div>}
    </div>
  );
}

const PanelClose = createContext(() => {});
// For a menu item inside the block that opens a dialog, like HeadingPanelButton
export const useHeadingPanelClose = () => useContext(PanelClose);

// A button under which a block opens. Without data the button stays in its place but is disabled, and `emptyReason`
// says why on hover.
export function HeadingPanel({
  label,
  count,
  emptyReason,
  title,
  side,
  ask,
  className,
  open,
  onOpenChange,
  children,
}: {
  label: string;
  // A number, or a text such as "3/9"
  count?: number | string;
  emptyReason?: string;
  // The header of the open block: the name in <b>, the rest after "·"
  title: ReactNode;
  side?: ReactNode;
  // For the "Zapytaj" mode, where the block does not open: what is in it, and its module when it is not the one of the
  // screen
  ask?: { detail: string; module?: SourceKey };
  // The width of the block when 380 px is not enough
  className?: string;
  // Only for a block that something else on the screen opens too; then the screen also closes it when it gets empty
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  children: ReactNode;
}) {
  const [ownOpen, setOwnOpen] = useState(false);
  const isOpen = open ?? ownOpen;
  const setIsOpen = onOpenChange ?? setOwnOpen;
  const trigger = useRef<HTMLButtonElement>(null);
  // Its last row went away while it was open: "Cofnij" must not open it again
  if (ownOpen && emptyReason) setOwnOpen(false);
  // A screen left behind stays in <Activity> with its state
  useLayoutEffect(() => () => setOwnOpen(false), []);
  function close() {
    setIsOpen(false);
    trigger.current?.focus();
  }
  return (
    <Popover open={isOpen && !emptyReason} onOpenChange={setIsOpen}>
      <PopoverPrimitive.Trigger asChild>
        <Button
          ref={trigger}
          variant="outline"
          disabled={!!emptyReason}
          title={emptyReason}
          data-ask="section"
          data-ask-label={label}
          data-ask-detail={ask?.detail}
          data-ask-module={ask?.module}
          className={cn(
            HEADING_BUTTON,
            "data-[state=open]:bg-[#f4f4f5] [&>svg]:size-3.5 [&>svg]:text-muted-foreground [&>svg]:transition-transform data-[state=open]:[&>svg]:rotate-180",
            // Pointer events stay on: without them the browser does not show the reason
            "disabled:pointer-events-auto disabled:cursor-not-allowed disabled:border-[#ececef] disabled:bg-[#fafafa] disabled:text-[#8a8a86] disabled:opacity-100 disabled:shadow-none disabled:[&>svg]:text-[#b9b9b4]",
          )}
        >
          <span className="max-w-[260px] truncate">{label}</span>
          {!!count && <span className="kk-12">{count}</span>}
          <ChevronDown aria-hidden="true" />
        </Button>
      </PopoverPrimitive.Trigger>
      <PopoverContent
        align="end"
        sideOffset={8}
        aria-label={label}
        onOpenAutoFocus={(e) => {
          // On the block, not its first row: a tooltip opened by that focus would take the first Escape
          e.preventDefault();
          (e.currentTarget as HTMLElement).focus();
        }}
        onCloseAutoFocus={(e) => {
          // The last row went away: a disabled button takes no focus, so it stays beside it
          if (!trigger.current?.disabled) return;
          e.preventDefault();
          trigger.current.closest<HTMLElement>("[data-heading-buttons]")?.focus();
        }}
        className={cn("max-h-(--radix-popover-content-available-height) w-[380px] overflow-y-auto rounded-[12px] border-black/[.08] p-0 text-sm", className)}
      >
        <div className="flex items-center justify-between gap-3 border-b border-black/[.07] px-5 py-3.5">
          <span className="kk-12">:: {title}</span>
          {side}
        </div>
        <PanelClose value={close}>{children}</PanelClose>
      </PopoverContent>
    </Popover>
  );
}

// A button inside the block that opens a dialog. The block closes first, so focus returns from the dialog to its button.
export function HeadingPanelButton({ onClick, ...props }: ComponentProps<typeof Button>) {
  const close = useContext(PanelClose);
  return (
    <Button
      {...props}
      onClick={(e) => {
        close();
        onClick?.(e);
      }}
    />
  );
}
export const HEADING_PANEL_LINK = "kk-12 flex-none whitespace-nowrap text-[#2f5239] no-underline hover:text-[#2f5239] hover:underline";
