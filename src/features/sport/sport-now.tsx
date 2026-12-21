"use client";

// One row in the week card: the running workout, one to confirm, or the last one saved today
import { useState, type ReactNode } from "react";
import { Check } from "lucide-react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import {
  formatDuration,
  formatKm,
  formatMinutes,
  formatPace,
  formatVolume,
  hhmm,
  plPlural,
  sessionVolume,
  sportStatus,
  type SportClock,
  type SportItem,
} from "./model";
import type { SportDetails } from "./overview-model";
import { SportIcon, sportColor } from "./sport-icon";
import { formatNumber } from "./week-model";

export const rangeText = (i: SportItem) => `${hhmm(i.startMin)}–${hhmm((i.startMin + i.durationMin) % 1440)}`;

// "plan 10 km" (with a pace only when the end time is real), "szablon Push · 13 serii"
export function planText(i: SportItem, details: SportDetails, withPace: boolean): string {
  if (i.kind === "gym") {
    const template = details.templates.find((t) => t.id === i.templateId);
    // From the saved sets, and for a plan from the template
    const n = details.setsHistory.find((s) => s.sessionId === i.sessionId)?.sets.length || (template?.items.reduce((a, p) => a + p.sets_count, 0) ?? 0);
    return [template && `szablon ${template.name}`, n > 0 && plPlural(n, "seria", "serie", "serii")].filter(Boolean).join(" · ");
  }
  if (!i.distanceKm) return "";
  const paceText = withPace && i.endLocal !== null ? ` w tempie ${formatPace((i.durationMin * 60) / i.distanceKm)}` : "";
  return `plan ${formatNumber(i.distanceKm)} km${paceText}`;
}

// "10,0 km · 5:30 /km · 55:00 · trudność 7/10"
function resultText(i: SportItem, details: SportDetails): string {
  const sets = details.setsHistory.find((s) => s.sessionId === i.sessionId)?.sets ?? [];
  const withBodyweight = new Set(details.exercises.filter((e) => e.bodyweight).map((e) => e.id));
  return [
    i.distanceKm !== null && `${formatKm(i.distanceKm)} km`,
    i.distanceKm && i.durationS && `${formatPace(i.durationS / i.distanceKm)} /km`,
    i.kind === "gym" &&
      sets.length > 0 &&
      `${plPlural(sets.length, "seria", "serie", "serii")} · ${formatVolume(sessionVolume(sets, withBodyweight, details.profile.weightKg))} kg`,
    i.durationS !== null && formatDuration(i.durationS),
    i.difficulty !== null && `trudność ${i.difficulty}/10`,
  ]
    .filter(Boolean)
    .join(" · ");
}

export type NowProps = {
  items: SportItem[];
  // All workouts, also outside the tracked sports
  queue: SportItem[];
  details: SportDetails;
  clock: SportClock;
  busy: boolean;
  onResult: (item: SportItem, mode: "save" | "done") => void;
  onMissed: (item: SportItem) => void;
};

export function SportNow({ items, queue, details, clock, busy, onResult, onMissed }: NowProps) {
  const { today } = clock;
  const isLive = (i: SportItem) => sportStatus(i, clock) === "live";
  // Live ones go first, then those to confirm; within a group the latest first
  const queued = queue
    .filter((i) => ["live", "toConfirm"].includes(sportStatus(i, clock)))
    .sort((a, b) => Number(isLive(b)) - Number(isLive(a)) || (a.date !== b.date ? (a.date < b.date ? 1 : -1) : b.startMin - a.startMin));
  const [pickedKey, setPickedKey] = useState<string | null>(null);
  const item = queued.find((i) => i.key === pickedKey) ?? queued[0];

  if (!item) {
    const done = items.filter((i) => !i.planned && i.date === today).sort((a, b) => b.startMin - a.startMin)[0];
    if (!done) return null;
    const { bg, ink } = sportColor(done.kind, done.color);
    return (
      <Row
        label="Dziś zrobione"
        className="border-[#d5e5d9] bg-[#f6faf7]"
        icon={
          <span aria-hidden="true" className="grid size-[30px] flex-none place-items-center rounded-md" style={{ background: bg, color: ink }}>
            <Check className="size-4" />
          </span>
        }
        title={done.title}
        meta={resultText(done, details)}
      >
        <span className="inline-flex h-6 flex-none items-center gap-1.5 rounded-[4px] bg-[#ecf5ee] px-[9px] text-xs font-medium whitespace-nowrap text-[#2f5239] before:size-1.5 before:rounded-[2px] before:bg-current">
          zrobiony dziś
        </span>
      </Row>
    );
  }

  const live = isLive(item);
  // Time since the start; yesterday's workout past midnight counts from yesterday's time
  const elapsed = Math.min(item.durationMin, Math.max(0, clock.nowMin + (item.date < today ? 1440 : 0) - item.startMin));
  return (
    <Row
      label="Teraz"
      className={live ? "border-[#f2d3bf] bg-[#fdf6f1]" : "border-[#f2e2a6] bg-[#fdf8e4]"}
      icon={<SportIcon kind={item.kind} color={item.color} size={16} />}
      title={item.title}
      meta={[item.date < today && "wczoraj", rangeText(item), planText(item, details, true)].filter(Boolean).join(" · ")}
    >
      {queued.length > 1 && (
        <Button
          size="sm"
          variant="link"
          className="h-auto flex-none p-0 text-[13px] font-normal text-[#52525b] underline"
          disabled={busy}
          onClick={() => setPickedKey(queued[(queued.indexOf(item) + 1) % queued.length].key)}
        >
          {`Pokaż kolejny (${queued.length - 1})`}
        </Button>
      )}
      <span className={cn("flex-none font-mono text-[13px] font-medium whitespace-nowrap", live ? "text-[#a8430a]" : "text-[#7a5a06]")}>
        {live ? `zostało ${formatMinutes(item.durationMin - elapsed)}` : "do potwierdzenia"}
      </span>
      <Button size="sm" className="text-[13.5px]" disabled={busy} onClick={() => onResult(item, "save")}>
        Zapisz wynik
      </Button>
      <Button
        size="sm"
        variant="outline"
        className="border-black/10 bg-white text-[13.5px] text-[#b42318] hover:bg-[#f6f6f6] hover:text-[#b42318]"
        disabled={busy}
        onClick={() => onMissed(item)}
      >
        Niezrobiony
      </Button>
      {live && (
        <i
          role="progressbar"
          aria-label={`Minęło ${elapsed} z ${item.durationMin} minut`}
          aria-valuemin={0}
          aria-valuemax={item.durationMin}
          aria-valuenow={elapsed}
          className="absolute bottom-0 left-0 h-0.5 bg-[#d0682a]"
          style={{ width: `${(elapsed / item.durationMin) * 100}%` }}
        />
      )}
    </Row>
  );
}

function Row({ label, icon, title, meta, className, children }: { label: string; icon: ReactNode; title: string; meta: string; className: string; children: ReactNode }) {
  return (
    <div role="group" aria-label={label} data-ask="row" data-ask-label={title} data-ask-detail={`${label} · ${meta}`} className={cn("relative mx-6 mt-4 flex items-center gap-3.5 overflow-hidden rounded-lg border px-4 py-3", className)}>
      {icon}
      <span className="flex min-w-0 flex-1 flex-col">
        <b className="truncate text-[15px] leading-5 font-semibold">{title}</b>
        <span className="truncate font-mono text-[13px] leading-[18px] text-muted-foreground tabular-nums">{meta}</span>
      </span>
      {children}
    </div>
  );
}
