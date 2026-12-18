"use client";

import { useState, type CSSProperties } from "react";
import { ChartLine, X } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { weekdayOf } from "@/features/calendar/view-range";
import { cn } from "@/lib/utils";
import { STATUS } from "./missed-dialog";
import { hhmm, plPlural, SKIP_REASONS, type IsoDate, type RunKind, type SportItem, type SportStatus } from "./model";
import type { SportDetails } from "./overview-model";
import { SportIcon, sportColor } from "./sport-icon";
import { shortDay, DAYS, formatNumber, type ExtendableRun, type weekModel } from "./week-model";

// Without `kind` the dialog first asks what to plan; with `templateId` (null = empty workout) it goes straight to the
// schedule. `item` = editing a planned workout in one dialog.
export type PlanPrefill = {
  kind?: "gym" | "run" | "other";
  date?: IsoDate;
  start?: string;
  end?: string;
  templateId?: string | null;
  distanceText?: string;
  runKind?: RunKind;
  item?: SportItem;
};

export type WeekActions = {
  onMissed: (item: SportItem) => void;
  onMove: (item: SportItem) => void;
  onSkip: (item: SportItem) => void;
  onRestore: (item: SportItem) => void;
  onResult: (item: SportItem, mode: "save" | "done") => void;
  onOpen: (item: SportItem) => void;
  onPlan: (prefill: PlanPrefill) => void;
};

const MARK: Record<SportStatus, string> = { done: "✓", live: "trwa", toConfirm: "?", planned: "plan", missed: "×" };

// "16–22.11", and across months "30.11–6.12"
export function weekRange(from: IsoDate, to: IsoDate): string {
  const dayText = (d: IsoDate) => `${Number(d.slice(8))}.${d.slice(5, 7)}`;
  return `${from.slice(5, 7) === to.slice(5, 7) ? Number(from.slice(8)) : dayText(from)}–${dayText(to)}`;
}

