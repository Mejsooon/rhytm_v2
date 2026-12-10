"use client";

import * as React from "react";
import { XIcon } from "lucide-react";
import { Dialog } from "radix-ui";

import { cn } from "@/lib/utils";
import { Button } from "./button";

// Okno na środku wg VaultReset.dc.html.
// phoneHeader="actions" (arkusz wiersza): „Anuluj” i przycisk główny w nagłówku zostały po wersji na telefon
// i są ukryte (`hidden`), jak dotąd na webie — do decyzji, czy arkusz wiersza ma dostać widoczne „Zapisz”.
type NaglowekAkcji =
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
}: NaglowekAkcji & {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  // Podtytuł pod tytułem (BlockDialog, ScopeDialog, CategoryDialog)
  description?: string;
  // Szersze okno 560 px (BlockDialog.dc.html) zamiast 460 px
  wide?: boolean;
  children: React.ReactNode;
  footer?: React.ReactNode;
  // Przycisk w nagłówku po prawej
  headerAction?: React.ReactNode;
  // Dodatkowe klasy tytułu, podtytułu i stopki
  titleClassName?: string;
  descriptionClassName?: string;
  footerClassName?: string;
  // Dodatkowe klasy okna (np. szerokość)
  contentClassName?: string;
}) {
  const akcje = phoneHeader === "actions";
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/[.32] backdrop-blur-[4px]" />
        <Dialog.Content
          {...(description ? {} : { "aria-describedby": undefined })}
          className={cn(`fixed z-50 flex flex-col bg-white text-sm text-foreground outline-none top-1/2 left-1/2 max-h-[calc(100%-64px)] ${wide ? "w-[min(560px,calc(100%-32px))]" : "w-[min(460px,calc(100%-32px))]"} -translate-x-1/2 -translate-y-1/2 rounded-[14px] bg-clip-padding border border-border shadow-pop`, contentClassName)}
        >
          <div className="flex flex-none items-start justify-between gap-3 px-6 pt-6 pb-4">
            {akcje && phoneCancel && (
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
            {/* ✕ jak .btng.ic.sm z makiet: 28 px bez ramki */}
            <Dialog.Close asChild>
              <Button variant="ghost" size="sm" icon aria-label="Zamknij">
                <XIcon aria-hidden="true" className="size-4" />
              </Button>
            </Dialog.Close>
            {headerAction && <div className="flex-none">{headerAction}</div>}
            {akcje && phoneSubmit && <div className="hidden">{phoneSubmit}</div>}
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
