"use client";

// The "Zostaw albo przenieś" dialog only displays and calls callbacks; the parent does the saving.
import { useRef, useState } from "react";
import { Dialog as DialogPrimitive } from "radix-ui";

import type { IsoDate } from "@/components/controls/calendar-math";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { addDays, weekdayOf } from "@/features/calendar/view-range";
import { formatClockTime } from "@/lib/time/timezones";
import { cn } from "@/lib/utils";
import { dayChoices, freeStarts, moveProposals, slotShort, type BestSpan, type Busy } from "./slots-model";
import { MISS_REASONS, type MissReason, type TodayBlock } from "./status-model";

const DAYS = ["pn", "wt", "śr", "czw", "pt", "sob", "nd"];
const START_TIMES = [420, 600, 780, 900, 1050, 1200];

export const RGI =
  "flex cursor-pointer items-start gap-2.5 rounded-lg border border-black/[.07] bg-white px-3 py-2.5 text-left hover:bg-black/[.02] has-focus-visible:shadow-focus has-data-[state=checked]:border-[#18181b]";
const RGI_B = "block text-sm font-medium whitespace-nowrap";
const RGI_S = "mt-0.5 block text-[12.5px] whitespace-nowrap text-muted-foreground";
export const CHIP =
  "h-[30px] rounded-md border border-black/10 bg-white px-2.5 text-[13px] text-[#3f3f46] shadow-xs hover:bg-black/[.03] hover:text-[#3f3f46] focus-visible:ring-0 focus-visible:shadow-focus data-[state=on]:border-[#18181b] data-[state=on]:bg-[#18181b] data-[state=on]:text-white";
// The buttons stay in view while the content of the dialog scrolls (its padding is 24 px)
export const STICKY_FOOTER = "sticky -bottom-6 -mx-6 mt-2 -mb-6 flex gap-2 border-t border-black/[.07] bg-white px-6 py-3.5";
export const DOT =
  "relative pl-5 before:absolute before:top-1/2 before:left-[9px] before:-mt-[3px] before:size-1.5 before:rounded-[2px] before:bg-[#3f7350] data-[state=on]:before:bg-[#86cfa0]";

