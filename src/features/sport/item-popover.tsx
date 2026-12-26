"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { X } from "lucide-react";

import { Button } from "@/components/ui/button";
import { PopoverContent } from "@/components/ui/popover";
import { formatClockTime } from "@/lib/time/timezones";
import { cn } from "@/lib/utils";
import { sessionBurn } from "./kcal";
import {
  FEELINGS,
  formatDuration,
  formatKm,
  formatPace,
  SKIP_REASONS,
  sportStatus,
  type SportClock,
  type SportItem,
  type SportStatus,
} from "./model";
import type { SportDetails } from "./overview-model";
import { SportIcon, sportColor } from "./sport-icon";
import { gymResult } from "./sport-table-model";

export type HistoryActions = {
  onOpen: (item: SportItem) => void;
  onDelete: (items: SportItem[]) => void;
  onResult: (item: SportItem, mode: "save" | "done") => void;
  onReschedule: (item: SportItem) => void;
  onSkip: (item: SportItem) => void;
  onMissed: (item: SportItem) => void;
  onMove: (item: SportItem) => void;
  onDuplicate: (item: SportItem) => void;
  onRestore: (item: SportItem) => void;
};

export const BADGE =
  "inline-flex h-6 flex-none items-center gap-1.5 rounded-[4px] px-[9px] text-xs font-medium whitespace-nowrap before:size-1.5 before:rounded-[2px] before:bg-current";
export const RECORD = "bg-[#fdf4d7] text-[#7a5a06] before:hidden";
const STATUS_BADGE: Record<SportStatus, { t: string; c: string }> = {
  done: { t: "Zrobiony", c: "bg-[#ecf5ee] text-[#2f5239]" },
  live: { t: "Trwa", c: "bg-[#ecf5ee] text-[#2f5239]" },
  toConfirm: { t: "Do potwierdzenia", c: "bg-[#fdf4d7] text-[#7a5a06]" },
  planned: { t: "Zaplanowany", c: "bg-[#f4f4f5] text-[#52525b]" },
  missed: { t: "Niezrobiony", c: "bg-[#fdecec] text-[#b42318]" },
};

const timeText = (min: number, clockFormat: "24" | "12") => formatClockTime(Math.floor((min % 1440) / 60), min % 60, clockFormat);

export function StatusPill({ item, status, clockFormat, className, children }: { item: SportItem; status: SportStatus; clockFormat: "24" | "12"; className?: string; children?: ReactNode }) {
  return (
    <span className={cn(BADGE, STATUS_BADGE[status].c, className)}>
      {STATUS_BADGE[status].t}
      {status === "live" && `, do ${timeText(item.startMin + item.durationMin, clockFormat)}`}
      {children}
    </span>
  );
}

export function EffortBar({ value, className }: { value: number | null; className?: string }) {
  return (
    <span aria-hidden="true" className={cn("block h-1.5 w-14 overflow-hidden rounded-full bg-[#f0f0f2]", className)}>
      {value !== null && (
        <i className="block h-full rounded-full" style={{ width: `${value * 10}%`, background: value >= 8 ? "#c2410c" : value >= 6 ? "#e2a23b" : "#6b9a78" }} />
      )}
    </span>
  );
}

