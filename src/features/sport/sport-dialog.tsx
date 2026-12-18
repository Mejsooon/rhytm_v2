"use client";

import { useId, useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { CalendarIcon } from "lucide-react";
import { Dialog as DialogPrimitive, Popover as PopoverPrimitive } from "radix-ui";
import { toast } from "sonner";

import { formatDatePl } from "@/components/controls/calendar-math";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Popover, PopoverContent } from "@/components/ui/popover";
import { Switch } from "@/components/ui/switch";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { showLimit } from "@/features/plan/limits";
import type { ActionResult } from "@/lib/action-result";
import { cn } from "@/lib/utils";
import type { IsoDate } from "./model";
import { shortDay } from "./week-model";

export const SAVE_ERROR = "Nie udało się zapisać. Spróbuj ponownie.";
// .lbl, .inp, .ferr, .fld, .seg, .btn from the mockup
export const LBL = "block font-mono text-[11px] leading-4 font-normal tracking-[.07em] text-muted-foreground uppercase";
export const INPUT =
  "h-9 rounded-[6px] border-black/10 px-2.5 font-mono text-sm tabular-nums aria-[invalid=true]:border-[#d92d20] aria-[invalid=true]:shadow-[0_0_0_3px_rgba(217,45,32,.12)]";
export const FERR = "m-0 text-xs leading-4 text-[#b42318]";
export const FLD = "flex min-w-0 flex-col gap-1.5";
export const SEG = "h-8 px-3 text-sm font-medium text-[#52525b] data-[state=on]:bg-black/[.06] data-[state=on]:text-[#18181b]";
// Dialogs of habits (CMHabits) have a tighter .lbl and .seg button than Sport
export const LABEL = cn(LBL, "leading-[14px]");
export const SEGMENT = cn(SEG, "h-[34px] text-[13.3px]");
export const STEP = "size-8 rounded-[8px] border-[#e4e4e7] p-0 text-base font-normal shadow-none hover:bg-[#f4f4f5]";
export const BTN = "h-9 border-black/10 bg-white px-4 hover:bg-[#f4f4f5] hover:text-foreground";

// Undo calls the server and refreshes the screen; without `undo` only the message. `extra`: another button beside undo;
// `id`: the next call replaces the same message
export function useUndoToast() {
  const router = useRouter();
  return (text: string, undo?: () => Promise<ActionResult>, extra?: { label: string; onClick: () => void }, id?: string) => {
    const button = undo && {
      label: "Cofnij",
      onClick: async () => {
        const result = await undo().catch(() => null);
        if (!result?.ok) toast.error(result?.message ?? SAVE_ERROR);
        router.refresh();
      },
    };
    const options = extra ? { action: extra, cancel: button } : button && { action: button };
    toast(text, id === undefined ? options : { ...options, id });
  };
}

// One save at a time, after deferred deletions (`flush`: false = they failed and the message was already shown, the
// result is null). After a successful save the dialog stays locked, because it is about to close.
export function useSave(flush?: () => Promise<boolean>) {
  const inProgress = useRef(false);
  const [pending, setPending] = useState(false);
  async function save<T extends { ok: boolean }>(action: () => Promise<T>) {
    if (inProgress.current) return null;
    inProgress.current = true;
    setPending(true);
    const result = !flush || (await flush()) ? await action().catch(() => ({ ok: false as const, message: SAVE_ERROR, field: undefined })) : null;
    if (!result?.ok) {
      // Free plan limit: a shared dialog above this one, and the reason stays in the form anyway
      showLimit(result);
      inProgress.current = false;
      setPending(false);
    }
    return result;
  }
  return { pending, save };
}

// Open dialogs from the top one: where focus returns, the frame of the dialog and the dialog below
type OpenDialog = { returnTo: Element | null; frame: Element; below: OpenDialog | null };
let topDialog: OpenDialog | null = null;

