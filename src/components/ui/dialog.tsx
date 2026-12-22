"use client";

import * as React from "react";
import { XIcon } from "lucide-react";
import { Dialog as DialogPrimitive } from "radix-ui";

import { useReturnFocus } from "@/components/use-return-focus";
import { cn } from "@/lib/utils";
import { Button } from "@/components/controls/button";

function Dialog(props: React.ComponentProps<typeof DialogPrimitive.Root>) {
  return <DialogPrimitive.Root data-slot="dialog" {...props} />;
}

const DialogTrigger = DialogPrimitive.Trigger;

function DialogPortal(
  props: React.ComponentProps<typeof DialogPrimitive.Portal>,
) {
  return <DialogPrimitive.Portal data-slot="dialog-portal" {...props} />;
}

function DialogOverlay({
  className,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Overlay>) {
  return (
    <DialogPrimitive.Overlay
      data-slot="dialog-overlay"
      className={cn("fixed inset-0 z-50 bg-black/[.32] backdrop-blur-[4px]", className)}
      {...props}
    />
  );
}

// Shared with the search panel, which has a content element of its own
export const DIALOG_ENTER =
  "animate-in fade-in-0 zoom-in-[.98] slide-in-from-top-1.5 duration-[280ms] ease-[cubic-bezier(.16,1,.3,1)]";
const EXIT = "data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=closed]:duration-150";

function DialogContent({
  className,
  children,
  showCloseButton = true,
  animateExit = false,
  onInteractOutside,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Content> & {
  showCloseButton?: boolean;
  // Not for a dialog that opens another one: useReturnFocus takes a dialog still fading out for an open one
  animateExit?: boolean;
}) {
  const returnFocus = useReturnFocus();
  return (
    <DialogPortal>
      <DialogOverlay className={cn(animateExit && cn("animate-in fade-in-0 duration-200", EXIT))} />
      <DialogPrimitive.Content
        data-slot="dialog-content"
        className={cn(
          "fixed top-1/2 left-1/2 z-50 grid w-full max-w-[calc(100%-2rem)] -translate-x-1/2 -translate-y-1/2 gap-4 rounded-[14px] border border-border bg-background bg-clip-padding p-6 shadow-pop sm:max-w-lg",
          DIALOG_ENTER,
          animateExit && cn(EXIT, "data-[state=closed]:zoom-out-[.98] data-[state=closed]:slide-out-to-top-1.5"),
          className,
        )}
        onInteractOutside={(e) => {
          // A click on a toast ("Cofnij") must not close a dialog with typed data
          if ((e.target as Element | null)?.closest("[data-sonner-toaster]")) e.preventDefault();
          onInteractOutside?.(e);
        }}
        {...returnFocus}
        {...props}
      >
        {children}
        {showCloseButton && (
          <DialogPrimitive.Close data-slot="dialog-close" asChild>
            <Button
              variant="ghost"
              size="sm"
              icon
              className="absolute top-4 right-4"
            >
              <XIcon aria-hidden="true" className="size-4" />
              <span className="sr-only">Zamknij</span>
            </Button>
          </DialogPrimitive.Close>
        )}
      </DialogPrimitive.Content>
    </DialogPortal>
  );
}

function DialogTitle({
  className,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Title>) {
  return (
    <DialogPrimitive.Title
      data-slot="dialog-title"
      className={cn("text-lg leading-[1.3] font-semibold", className)}
      {...props}
    />
  );
}

export { Dialog, DialogContent, DialogTitle, DialogTrigger };