export function ItemPopover({
  item,
  data: details,
  clock,
  record,
  busy,
  side = "right",
  align = "start",
  onClose,
  ...actions
}: HistoryActions & {
  item: SportItem;
  data: SportDetails;
  clock: SportClock;
  record: boolean;
  busy: boolean;
  side?: "left" | "right";
  align?: "start" | "end";
  onClose: () => void;
}) {
  const { clock: clockFormat } = details.profile;
  const status = sportStatus(item, clock);
  const done = status === "done";
  const { bg, ink } = sportColor(item.kind, item.color);
  const dayText = new Intl.DateTimeFormat("pl-PL", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" }).format(new Date(`${item.date}T00:00:00Z`));
  const note = [item.feeling && FEELINGS[item.feeling], item.note?.trim()].filter(Boolean).join(" · ");

  // A completed one without an end and duration has only the default block length, so there is no time to show
  const durationText = done && (item.durationS !== null || item.endLocal !== null) ? formatDuration(item.durationS ?? item.durationMin * 60) : "—";
  // Own sports have an average MET, like unknown ones
  const burned = sessionBurn(item, clock, details.profile.weightKg, []);
  const kcal =
    !done && (status !== "planned" || (item.kind === "run" && item.distanceKm === null))
      ? "—"
      : burned.missing
        ? burned.missing === "time"
          ? "uzupełnij czas"
          : "uzupełnij wagę"
        : `${done ? "" : "plan "}≈ ${burned.kcal}`;
  let facts: [string, string][];
  if (item.kind === "run") {
    // The planned pace comes from the block length, unknown without its end
    const seconds = done ? item.durationS : item.endLocal !== null ? item.durationMin * 60 : null;
    facts = [
      ["Dystans", item.distanceKm === null ? "—" : `${done ? "" : "plan "}${formatKm(item.distanceKm)} km`],
      ["Tempo", item.distanceKm && seconds ? `${formatPace(seconds / item.distanceKm)} /km` : "—"],
      ["Czas", durationText],
      ["Kcal", kcal],
    ];
  } else if (item.kind === "gym") {
    const { sets, volume } = gymResult(item, details);
    facts = [
      ["Serie", sets ?? "—"],
      ["Objętość", volume ?? "—"],
      ["Czas", durationText],
      ["Kcal", kcal],
    ];
  } else {
    facts = [
      ["Czas", durationText],
      ["Kcal", kcal],
      ["Dystans", item.distanceKm === null ? "—" : `${done ? "" : "plan "}${formatKm(item.distanceKm)} km`],
      ["Sport", item.title],
    ];
  }

  // The first one is the main button, except for a completed and a missed workout
  const buttons: { text: string; action: () => void; variant?: "default" | "outline" | "ghost" }[] = [];
  const duplicate = { text: "Duplikuj", action: () => actions.onDuplicate(item) };
  const move = { text: "Przenieś", action: () => actions.onMove(item) };
  if (done) {
    if (item.kind !== "gym") buttons.push({ text: "Edytuj", action: () => actions.onOpen(item) });
    buttons.push(duplicate, { text: "Usuń", action: () => actions.onDelete([item]), variant: "ghost" });
  } else if (status === "planned") {
    buttons.push(
      { text: item.kind === "gym" ? "Zacznij trening" : "Zapisz wynik", action: () => actions.onResult(item, "save"), variant: "default" },
      { text: "Edytuj", action: () => actions.onReschedule(item) },
      duplicate,
      move,
      { text: "Pomiń", action: () => actions.onSkip(item), variant: "ghost" },
    );
  } else if (status === "missed") {
    // Only a workout with the "Pomiń" button has somewhere to return to, and only while its day has not passed
    if (item.skippedAt && item.date >= clock.today) buttons.push({ text: "Przywróć do planu", action: () => actions.onRestore(item) });
    buttons.push(
      move,
      duplicate,
      { text: "Zapisz wynik", action: () => actions.onResult(item, "save") },
    );
  } else {
    buttons.push(
      { text: "Oznacz jako zrobiony", action: () => actions.onResult(item, "done"), variant: "default" },
      { text: "Zapisz wynik", action: () => actions.onResult(item, "save") },
      duplicate,
      { text: "Niezrobione", action: () => actions.onMissed(item), variant: "ghost" },
    );
  }

  return (
    <PopoverContent
      aria-label={item.title}
      side={side}
      align={align}
      collisionPadding={12}
      onCloseAutoFocus={(e) => {
        // The popover of another workout is already open: giving focus back would close it at once
        if (document.querySelector("[data-slot=popover-content]")) e.preventDefault();
      }}
      className="flex max-h-(--radix-popover-content-available-height) w-[300px] flex-col items-start overflow-y-auto border-black/[.07] p-3.5"
    >
      <div className="flex flex-wrap items-center gap-1.5 pr-7">
        <SportIcon kind={item.kind} color={item.color} className="size-[26px]" />
        <span className={BADGE} style={{ background: bg, color: ink }}>
          {item.kind === "run" ? "Bieg" : item.kind === "gym" ? "Siłownia" : item.title}
        </span>
        {record && <span className={cn(BADGE, RECORD)}>rekord</span>}
      </div>
      <h3 className="m-0 mt-2 mb-0.5 text-base leading-[22px] font-medium wrap-anywhere">{item.title}</h3>
      <span className="font-mono text-[12.5px] leading-[18px] text-[#52525b] tabular-nums">
        {`${dayText} · `}
        <span className="whitespace-nowrap">{`${timeText(item.startMin, clockFormat)}–${timeText(item.startMin + item.durationMin, clockFormat)}`}</span>
      </span>
      <StatusPill item={item} status={status} clockFormat={clockFormat} className="mt-2">
        {item.skipReason && ` · ${SKIP_REASONS[item.skipReason].toLowerCase()}`}
      </StatusPill>
      <dl className="m-0 mt-3 grid w-full grid-cols-2 gap-2 rounded-[10px] bg-[#fafafa] p-2.5">
        {facts.map(([k, v]) => (
          <div key={k} className="min-w-0">
            <dt className="text-xs leading-4 text-muted-foreground">{k}</dt>
            <dd className="m-0 mt-px truncate font-mono text-[12.5px] leading-5 font-medium tabular-nums">{v}</dd>
          </div>
        ))}
      </dl>
      {item.difficulty !== null && (
        <div className="mt-2.5 flex w-full items-center gap-2 text-xs">
          <span className="text-[#52525b]">Wysiłek</span>
          <EffortBar value={item.difficulty} className="flex-1" />
          <span className="font-mono tabular-nums">{`${item.difficulty}/10`}</span>
        </div>
      )}
      {note && <p className="m-0 mt-2.5 w-full border-l-2 border-[#e4e4e7] px-2.5 py-2 text-[13px] leading-[18px] wrap-anywhere text-[#3f3f46]">{note}</p>}
      <div className="mt-3 flex w-full flex-wrap gap-1.5 border-t border-[#f0f0f2] pt-3">
        {done && item.kind === "gym" && (
          <Button asChild size="sm" variant="outline" className="border-black/10 text-[13.5px]">
            <Link href={`/sport/trening/${item.sessionId}`}>Podsumowanie</Link>
          </Button>
        )}
        {buttons.map(({ text, action, variant = "outline" }) => (
          <Button
            key={text}
            size="sm"
            variant={variant}
            className={cn("border-black/10 text-[13.5px]", text === "Usuń" && "text-[#b42318] hover:text-[#b42318]")}
            disabled={busy}
            onClick={() => {
              onClose();
              action();
            }}
          >
            {text}
          </Button>
        ))}
      </div>
      {/* At the end, so that the first action gets focus after opening */}
      <Button variant="ghost" size="icon-xs" aria-label="Zamknij" className="absolute top-2.5 right-2.5 size-[26px] text-[#52525b]" onClick={onClose}>
        <X aria-hidden="true" className="size-3.5" />
      </Button>
    </PopoverContent>
  );
}