// For a dialog without a button of its own: after closing focus returns to the element from before opening
export function useReturnFocus() {
  const ownDialog = useRef<OpenDialog | null>(null);
  return {
    onOpenAutoFocus: (e: Event) => {
      // A dialog opened from a menu: the menu item is about to disappear, so focus returns to the button of that menu
      const menu = document.activeElement?.closest("[role=menu]");
      const returnTo = menu ? document.getElementById(menu.getAttribute("aria-labelledby") ?? "") : document.activeElement;
      // A dialog in place of the previous one ("Zaplanuj ten bieg"): the clicked button disappeared with it, so take
      // over its return target
      const replaced = topDialog && !topDialog.frame.isConnected ? topDialog : null;
      ownDialog.current = {
        returnTo: replaced && returnTo === document.body ? replaced.returnTo : returnTo,
        frame: e.currentTarget as Element,
        below: replaced ? replaced.below : topDialog,
      };
      topDialog = ownDialog.current;
    },
    onCloseAutoFocus: (e: Event) => {
      e.preventDefault();
      const dialog = ownDialog.current;
      // A new dialog took the place of this one and already holds focus
      const takenOver = topDialog !== dialog && topDialog?.frame.isConnected;
      while (topDialog && !topDialog.frame.isConnected) topDialog = topDialog.below;
      if (!dialog || takenOver) return;
      // A button disabled while saving gives focus to the page: then it returns to the dialog below, not behind it
      const target = dialog.returnTo !== document.body && dialog.returnTo?.isConnected ? dialog.returnTo : dialog.below?.frame;
      if (target instanceof HTMLElement) target.focus();
    },
  };
}

export function SportDialog({
  kk,
  title,
  description,
  mono = false,
  wide = false,
  narrow = false,
  alert = false,
  closable = !alert,
  cancelLabel = "Anuluj",
  pending,
  info,
  actions,
  onClose,
  onCancel = onClose,
  onEscapeKeyDown,
  className,
  children,
}: {
  kk?: string;
  title: string;
  description?: string;
  // Description with a date and time in mono digits
  mono?: boolean;
  wide?: boolean;
  narrow?: boolean;
  // A short confirmation question (.dlg.sm2): no content, × only on request
  alert?: boolean;
  closable?: boolean;
  // null = no left button (a dialog with only "Gotowe")
  cancelLabel?: string | null;
  // While saving, Esc, ×, a click on the backdrop and "Anuluj" do not close the dialog, so that an error has a place to
  // show
  pending: boolean;
  // Footer: left side, and the buttons after "Anuluj"
  info?: ReactNode;
  actions: ReactNode;
  onClose: () => void;
  // For a left footer button that only goes back to the previous step
  onCancel?: () => void;
  // preventDefault stops closing, for example when Escape should first close a form inside the dialog
  onEscapeKeyDown?: (e: KeyboardEvent) => void;
  // A width outside the fixed sizes
  className?: string;
  children?: ReactNode;
}) {
  const focus = useReturnFocus();
  return (
    <Dialog open onOpenChange={(o) => !o && !pending && onClose()}>
      <DialogContent
        {...(alert && { role: "alertdialog" })}
        showCloseButton={closable}
        onEscapeKeyDown={onEscapeKeyDown}
        {...(!description && { "aria-describedby": undefined })}
        {...focus}
        className={cn(
          "flex max-h-[calc(100vh-48px)] flex-col gap-0 rounded-[10px] border-black/[.07] p-0 text-sm sm:max-w-none",
          alert || narrow ? "w-[min(440px,calc(100vw-32px))]" : wide ? "w-[min(680px,calc(100vw-32px))]" : "w-[min(540px,calc(100vw-32px))]",
          className,
        )}
      >
        <div className="flex-none px-5 pt-5 pb-1">
          {kk && <span className="kk mt-1 block">{kk}</span>}
          <DialogTitle className="m-0 mb-0.5 pr-9 font-[family-name:var(--font-dm-sans)] text-lg leading-6 font-medium tracking-[-.01em]">{title}</DialogTitle>
          {description && (
            <DialogPrimitive.Description className={cn("m-0 text-[13px] leading-5 text-[#52525b]", mono && "font-mono tabular-nums")}>
              {description}
            </DialogPrimitive.Description>
          )}
        </div>
        {children && <div className="flex min-h-0 flex-col gap-2 overflow-y-auto px-5 py-3.5">{children}</div>}
        <div className={cn("flex flex-none flex-wrap items-center justify-end gap-2 border-t border-black/[.07] px-5 py-3.5", alert && "mt-3")}>
          {info}
          {cancelLabel !== null && (
            <Button variant="outline" className={BTN} disabled={pending} onClick={onCancel}>
              {cancelLabel}
            </Button>
          )}
          {actions}
        </div>
      </DialogContent>
    </Dialog>
  );
}

