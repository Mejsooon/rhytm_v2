"use client";

import * as React from "react";
import { Trash2Icon } from "lucide-react";
import { Dialog } from "radix-ui";

import { cn } from "@/lib/utils";
import { Button } from "./button";

// Jedno okno potwierdzenia (role="alertdialog") wg S2DeleteBlockDialog.dc.html (karta .dlg 400 px).
// Nie obejmuje okna zakresu (scope-dialog.tsx) ani resetu sejfu (vault-reset-dialog.tsx) — mają inny układ.
// W trakcie `pending` Esc i klik w tło nie zamykają okna.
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
  // Dodatkowa treść pod opisem (np. uwaga o zadaniach bloku)
  children?: React.ReactNode;
  // Komunikat błędu z serwera, pod nagłówkiem (role="alert")
  error?: string;
  confirmLabel: string;
  onConfirm: () => void | Promise<void>;
  pending?: boolean;
  cancelLabel?: string;
  destructive?: boolean;
  // Dodatkowy przycisk przed potwierdzeniem (np. „Archiwizuj” zamiast usuwania)
  extra?: { label: string; onClick: () => void | Promise<void> };
}) {
  return (
    <Dialog.Root
      open={open}
      onOpenChange={(otwarte) => !pending && onOpenChange(otwarte)}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/[.32] backdrop-blur-[4px]" />
        <Dialog.Content
          role="alertdialog"
          {...(description ? {} : { "aria-describedby": undefined })}
          className="fixed z-50 flex flex-col bg-white bg-clip-padding text-sm text-foreground outline-none top-1/2 left-1/2 w-[min(400px,calc(100%-32px))] -translate-x-1/2 -translate-y-1/2 rounded-xl border border-border shadow-pop"
        >
          {/* .dlg-h: dolny odstęp 20 px (z błędem pod spodem 16 px) */}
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
          {/* Stopka .dlg-f na szarym tle */}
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
