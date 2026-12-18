"use client";

import { useState } from "react";
import { Dialog as DialogPrimitive } from "radix-ui";

import type { IsoDate } from "@/components/controls/calendar-math";
import { Button as UiButton } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { cn } from "@/lib/utils";
import type { Scope } from "./scope";
import { weekdayOf } from "./view-range";

export const OPT =
  "flex w-full cursor-pointer items-start gap-3 rounded-[8px] border border-black/[.07] bg-white px-3.5 py-3 text-left text-foreground hover:border-[#c4c4cc] has-focus-visible:shadow-focus has-disabled:cursor-not-allowed has-disabled:opacity-[.64] has-data-[state=checked]:border-[#18181b]";
export const RD =
  "mt-0.5 size-4 border-[1.5px] bg-white shadow-none focus-visible:ring-0 disabled:opacity-100 data-[state=checked]:border-[5px] data-[state=checked]:border-[#3f7350] [&_svg]:hidden";
const WEEKDAYS_SHORT = ["", "pon.", "wt.", "śr.", "czw.", "pt.", "sob.", "niedz."];
const MONTHS = ["sty", "lut", "mar", "kwi", "maj", "cze", "lip", "sie", "wrz", "paź", "lis", "gru"];

export function ScopeDialog({
  subtitle,
  date,
  timeLabel,
  intent = "edit",
  disableThis,
  disableFollowing,
  disableAll,
  note,
  error,
  pending = false,
  onPick,
  onCancel,
}: {
  subtitle: string;
  // The original date of the occurrence and its times, for the option descriptions
  date: IsoDate;
  timeLabel: string;
  intent?: "edit" | "delete" | "move";
  // Why "only this" is not available (exceptions do not store the category, note or reminder)
  disableThis?: string;
  // Why "following" is not available (a day change away from the first occurrence)
  disableFollowing?: string;
  // Why "all" is not available (a day change of a daily or weekdays series)
  disableAll?: string;
  // An extra hint about the effect of the change (for example that the project also counts past blocks)
  note?: string;
  error?: string;
  pending?: boolean;
  onPick: (scope: Scope) => void;
  onCancel: () => void;
}) {
  const [selected, setSelected] = useState<Scope>(
    !disableThis ? "this" : !disableFollowing ? "following" : "all",
  );
  const allDisabled = Boolean(
    disableThis && disableFollowing && disableAll,
  );

  const [, month, day] = date.split("-");
  const weekdayNames = ["nd", "pn", "wt", "śr", "cz", "pt", "sb"];
  const weekday = weekdayNames[new Date(`${date}T12:00:00Z`).getUTCDay()];
  const shortDate = `${Number(day)}.${month}`;

  const options: {
    value: Scope;
    title: string;
    description: string;
    disabled: boolean;
  }[] = [
    {
      value: "this",
      title: "Tylko to wystąpienie",
      description: `${weekday} ${shortDate} · ${timeLabel}. Inne tygodnie zostają bez zmian.`,
      disabled: Boolean(disableThis),
    },
    {
      value: "following",
      title: "To i następne",
      description: `Od ${shortDate} w przód. Wcześniejsze wystąpienia zostają.`,
      disabled: Boolean(disableFollowing),
    },
    {
      value: "all",
      title: "Wszystkie wystąpienia",
      description:
        intent === "delete"
          ? "Usunie całą serię, także przeszłe tygodnie."
          : "Zmieni całą serię, także przeszłe tygodnie.",
      disabled: Boolean(disableAll),
    },
  ];

  // Without repeats: the same hint can apply to two options
  const hints = [
    ...new Set([disableThis, disableFollowing, disableAll].filter(Boolean)),
  ];

  const dayAndMonth = `${Number(day)} ${MONTHS[Number(month) - 1]}`;
  const descriptions: Record<Scope, string> = {
    this: `${WEEKDAYS_SHORT[weekdayOf(date)]} ${dayAndMonth}`,
    following: `od ${dayAndMonth} w przód`,
    all: "także te wcześniejsze",
  };
  return (
    <Dialog open onOpenChange={(open) => !open && onCancel()}>
      <DialogContent className="flex max-h-[calc(100vh-48px)] w-[min(540px,calc(100vw-32px))] flex-col gap-0 rounded-[10px] border-black/[.07] p-0 text-sm shadow-[0_10px_15px_-3px_rgba(0,0,0,.1),0_4px_6px_-4px_rgba(0,0,0,.1)] sm:max-w-none">
        <div className="flex-none px-5 pt-5 pr-14 pb-1">
          <DialogTitle className="m-0 mb-0.5 text-lg leading-6 tracking-[-.01em]">
            {intent === "delete"
              ? "Usunąć blok cykliczny?"
              : intent === "move"
                ? "Przenieść blok cykliczny?"
                : "Zapisać zmianę w bloku cyklicznym?"}
          </DialogTitle>
          <DialogPrimitive.Description className="m-0 text-[13px] leading-[18px] text-[#52525b]">
            {subtitle}
          </DialogPrimitive.Description>
        </div>
        <div className="flex min-h-0 flex-col gap-2 overflow-y-auto px-5 py-3.5">
          <RadioGroup
            aria-label="Których wystąpień dotyczy"
            value={selected}
            onValueChange={(v) => setSelected(v as Scope)}
            className="flex flex-col gap-2"
          >
            {options.map((o) => (
              <label key={o.value} className={OPT}>
                <RadioGroupItem value={o.value} disabled={o.disabled} className={RD} />
                <span>
                  <b className="block font-medium">{o.title}</b>{" "}
                  <span className="mt-px block text-xs leading-4 text-muted-foreground">{descriptions[o.value]}</span>
                </span>
              </label>
            ))}
          </RadioGroup>
          {hints.map((hint) => (
            <p key={hint} className="m-0 text-xs text-[#52525b]">
              {hint}
            </p>
          ))}
          {note && <span className="text-xs text-[#52525b]">{note}</span>}
          {/* The mockup promises that tasks are not lost; the actions delete them, so the true description stays */}
          <span className="text-xs text-[#52525b]">
            {intent === "delete"
              ? "Zadania z usuniętych wystąpień zostaną usunięte razem z nimi."
              : "Zadania z wystąpień, które znikną ze zmienionej serii, zostaną usunięte."}
          </span>
        </div>
        <div className="flex flex-none flex-wrap items-center justify-end gap-2 border-t border-black/[.07] px-5 py-3.5">
          {error && (
            <p role="alert" className="mr-auto text-xs text-destructive-foreground">
              {error}
            </p>
          )}
          <UiButton
            type="button"
            variant="outline"
            onClick={onCancel}
            className="h-9 rounded-[6px] border-black/10 bg-white px-4 shadow-xs hover:bg-[#f4f4f5] hover:text-foreground"
          >
            Anuluj
          </UiButton>
          <UiButton
            type="button"
            variant={intent === "delete" ? "destructive" : "default"}
            disabled={pending || allDisabled}
            onClick={() => onPick(selected)}
            className={cn(
              "h-9 rounded-[6px] px-4",
              intent === "delete" ? "bg-[#b42318] hover:bg-[#9b1c13]" : "hover:bg-[#27272a]",
            )}
          >
            {intent === "delete" ? "Usuń" : intent === "move" ? "Przenieś" : "Zapisz"}
          </UiButton>
        </div>
      </DialogContent>
    </Dialog>
  );
}
