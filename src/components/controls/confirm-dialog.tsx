"use client";

import * as React from "react";
import { Trash2Icon } from "lucide-react";
import { Dialog } from "radix-ui";

import { useReturnFocus } from "@/components/use-return-focus";
import { cn } from "@/lib/utils";
import { Button } from "./button";

// Not used for the scope dialog (scope-dialog.tsx) and the vault reset (vault-reset-dialog.tsx), which have their own
// layout. Esc and a click outside do nothing while `pending`.
export function ConfirmDialog({
  open,
  onOpenChange,
  title,
  description,
  children,
  error,
  confirmLabel,
  onConfirm,
  pending = false,
  cancelLabel = "Anuluj",
  destructive = true,
  extra,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: React.ReactNode;
  children?: React.ReactNode;
  error?: string;
  confirmLabel: string;
  onConfirm: () => void | Promise<void>;
  pending?: boolean;
  cancelLabel?: string;
  destructive?: boolean;
  extra?: { label: string; onClick: () => void | Promise<void> };
}) {
  const returnFocus = useReturnFocus();
  return (
    <Dialog.Root
      open={open}
      onOpenChange={(open) => !pending && onOpenChange(open)}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/[.32] backdrop-blur-[4px]" />
        <Dialog.Content
          role="alertdialog"
          {...returnFocus}
          {...(description ? {} : { "aria-describedby": undefined })}
          className="fixed z-50 flex flex-col bg-white bg-clip-padding text-sm text-foreground outline-none top-1/2 left-1/2 w-[min(400px,calc(100%-32px))] -translate-x-1/2 -translate-y-1/2 rounded-xl border border-border shadow-pop"
        >
          <div className={cn("px-6 pt-6", error ? "pb-4" : "pb-5")}>
            <Dialog.Title className="m-0 text-lg leading-[1.3] font-semibold">
              {title}
            </Dialog.Title>
            {description && (
              <Dialog.Description className="m-0 mt-1 text-sm text-muted-foreground">
                {description}
              </Dialog.Description>
            )}
            {children && (
              <div className="mt-2 text-sm text-muted-foreground">
                {children}
              </div>
            )}
          </div>
          {error && (
            <p
              role="alert"
              className="m-0 text-xs text-destructive-foreground px-6 pb-4"
            >
              {error}
            </p>
          )}
          <div className="flex justify-end gap-2 rounded-b-[15px] border-t border-border bg-black/[.025] px-6 py-4">
            <Button
              variant="ghost"
              disabled={pending}
              onClick={() => onOpenChange(false)}
            >
              {cancelLabel}
            </Button>
            {extra && (
              <Button disabled={pending} onClick={() => void extra.onClick()}>
                {extra.label}
              </Button>
            )}
            <Button
              variant={destructive ? "destructive" : "primary"}
              disabled={pending}
              onClick={() => void onConfirm()}
            >
              {destructive && (
                <Trash2Icon aria-hidden="true" className="size-4" />
              )}
              {confirmLabel}
            </Button>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