export function SportWeek({
  model,
  today,
  details,
  busy,
  onExtend,
  onCalendar,
  ...actions
}: WeekActions & {
  model: ReturnType<typeof weekModel>;
  today: IsoDate;
  details: Pick<SportDetails, "setsHistory" | "templates">;
  busy: boolean;
  onExtend: (item: ExtendableRun, toKm: number) => void;
  onCalendar: () => void;
}) {
  const { gap, goals } = model;
  const gapAction = gap?.action;

  // "14 km", "13 serii", and without them the time
  function captionOf(i: SportItem): string {
    if (i.distanceKm !== null) return `${formatNumber(i.distanceKm)} km`;
    if (i.kind === "gym") {
      const sets =
        details.setsHistory.find((s) => s.sessionId === i.sessionId)?.sets.length ??
        details.templates.find((t) => t.id === i.templateId)?.items.reduce((a, p) => a + p.sets_count, 0);
      return sets ? plPlural(sets, "seria", "serie", "serii") : "siłownia";
    }
    return hhmm(i.startMin);
  }

  return (
    <section
      aria-labelledby={model.title ? "sport-week" : undefined}
      aria-label={model.title ? undefined : "Tydzień"}
      // Focus target after the missed dialog when the tile is gone
      tabIndex={-1}
      className="rounded-[12px] outline-none focus-visible:shadow-focus border border-black/[.07] bg-white shadow-xs"
    >
      <div className="flex items-center justify-between gap-3 border-b border-black/[.07] px-6 py-4">
        <span className="kk">
          :: 02 · <b>{goals.length > 0 ? "Cel tygodnia" : "Tydzień"}</b> · {weekRange(model.from, model.to)}
        </span>
        {goals.length > 0 && (
          <span className="kk inline-flex gap-3">
            {[["zrobione", "#3f7350"], ["w planie", "#c9dccd"], ...(gap ? [["brakuje", "#f3c7a8"]] : [])].map(([name, color]) => (
              <span key={name} className="inline-flex items-center gap-1.5">
                <i className="size-2 rounded-[2px]" style={{ background: color }} />
                {name}
              </span>
            ))}
          </span>
        )}
      </div>

      <div className="px-6 pt-4 pb-1">
        {model.title && (
          <h2 id="sport-week" className="m-0 mb-1 font-[family-name:var(--font-dm-sans)] text-[22px] leading-7 font-medium tracking-[-.02em]">
            {model.title}
          </h2>
        )}
        <p className="m-0 text-[13.5px] leading-5 text-[#52525b]">{model.next}</p>
      </div>

      <div
        role="list"
        aria-label="Treningi w tym tygodniu"
        className={cn("mx-6 mt-3 grid grid-cols-7 overflow-hidden rounded-lg border border-black/[.07] bg-white", goals.length === 0 && "mb-4")}
      >
        {model.days.map((d, i) => (
          <div
            key={d.date}
            role="listitem"
            className={cn(
              "flex min-h-28 min-w-0 flex-col gap-1.5 border-l border-black/[.07] p-2 first:border-l-0",
              d.date === today && "bg-black/[.025]",
              d.date < today && "bg-black/[.015]",
            )}
          >
            <div
              className={cn(
                "flex items-baseline justify-between px-1 pb-1 font-mono text-muted-foreground",
                d.date === today && "text-[#18181b]",
                d.date < today && "text-muted-foreground",
              )}
            >
              <span className="text-[11px] tracking-[.07em] uppercase">{DAYS[weekdayOf(d.date)]}</span>
              <b
                className={cn(
                  "text-sm font-medium tabular-nums",
                  d.date === today && "grid h-[30px] min-w-[30px] place-items-center rounded-md bg-[#18181b] px-[5px] text-white",
                )}
              >
                {Number(d.date.slice(8))}
              </b>
            </div>
            {d.items.map(({ item, status }, j) => (
              <Tile key={item.key} item={item} status={status} caption={captionOf(item)} delay={120 + i * 50 + j * 40} today={today} busy={busy} {...actions} />
            ))}
            {d.items.length === 0 && (
              <span className="my-auto text-center font-mono text-[11px] tracking-[.06em] text-muted-foreground uppercase">
                {d.date < today ? "odpoczynek" : "wolne"}
              </span>
            )}
          </div>
        ))}
      </div>

      {goals.length > 0 && (
        <div
          className={cn(
            "mx-6 mt-3 mb-4 flex items-center gap-2.5 rounded-lg border px-3 py-2.5 text-[13px] leading-[18px]",
            gap ? "border-[#f2e2a6] bg-[#fdf8e4] text-[#5c4605]" : "border-[#dcebe0] bg-[#f6faf7] text-[#2f5239]",
          )}
        >
          {gap && <ChartLine size={15} aria-hidden="true" className="flex-none" />}
          <span className="min-w-0 flex-1">{gap ? gap.text : "Plan na resztę tygodnia pokrywa cel."}</span>
          {gapAction && (
            <Button
              size="sm"
              className="text-[13.5px]"
              disabled={busy}
              onClick={() => (gapAction.kind === "extend" ? onExtend(gapAction.item, gapAction.toKm) : actions.onPlan({ kind: gapAction.what }))}
            >
              {gapAction.kind === "extend" ? `Wydłuż do ${formatNumber(gapAction.toKm)} km` : gapAction.label}
            </Button>
          )}
          <a
            href="#historia"
            onClick={(e) => {
              e.preventDefault();
              onCalendar();
            }}
            className="ml-1 rounded-sm text-xs font-medium text-[#3f7350] no-underline outline-none hover:underline focus-visible:shadow-focus"
          >
            Plan w Kalendarzu →
          </a>
        </div>
      )}
    </section>
  );
}

