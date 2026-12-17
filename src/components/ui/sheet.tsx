"use client";

// rhytm: the shadcn sheet, right side only; overlay, × and toast clicks as in dialog.tsx.
import * as React from "react";
import { XIcon } from "lucide-react";
import { Dialog as SheetPrimitive } from "radix-ui";

import { cn } from "@/lib/utils";
import { Button } from "@/components/controls/button";

function Sheet(props: React.ComponentProps<typeof SheetPrimitive.Root>) {
  return <SheetPrimitive.Root data-slot="sheet" {...props} />;
}

function SheetContent({
  className,
  children,
  onInteractOutside,
  ...props
}: React.ComponentProps<typeof SheetPrimitive.Content>) {
  return (
    <SheetPrimitive.Portal>
      <SheetPrimitive.Overlay data-slot="sheet-overlay" className="fixed inset-0 z-50 bg-black/[.32] backdrop-blur-[4px]" />
      <SheetPrimitive.Content
        data-slot="sheet-content"
        className={cn(
          "fixed inset-y-0 right-0 z-50 flex w-[460px] max-w-full animate-in flex-col border-l border-border bg-background shadow-[-20px_0_50px_rgba(16,24,40,.12)] duration-300 ease-[cubic-bezier(.16,1,.3,1)] outline-none fade-in-0 slide-in-from-right-10",
          className,
        )}
        onInteractOutside={(e) => {
          // A click on a toast ("Cofnij") must not close the panel
          if ((e.target as Element | null)?.closest("[data-sonner-toaster]")) e.preventDefault();
          onInteractOutside?.(e);
        }}
        {...props}
      >
        {children}
        <SheetPrimitive.Close data-slot="sheet-close" asChild>
          <Button variant="ghost" size="sm" icon className="absolute top-2.5 right-2.5">
            <XIcon aria-hidden="true" className="size-4" />
            <span className="sr-only">Zamknij</span>
          </Button>
        </SheetPrimitive.Close>
      </SheetPrimitive.Content>
    </SheetPrimitive.Portal>
  );
}

function SheetTitle({ className, ...props }: React.ComponentProps<typeof SheetPrimitive.Title>) {
  return <SheetPrimitive.Title data-slot="sheet-title" className={cn("text-lg leading-6 font-medium", className)} {...props} />;
}

function SheetDescription({ className, ...props }: React.ComponentProps<typeof SheetPrimitive.Description>) {
  return <SheetPrimitive.Description data-slot="sheet-description" className={cn("text-[13px] leading-[18px] text-[#52525b]", className)} {...props} />;
}

export { Sheet, SheetContent, SheetDescription, SheetTitle };
