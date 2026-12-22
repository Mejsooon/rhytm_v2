"use client";

import * as React from "react";
import { XIcon } from "lucide-react";
import { Dialog } from "radix-ui";

import { useReturnFocus } from "@/components/use-return-focus";
import { cn } from "@/lib/utils";
import { Button } from "./button";

// phoneHeader="actions" (row sheet): "Anuluj" and the main button in the header come from the phone version and are
// `hidden`. Still to decide whether the row sheet gets a visible "Zapisz".
type HeaderActions =
  | { phoneHeader?: "close"; phoneCancel?: undefined; phoneSubmit?: undefined }
  | {
      phoneHeader: "actions";
      phoneCancel: { label: string; onClick: () => void; disabled?: boolean };
      phoneSubmit: React.ReactNode;
    };
export function FormDialog({
  open,
  onOpenChange,
  title,
  description,
  wide = false,
  children,
  footer,
  headerAction,
  phoneHeader = "close",
  phoneCancel,
  phoneSubmit,
  titleClassName,
  descriptionClassName,
  footerClassName,
  contentClassName,
}: HeaderActions & {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  wide?: boolean;
  children: React.ReactNode;
  footer?: React.ReactNode;
  headerAction?: React.ReactNode;
  titleClassName?: string;
  descriptionClassName?: string;
  footerClassName?: string;
  contentClassName?: string;
}) {
  const actions = phoneHeader === "actions";
  const returnFocus = useReturnFocus();
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/[.32] backdrop-blur-[4px]" />
        <Dialog.Content
          {...returnFocus}
          onOpenAutoFocus={(e) => {
            returnFocus.onOpenAutoFocus(e);
            // × stands before the form, so without this it would get the focus
            const field = (e.currentTarget as HTMLElement).querySelector<HTMLElement>("input:not([type=file]), textarea");
            if (!field) return;
            e.preventDefault();
            field.focus();
          }}
          {...(description ? {} : { "aria-describedby": undefined })}
          className={cn(`fixed z-50 flex flex-col bg-white text-sm text-foreground outline-none top-1/2 left-1/2 max-h-[calc(100%-64px)] ${wide ? "w-[min(560px,calc(100%-32px))]" : "w-[min(460px,calc(100%-32px))]"} -translate-x-1/2 -translate-y-1/2 rounded-[14px] bg-clip-padding border border-border shadow-pop`, contentClassName)}
        >
          <div className="flex flex-none items-start justify-between gap-3 px-6 pt-6 pb-4">
            {actions && phoneCancel && (
              <Button
                type="button"
                variant="ghost"
                onClick={phoneCancel.onClick}
                disabled={phoneCancel.disabled}
                className="hidden"
              >
                {phoneCancel.label}
              </Button>
            )}
            <div>
              <Dialog.Title
                className={cn(
                  "m-0 text-lg leading-[1.3] font-semibold",
                  titleClassName,
                )}
              >
                {title}
              </Dialog.Title>
              {description && (
                <Dialog.Description
                  className={cn(
                    "m-0 mt-1 text-sm text-muted-foreground",
                    descriptionClassName,
                  )}
                >
                  {description}
                </Dialog.Description>
              )}
            </div>
            <Dialog.Close asChild>
              <Button variant="ghost" size="sm" icon aria-label="Zamknij">
                <XIcon aria-hidden="true" className="size-4" />
              </Button>
            </Dialog.Close>
            {headerAction && <div className="flex-none">{headerAction}</div>}
            {actions && phoneSubmit && <div className="hidden">{phoneSubmit}</div>}
          </div>
          <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-6 pb-5">
            {children}
          </div>
          {footer && (
            <div
              className={cn(
                "flex flex-none flex-wrap items-center justify-end gap-2 border-t border-border bg-panel px-6 py-4 rounded-b-[13px]",
                footerClassName,
              )}
            >
              {footer}
            </div>
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