export function MoveDialog({
  block,
  busy,
  best,
  today,
  nowMin,
  clock,
  categoryName,
  initialOwn,
  onLeave,
  onMove,
  onClose,
}: {
  block: TodayBlock;
  busy: Busy[];
  best?: BestSpan | null;
  today: IsoDate;
  nowMin: number;
  clock: "24" | "12";
  categoryName: string | null;
  // Entry from "05 · Wniosek": opens on the own slot with this day and time
  initialOwn?: { date: IsoDate; startMin: number };
  onLeave: (reason: MissReason | null) => Promise<void>;
  onMove: (to: { date: IsoDate; startMin: number }, scope: "all" | "rest") => Promise<void>;
  onClose: () => void;
}) {
  const [proposals] = useState(() =>
    moveProposals({ durationMin: block.durationMin, sameStartMin: block.startMin, busy, today, nowMin, clock, best }),
  );
  // "Co przenieść?" only when some tasks are done and some are not
  const partlyDone = block.tasksDone > 0 && block.tasksDone < block.tasksTotal;
  const [option, setOption] = useState<"leave" | "move">("move");
  const [reason, setReason] = useState<MissReason | null>(null);
  const [scope, setScope] = useState<"all" | "rest">(partlyDone ? "rest" : "all");
  const [slot, setSlot] = useState<number | "own">(initialOwn || proposals.length === 0 ? "own" : 0);
  // The own slot starts from the first proposal (a free place), without one: tomorrow at the same time
  const [own, setOwn] = useState(
    () => initialOwn ?? proposals[0] ?? { date: addDays(today, 1), startMin: block.startMin },
  );
  // The ref blocks a second click in the same frame, the state renders `disabled`
  const saving = useRef(false);
  const [submitting, setSubmitting] = useState(false);

  const time = (min: number) => formatClockTime(Math.floor(min / 60) % 24, min % 60, clock);
  const h = Math.floor(block.durationMin / 60);
  const m = block.durationMin % 60;
  const lengthText = h ? `${h} h${m ? ` ${m} min` : ""}` : `${m} min`;
  const yesterday = addDays(today, -1);
  const dayText =
    block.day === today
      ? "Dziś"
      : block.day === yesterday
        ? "Wczoraj"
        : `${DAYS[weekdayOf(block.day) - 1]} ${Number(block.day.slice(8))}.${Number(block.day.slice(5, 7))}`;
  const description = [
    `${dayText} ${time(block.startMin)}–${time(block.startMin + block.durationMin)}`,
    categoryName,
    block.tasksTotal > 0 ? `${block.tasksDone}/${block.tasksTotal} zadań` : null,
  ]
    .filter(Boolean)
    .join(" · ");

  const target = slot === "own" ? own : proposals[slot];
  const earliest = own.date === today ? nowMin + 15 : 0;
  const isFree = (s: number) =>
    s >= earliest &&
    s + block.durationMin <= 1440 &&
    !busy.some((b) => b.day === own.date && b.startMin < s + block.durationMin && b.endMin > s);
  const starts = [
    ...new Set([...START_TIMES, ...freeStarts({ day: own.date, durationMin: block.durationMin, busy, today, nowMin }), own.startMin]),
  ]
    .filter((s) => s >= earliest || s === own.startMin)
    .sort((a, b) => a - b);
  const buttonText =
    option === "leave" ? "Zostaw jako niezrobiony" : `Przenieś na ${slotShort(target.date, target.startMin, today, clock)}`;

  async function save() {
    if (saving.current) return;
    saving.current = true;
    setSubmitting(true);
    try {
      if (option === "leave") await onLeave(reason);
      else await onMove({ date: target.date, startMin: target.startMin }, partlyDone ? scope : "all");
    } catch {
      // The parent shows the save error (toast); here only the button is unlocked
    } finally {
      saving.current = false;
      setSubmitting(false);
    }
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="flex max-h-[calc(100vh-48px)] w-[560px] flex-col gap-2.5 overflow-auto p-6 sm:max-w-[560px]">
        <DialogTitle className="text-lg leading-6 font-medium tracking-[-.01em]">{`${block.title} — niezrobione?`}</DialogTitle>
        <DialogPrimitive.Description className="m-0 mb-1.5 font-mono text-sm text-[#6b6b73] tabular-nums">
          {description}
        </DialogPrimitive.Description>
        <RadioGroup
          aria-label="Co zrobić z blokiem"
          value={option}
          onValueChange={(v) => setOption(v as "leave" | "move")}
          className="mb-1.5 gap-1.5"
        >
          <label className={RGI}>
            <RadioGroupItem value="leave" className="mt-0.5" />
            <span>
              <b className={RGI_B}>Zostaw jako niezrobiony</b>{" "}
              <small className={RGI_S}>Zostanie w historii i w statystykach jako niezrobiony.</small>
            </span>
          </label>
          <label className={RGI}>
            <RadioGroupItem value="move" className="mt-0.5" />
            <span>
              <b className={RGI_B}>Przenieś na inny termin</b>{" "}
              <small className={RGI_S}>Podpowiadamy wolne miejsca w kalendarzu albo wybierzesz własny termin.</small>
            </span>
          </label>
        </RadioGroup>

        {option === "leave" ? (
          <div className="flex flex-col gap-2.5">
            <span className="kk-12 mt-1">Powód (opcjonalnie)</span>
            <ToggleGroup
              type="single"
              aria-label="Powód"
              value={reason ?? ""}
              // A second click on the selected reason clears it ("" = no reason)
              onValueChange={(v) => setReason((v || null) as MissReason | null)}
              spacing={1.5}
              className="flex-wrap"
            >
              {(Object.keys(MISS_REASONS) as MissReason[]).map((r) => (
                <ToggleGroupItem key={r} value={r} className={CHIP}>
                  {MISS_REASONS[r]}
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
          </div>
        ) : (
          <div className="flex flex-col gap-2.5">
            {partlyDone && (
              <>
                <span className="kk-12 mt-1">Co przenieść?</span>
                <ToggleGroup
                  type="single"
                  variant="outline"
                  aria-label="Co przenieść"
                  value={scope}
                  // A single ToggleGroup allows clearing the choice (""), but a scope must stay
                  onValueChange={(v) => v && setScope(v as "all" | "rest")}
                  className="self-start"
                >
                  <ToggleGroupItem value="rest" className="h-8 px-3">
                    {`Tylko niezrobione zadania (${block.tasksTotal - block.tasksDone})`}
                  </ToggleGroupItem>
                  <ToggleGroupItem value="all" className="h-8 px-3">
                    Cały blok
                  </ToggleGroupItem>
                </ToggleGroup>
              </>
            )}
            <span className="kk-12 mt-1">Propozycje</span>
            <RadioGroup
              aria-label="Propozycje terminu"
              value={String(slot)}
              onValueChange={(v) => setSlot(v === "own" ? "own" : Number(v))}
              className="mb-1.5 gap-1.5"
            >
              {proposals.map((p, i) => (
                <label key={`${p.date}:${p.startMin}`} className={RGI}>
                  <RadioGroupItem value={String(i)} className="mt-0.5" />
                  <span>
                    <b className={cn(RGI_B, "tabular-nums")}>{p.label}</b>{" "}
                    <small className={cn(RGI_S, i === 0 && "text-[#2f5239]")}>{p.why}</small>
                  </span>
                </label>
              ))}
              <label className={RGI}>
                <RadioGroupItem value="own" className="mt-0.5" />
                <span>
                  <b className={RGI_B}>Własny termin</b>{" "}
                  <small className={RGI_S}>Wybierz dzień i godzinę startu.</small>
                </span>
              </label>
            </RadioGroup>
            {slot === "own" && (
              <div className="flex flex-col gap-2.5 rounded-lg border border-black/[.07] bg-black/[.02] p-3">
                <span className="kk-12">Dzień</span>
                <ToggleGroup
                  type="single"
                  aria-label="Dzień"
                  value={own.date}
                  onValueChange={(v) => v && setOwn({ ...own, date: v as IsoDate })}
                  spacing={1.5}
                  className="flex-wrap"
                >
                  {dayChoices(today).map((d) => (
                    <ToggleGroupItem key={d.date} value={d.date} className={CHIP}>
                      {d.label}
                    </ToggleGroupItem>
                  ))}
                </ToggleGroup>
                <span className="kk-12">Start · kropka = wolne w kalendarzu</span>
                <ToggleGroup
                  type="single"
                  aria-label="Godzina startu"
                  value={String(own.startMin)}
                  onValueChange={(v) => v && setOwn({ ...own, startMin: Number(v) })}
                  spacing={1.5}
                  className="flex-wrap"
                >
                  {starts.map((s) => (
                    <ToggleGroupItem
                      key={s}
                      value={String(s)}
                      aria-label={`${time(s)}${isFree(s) ? ", wolne" : ""}`}
                      className={cn(CHIP, "font-mono tabular-nums", isFree(s) && DOT)}
                    >
                      {time(s)}
                    </ToggleGroupItem>
                  ))}
                </ToggleGroup>
                <span className="font-mono text-xs text-[#52525b] tabular-nums">
                  {`do ${time(own.startMin + block.durationMin)} · ${lengthText}, tyle co blok`}
                </span>
              </div>
            )}
          </div>
        )}

        <div className={cn(STICKY_FOOTER, "justify-end")}>
          <Button type="button" variant="outline" onClick={onClose}>
            Anuluj
          </Button>
          <Button type="button" onClick={save} disabled={submitting}>
            {buttonText}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