function Tile({
  item,
  status,
  caption,
  delay,
  today,
  busy,
  onMissed,
  onMove,
  onSkip,
  onRestore,
  onResult,
  onOpen,
  onPlan,
}: WeekActions & { item: SportItem; status: SportStatus; caption: string; delay: number; today: IsoDate; busy: boolean }) {
  const [isOpen, setIsOpen] = useState(false);
  const whenText = shortDay(item.date);
  const { c } = sportColor(item.kind, item.color);

  // The first action is the main one, "Pomiń" has no border
  const actions: { text: string; action: () => void }[] = [];
  if (status === "live" || status === "toConfirm") {
    actions.push({ text: "Oznacz jako zrobiony", action: () => onResult(item, "done") }, { text: "Niezrobione", action: () => onMissed(item) });
  } else {
    // One skipped with today's or a future date can still return to its day
    if (status === "missed" && item.date >= today) actions.push({ text: "Przywróć do planu", action: () => onRestore(item) });
    actions.push({ text: "Przenieś na inny dzień", action: () => onMove(item) });
    if (status === "missed") actions.push({ text: "Zapisz wynik", action: () => onResult(item, "save") });
    else {
      actions.push({ text: "Edytuj", action: () => onPlan({ kind: item.kind, item }) });
      actions.push({ text: "Pomiń", action: () => onSkip(item) });
    }
  }

  const tile = (
    <button
      type="button"
      data-workout={item.key}
      aria-label={`${item.title}, ${whenText}, ${STATUS[status]}`}
      onClick={status === "done" ? () => onOpen(item) : undefined}
      className={cn(
        "relative flex w-full animate-[rh-rise_.5s_cubic-bezier(.16,1,.3,1)_backwards] cursor-pointer flex-col items-start gap-0.5 rounded-md border border-l-[3px] border-[#e4e4e7] bg-white p-2 text-left text-[#18181b] transition-[transform,box-shadow] duration-150 outline-none hover:-translate-y-px focus-visible:shadow-focus",
        status === "planned" && "[border-style:dashed_dashed_dashed_solid]",
        status === "live" || status === "toConfirm"
          ? "shadow-[0_0_0_3px_color-mix(in_srgb,var(--c)_18%,transparent)]"
          : "hover:shadow-[0_4px_12px_rgba(0,0,0,.06)]",
        status === "missed" && "bg-[#fafafa]",
      )}
      style={{ "--c": c, borderLeftColor: status === "missed" ? "#d4d4d8" : c, animationDelay: `${delay}ms` } as CSSProperties}
    >
      <SportIcon kind={item.kind} color={item.color} size={13} className={cn("mb-1 size-[22px]", status === "missed" && "opacity-60 grayscale")} />
      <b className={cn("max-w-full text-xs leading-4 font-medium wrap-anywhere", status === "missed" && "text-[#52525b]")}>{item.title}</b>
      <span className="font-mono text-[11px] leading-5 text-muted-foreground tabular-nums">{caption}</span>
      <span
        className={cn(
          "absolute top-[7px] right-[7px] inline-flex items-center gap-1 font-mono text-[11px] leading-[15px] font-semibold tracking-[.06em] text-muted-foreground uppercase",
          status === "live" && "text-[#dc2626] before:size-1.5 before:animate-pulse before:rounded-full before:bg-[#dc2626] before:[animation-duration:1.4s]",
          status === "toConfirm" && "text-[13px] text-[#b45309]",
          status === "done" && "text-[#3f7350]",
          status === "missed" && "top-1.5 text-[13px] font-bold text-[#b42318]",
        )}
      >
        {MARK[status]}
      </span>
    </button>
  );
  if (status === "done") return tile;

  return (
    <Popover open={isOpen} onOpenChange={setIsOpen}>
      <PopoverTrigger asChild>{tile}</PopoverTrigger>
      <PopoverContent aria-label={item.title} align="start" className="flex w-[236px] flex-col gap-0.5 border-black/[.07] p-3">
        <b className="pr-7 text-sm leading-5 font-medium">{item.title}</b>
        <span className="font-mono text-xs leading-4 text-muted-foreground tabular-nums">
          {`${whenText} · ${STATUS[status]}${item.skipReason ? ` · ${SKIP_REASONS[item.skipReason].toLowerCase()}` : ""}`}
        </span>
        <div className="mt-2.5 flex flex-col gap-1.5">
          {actions.map(({ text, action }, i) => (
            <Button
              key={text}
              size="sm"
              variant={i === 0 ? "default" : text === "Pomiń" ? "ghost" : "outline"}
              className="border-black/10 text-[13.5px]"
              disabled={busy}
              onClick={() => {
                setIsOpen(false);
                action();
              }}
            >
              {text}
            </Button>
          ))}
        </div>
        <Button variant="ghost" size="icon-xs" aria-label="Zamknij" className="absolute top-2 right-2 text-[#52525b]" onClick={() => setIsOpen(false)}>
          <X aria-hidden="true" className="size-3.5" />
        </Button>
      </PopoverContent>
    </Popover>
  );
}
