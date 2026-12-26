"use client";

// The component only shows and calls callbacks; the parent saves and closes the dialog after a successful save. Moving
// goes on in "Wybierz termin".
import { useRef, useState } from "react";
import { Dialog as DialogPrimitive } from "radix-ui";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { CHIP, RGI } from "@/features/today/move-dialog";
import { cn } from "@/lib/utils";
import { SKIP_REASONS, type SkipReason, type SportItem, type SportStatus } from "./model";
import { shortDay } from "./week-model";

export const STATUS: Record<SportStatus, string> = {
  planned: "w planie",
  live: "trwa",
  toConfirm: "do potwierdzenia",
  done: "zrobiony",
  missed: "niezrobiony",
};

const OPTION = "gap-3 px-3.5 py-3 has-data-[state=checked]:bg-[#fafafa]";
const OPTION_TITLE = "block text-sm font-medium";
const OPTION_HINT = "mt-px block text-xs leading-4 text-muted-foreground";

export function MissedDialog({
  item,
  status,
  onLeave,
  onMove,
  onClose,
  onCloseAutoFocus,
}: {
  item: SportItem;
  status: SportStatus;
  onLeave: (reason: SkipReason | null) => Promise<void>;
  onMove: () => void;
  onClose: () => void;
  // The parent gives focus back (the dialog has no button of its own that opens it)
  onCloseAutoFocus: (e: Event) => void;
}) {
  const [option, setOption] = useState<"leave" | "move">("move");
  const [reason, setReason] = useState<SkipReason | null>(null);
  // The ref blocks a second click in the same frame, the state draws `disabled`
  const inProgress = useRef(false);
  const [saving, setSaving] = useState(false);

  async function save() {
    if (inProgress.current) return;
    inProgress.current = true;
    setSaving(true);
    await onLeave(reason);
    inProgress.current = false;
    setSaving(false);
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        onCloseAutoFocus={onCloseAutoFocus}
        className="flex max-h-[calc(100vh-48px)] w-[540px] flex-col gap-0 overflow-auto rounded-[10px] p-0 sm:max-w-[540px]"
      >
        <div className="pt-5 pr-14 pl-5">
          <DialogTitle className="text-lg leading-6 font-medium tracking-[-.01em]">
            {`${item.title} — niezrobiony?`}
          </DialogTitle>
          <DialogPrimitive.Description className="m-0 mt-0.5 font-mono text-[13px] leading-5 text-muted-foreground tabular-nums">
            {`${shortDay(item.date)} · ${STATUS[status]}`}
          </DialogPrimitive.Description>
        </div>

        <div className="flex flex-col gap-2 px-5 py-4">
          <RadioGroup
            aria-label="Co zrobić z treningiem"
            value={option}
            onValueChange={(v) => setOption(v as "leave" | "move")}
            className="gap-2"
          >
            <label className={cn(RGI, OPTION)}>
              <RadioGroupItem value="leave" className="mt-0.5" />
              <span>
                <b className={OPTION_TITLE}>Zostaw jako niezrobiony</b>{" "}
                <small className={OPTION_HINT}>Zostanie w historii i w statystykach jako niezrobiony.</small>
              </span>
            </label>
            <label className={cn(RGI, OPTION)}>
              <RadioGroupItem value="move" className="mt-0.5" />
              <span>
                <b className={OPTION_TITLE}>Przenieś na inny termin</b>{" "}
                <small className={OPTION_HINT}>Trening wróci do planu w wybranym dniu i godzinie.</small>
              </span>
            </label>
          </RadioGroup>

          {option === "leave" && (
            <>
              <span className="kk-12 mt-2">Powód (opcjonalnie)</span>
              <ToggleGroup
                type="single"
                aria-label="Powód"
                value={reason ?? ""}
                // A second click on the selected reason clears it ("" = no reason)
                onValueChange={(v) => setReason((v || null) as SkipReason | null)}
                spacing={1.5}
                className="flex-wrap"
              >
                {(Object.keys(SKIP_REASONS) as SkipReason[]).map((r) => (
                  <ToggleGroupItem key={r} value={r} className={CHIP}>
                    {SKIP_REASONS[r]}
                  </ToggleGroupItem>
                ))}
              </ToggleGroup>
            </>
          )}
        </div>

        <div className="flex justify-end gap-2 border-t border-black/[.07] px-5 py-3.5">
          <Button variant="outline" className="border-black/10" onClick={onClose}>
            Anuluj
          </Button>
          {option === "leave" ? (
            <Button disabled={saving} onClick={() => void save()}>
              Zostaw jako niezrobiony
            </Button>
          ) : (
            <Button onClick={onMove}>Wybierz termin</Button>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
