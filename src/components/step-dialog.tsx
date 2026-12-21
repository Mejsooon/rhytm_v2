"use client";

// A dialog that adds something in 2–3 short steps. The caller keeps the fields and the number of the step, and checks
// only the step on the screen; editing stays one dialog without steps.
import { useEffect, useRef, useState, type ComponentProps, type ReactNode } from "react";
import { Dialog as DialogPrimitive } from "radix-ui";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { useReturnFocus } from "./use-return-focus";

export function StepDialog({
  kick,
  step,
  of,
  view = "",
  title,
  sub,
  crumbs = [],
  left,
  error,
  actions,
  pending,
  onStep,
  onClose,
  className,
  onEscapeKeyDown,
  children,
}: {
  kick: string;
  step: number;
  of: number;
  // A view inside a step: changing it moves focus too
  view?: string;
  title: string;
  sub?: string;
  // Choices of the previous steps, one per step
  crumbs?: string[];
  // Left side of the footer instead of "← Wstecz"
  left?: ReactNode;
  error?: string;
  actions?: ReactNode;
  // While saving, the dialog can be neither closed nor taken back
  pending: boolean;
  onStep: (n: number) => void;
  onClose: () => void;
  // A wider dialog, or one hidden under a dialog opened over it
  className?: string;
  // Escape that first closes something inside the dialog
  onEscapeKeyDown?: (e: KeyboardEvent) => void;
  children: ReactNode;
}) {
  const focus = useReturnFocus();
  const stepKey = `${step}${view}`;
  const [firstKey] = useState(stepKey);
  const content = useRef<HTMLDivElement>(null);
  const seen = useRef(stepKey);
  // New step: focus on the element marked by the caller (data-step-focus), the selected choice or the first field
  useEffect(() => {
    if (seen.current === stepKey) return;
    seen.current = stepKey;
    (content.current?.querySelector<HTMLElement>("[data-step-focus]") ?? content.current?.querySelector<HTMLElement>('[aria-checked="true"]') ?? content.current?.querySelector<HTMLElement>("button, input"))?.focus();
  }, [stepKey]);
  return (
    <Dialog open onOpenChange={(o) => !o && !pending && onClose()}>
      <DialogContent
        {...focus}
        {...(!sub && { "aria-describedby": undefined })}
        onEscapeKeyDown={onEscapeKeyDown}
        className={cn("flex max-h-[calc(100vh-48px)] w-[min(540px,calc(100vw-32px))] flex-col gap-0 rounded-[10px] border-black/[.07] p-0 text-sm sm:max-w-none", className)}
      >
        <div aria-hidden="true" className="flex flex-none gap-1 pt-[22px] pr-[60px] pl-5">
          {Array.from({ length: of }, (_, i) => (
            <i key={i} className={cn("h-1 flex-1 rounded-full transition-colors duration-200", i < step ? "bg-[#3f7350]" : "bg-black/[.08]")} />
          ))}
        </div>
        <div className="flex-none px-5 pt-4 pb-1">
          <span className="kk-12 block text-muted-foreground">{`:: ${kick} · krok ${step} z ${of}`}</span>
          <DialogTitle aria-live="polite" className="m-0 mt-1 pr-9 font-[family-name:var(--font-dm-sans)] text-[22px] leading-7 font-medium tracking-[-.01em]">
            {title}
          </DialogTitle>
          {sub && <DialogPrimitive.Description className="m-0 text-[13px] leading-5 text-[#52525b]">{sub}</DialogPrimitive.Description>}
        </div>
        {crumbs.length > 0 && (
          <div className="flex flex-none flex-wrap gap-1.5 px-5 pt-2">
            {crumbs.map((c, i) => (
              <Button
                key={i}
                variant="ghost"
                aria-label={`Zmień: ${c}`}
                title="Zmień"
                disabled={pending}
                className="h-7 max-w-full rounded-[6px] bg-[rgba(63,115,80,.1)] px-2.5 text-[13px] text-[#2f5239] hover:bg-[rgba(63,115,80,.18)] hover:text-[#2f5239]"
                onClick={() => onStep(i + 1)}
              >
                <span className="truncate">{c}</span>
              </Button>
            ))}
          </div>
        )}
        <div
          key={stepKey}
          ref={content}
          className={cn(
            "flex min-h-[236px] flex-col gap-2.5 overflow-y-auto px-5 pt-4 pb-5",
            stepKey !== firstKey && "*:animate-in *:duration-200 *:fade-in-0 *:slide-in-from-right-3",
          )}
        >
          {children}
        </div>
        <div className="flex flex-none flex-wrap items-center justify-end gap-2 border-t border-black/[.07] px-5 py-3.5">
          {error && (
            <p role="alert" className="m-0 w-full text-xs leading-4 text-[#b42318]">
              {error}
            </p>
          )}
          {left ??
            (step > 1 && (
              <Button variant="ghost" className="mr-auto px-4" disabled={pending} onClick={() => onStep(step - 1)}>
                ← Wstecz
              </Button>
            ))}
          <Button variant="outline" className="h-9 border-black/10 bg-white px-4 hover:bg-[#f4f4f5] hover:text-foreground" disabled={pending} onClick={onClose}>
            Anuluj
          </Button>
          {actions}
        </div>
      </DialogContent>
    </Dialog>
  );
}