export function DateField({
  value,
  onChange,
  today,
  weekStart,
  shortcuts,
  min,
  max,
  keep,
  invalid = false,
  describedBy,
  label = "Data",
  full = false,
  text,
  className,
}: {
  // null = not chosen yet
  value: IsoDate | null;
  onChange: (d: IsoDate) => void;
  today: IsoDate;
  weekStart: "mon" | "sun";
  // Empty list = the shortcuts are in the dialog beside the field
  shortcuts: { label: string; date: IsoDate }[];
  // Days outside the range are disabled
  min?: IsoDate;
  max?: IsoDate;
  // A day before `min` that can be chosen anyway
  keep?: IsoDate | null;
  invalid?: boolean;
  // id of the error message
  describedBy?: string;
  // Name for screen readers when the dialog has several dates
  label?: string;
  // dd.mm.yyyy instead of the weekday
  full?: boolean;
  // Button text instead of the date ("Inny dzień")
  text?: string;
  className?: string;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const toDate = (d: IsoDate) => new Date(Number(d.slice(0, 4)), Number(d.slice(5, 7)) - 1, Number(d.slice(8)));
  // The year only when it is not the current one
  const buttonText =
    value === null ? "Wybierz" : full ? formatDatePl(value) : `${shortDay(value)}${value.slice(0, 4) === today.slice(0, 4) ? "" : `.${value.slice(0, 4)}`}`;
  function pick(d: IsoDate) {
    onChange(d);
    setIsOpen(false);
  }
  return (
    <Popover open={isOpen} onOpenChange={setIsOpen}>
      <PopoverPrimitive.Trigger asChild>
        <Button
          type="button"
          variant="outline"
          aria-label={`${label}: ${buttonText}`}
          aria-invalid={invalid}
          aria-describedby={describedBy}
          className={cn(
            "aria-[invalid=true]:border-[#d92d20] aria-[invalid=true]:shadow-[0_0_0_3px_rgba(217,45,32,.12)] h-9 justify-start gap-2 rounded-[6px] border-black/10 bg-white px-2.5 hover:border-[#c4c4cc] hover:bg-white aria-expanded:border-[#3f7350] aria-expanded:shadow-[0_0_0_3px_rgba(63,115,80,.15)] has-[>svg]:px-2.5",
            className,
          )}
        >
          <CalendarIcon aria-hidden="true" className={cn("size-[15px]", text === undefined && "text-muted-foreground")} />
          {text ?? <b className="font-mono text-[13px] font-semibold tabular-nums">{buttonText}</b>}
        </Button>
      </PopoverPrimitive.Trigger>
      <PopoverContent align="start" aria-label="Wybierz datę" className="w-auto rounded-[8px] border-black/[.07] p-2.5">
        <Calendar
          mode="single"
          required
          selected={value === null ? undefined : toDate(value)}
          defaultMonth={toDate(value ?? min ?? today)}
          today={toDate(today)}
          weekStartsOn={weekStart === "sun" ? 0 : 1}
          disabled={[...(min ? (keep && keep < min ? [{ before: toDate(keep) }, { after: toDate(keep), before: toDate(min) }] : [{ before: toDate(min) }]) : []), ...(max ? [{ after: toDate(max) }] : [])]}
          onSelect={(d) =>
            d && pick(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`)
          }
          className="p-0"
          classNames={{ today: "rounded-md font-semibold text-[#2f5239] shadow-[inset_0_0_0_1px_#3f7350]" }}
        />
        {shortcuts.length > 0 && (
          <div className="mt-2 flex gap-1.5 border-t border-[#f0f0f2] pt-2">
            {shortcuts.map((s) => (
              <Button key={s.label} type="button" variant="outline" size="sm" className="border-black/10 text-[13px]" onClick={() => pick(s.date)}>
                {s.label}
              </Button>
            ))}
          </div>
        )}
      </PopoverContent>
    </Popover>
  );
}

// .rpe10: 1–4 green, 5–7 amber, 8–10 orange; a second click clears the choice
export function RpeScale({
  value,
  onChange,
  required,
  invalid = false,
  describedBy,
}: {
  value: number | null;
  onChange: (n: number | null) => void;
  required?: boolean;
  // An attempt to save without a rating: red borders
  invalid?: boolean;
  describedBy?: string;
}) {
  return (
    <ToggleGroup
      type="single"
      aria-label="Trudność od 1 do 10"
      aria-required={required}
      aria-invalid={invalid || undefined}
      aria-describedby={describedBy}
      value={value === null ? "" : String(value)}
      onValueChange={(v) => onChange(v ? Number(v) : null)}
      spacing={1}
      className="grid w-full grid-cols-10"
    >
      {Array.from({ length: 10 }, (_, i) => i + 1).map((n) => (
        <ToggleGroupItem
          key={n}
          value={String(n)}
          className={cn(
            "h-8 w-full rounded-[8px] border border-black/10 bg-white px-0 text-[13px] font-medium text-[#52525b] hover:bg-[#f4f4f5] hover:text-[#52525b] data-[state=on]:text-white",
            invalid && "border-[#d1453b]",
            n >= 8
              ? "data-[state=on]:border-[#c2410c] data-[state=on]:bg-[#c2410c]"
              : n >= 5
                ? "data-[state=on]:border-[#e2a23b] data-[state=on]:bg-[#e2a23b]"
                : "data-[state=on]:border-[#3f7350] data-[state=on]:bg-[#3f7350]",
          )}
        >
          {n}
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  );
}

export const difficultyText = (n: number | null) =>
  n === null ? "wybierz" : n <= 3 ? "lekko" : n <= 6 ? "umiarkowanie" : n <= 8 ? "ciężko" : "maksymalnie";

export function SwitchRow({
  label,
  hint,
  checked,
  disabled = false,
  end = false,
  onChange,
}: {
  label: string;
  hint?: string;
  checked: boolean;
  // A disabled one stays in the Tab order, so that a screen reader reads the reason from `hint`
  disabled?: boolean;
  // Switch on the right (CMMoneyAccount)
  end?: boolean;
  onChange: (v: boolean) => void;
}) {
  const hintId = useId();
  return (
    <label
      className={cn(
        "flex w-full flex-none cursor-pointer items-center gap-2.5 rounded-[12px] border border-[#f0f0f2] bg-white px-3 py-2.5 hover:bg-[#fafafa] has-aria-disabled:cursor-not-allowed",
        end && "flex-row-reverse justify-between",
      )}
    >
      <Switch
        checked={checked}
        aria-disabled={disabled || undefined}
        aria-describedby={hint ? hintId : undefined}
        onCheckedChange={disabled ? undefined : onChange}
        aria-label={label}
        className="aria-disabled:cursor-not-allowed aria-disabled:opacity-50"
      />
      <span>
        <b className="block text-[13px] leading-5 font-medium">{label}</b>
        {hint && <span id={hintId} className="block text-xs leading-4 text-muted-foreground">{hint}</span>}
      </span>
    </label>
  );
}
