"use client";

import { useRef, useState } from "react";

import type { IsoDate } from "@/components/controls/calendar-math";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { plPlural } from "@/features/sport/model";
import { formatClockTime } from "@/lib/time/timezones";
import { cn } from "@/lib/utils";
import { insightBars, MIN_NIGHTS, type SleepInsight } from "./insight";
import type { Habit } from "./model";
import { inText } from "./overview-model";
import { TAG_LABELS } from "./schemas";
import { bedtimeOffset, nightDates, sleepMinutes, type SleepLog } from "./sleep";
import { FEELINGS } from "./sleep-dialog";
import { formatDuration } from "./text";

const PANEL = "rounded-[12px] border border-black/[.07] bg-white shadow-xs";
const HEADER = "flex min-h-14 items-center justify-between gap-3 border-b border-black/[.07] px-6 py-2.5";
const BUTTON = "h-8 px-3 text-[13.5px]";
const GOOD = "bg-[#ecf5ee] text-[#2f5239]";
const GRAY = "bg-[#f4f4f5] text-[#52525b]";

export function LastNight({
  log,
  today,
  bedtime,
  clock,
  onEdit,
  onNew,
}: {
  // The entry with today's wake-up date
  log: SleepLog | null;
  today: IsoDate;
  bedtime: string;
  clock: "24" | "12";
  onEdit: () => void;
  onNew: () => void;
}) {
  const minutes = log ? sleepMinutes(log.sleptAt, log.wokeAt) : null;
  const timeText = (t: string) => formatClockTime(Number(t.slice(0, 2)), Number(t.slice(3, 5)), clock);
  const minutesLate = log ? bedtimeOffset(log.sleptAt) - bedtimeOffset(bedtime) : 0;
  const pills: [string, string][] = [];
  if (log?.feeling)
    pills.push([log.feeling >= 4 ? GOOD : log.feeling === 3 ? GRAY : "bg-[#fdecec] text-[#b42318]", FEELINGS[log.feeling - 1].toLowerCase()]);
  if (log && log.wakeups !== null)
    pills.push([GRAY, log.wakeups === 0 ? "bez pobudek" : plPlural(log.wakeups, "pobudka", "pobudki", "pobudek")]);
  if (minutesLate > 10) pills.push(["bg-[#fdf4d7] text-[#7a5a06]", `${minutesLate} min po planie`]);
  if (log?.tags[0]) pills.push(["bg-[#eef2fd] text-[#2643a8]", TAG_LABELS[log.tags[0] as keyof typeof TAG_LABELS] ?? log.tags[0]]);

  return (
    <section aria-labelledby="noc-t" className={PANEL}>
      <div className={HEADER}>
        <span id="noc-t" className="kk whitespace-nowrap">
          {`:: 05 · `}
          <b>Ostatnia noc</b>
          {minutes !== null && ` · ${formatDuration(minutes)} h`}
        </span>
        <span className="kk">{nightDates(today)}</span>
      </div>
      {log ? (
        <>
          <div className="grid grid-cols-[auto_1fr_auto] items-end gap-3 px-6 pt-4">
            <div>
              <span className="block text-xs leading-5 text-[#52525b]">Zasnąłem</span>
              <b className="block font-mono text-[15px] leading-5 font-semibold whitespace-nowrap tabular-nums">{timeText(log.sleptAt)}</b>
            </div>
            <i aria-hidden="true" className="mb-1.5 block h-2 rounded-full bg-[linear-gradient(90deg,#2f5239,#6b9a78,#f6e7a6)]" />
            <div className="text-right">
              <span className="block text-xs leading-5 text-[#52525b]">Wstałem</span>
              <b className="block font-mono text-[15px] leading-5 font-semibold whitespace-nowrap tabular-nums">{timeText(log.wokeAt)}</b>
            </div>
          </div>
          {pills.length > 0 && (
            <div className="flex flex-wrap gap-1.5 px-6 pt-3">
              {pills.map(([className, label]) => (
                <span key={label} className={cn("inline-flex h-6 items-center gap-1.5 rounded-md px-[9px] text-xs font-medium whitespace-nowrap", className)}>
                  <i aria-hidden="true" className="size-1.5 rounded-[2px] bg-current" />
                  {label}
                </span>
              ))}
            </div>
          )}
          <div className="flex gap-1.5 px-6 py-4">
            <Button variant="outline" className={cn(BUTTON, "flex-1 border-black/10 bg-white hover:bg-[#f6f6f6]")} onClick={onEdit}>
              Edytuj wpis
            </Button>
            <Button variant="ghost" className={cn(BUTTON, "flex-1 hover:bg-black/[.04]")} onClick={onNew}>
              Nowy wpis
            </Button>
          </div>
        </>
      ) : (
        <div className="flex flex-col gap-3 px-6 py-4">
          <p className="m-0 text-[13.5px] leading-5 text-[#52525b]">Brak wpisu z dzisiaj. Wystarczą godziny zaśnięcia i pobudki.</p>
          <Button className={cn(BUTTON, "shadow-none")} onClick={onNew}>
            Zapisz sen
          </Button>
        </div>
      )}
    </section>
  );
}

export function InsightPanel({
  insight,
  goalMin,
  remindAt,
  clock,
  pending,
  onRemind,
}: {
  insight: SleepInsight;
  goalMin: number;
  // 30 minutes before bedtime
  remindAt: string;
  clock: "24" | "12";
  // The habit from the insight is planned today and still unchecked
  pending: boolean;
  // true = saved
  onRemind: (habit: Habit) => Promise<boolean>;
}) {
  const [saving, setSaving] = useState(false);
  const whyButton = useRef<HTMLButtonElement>(null);
  const renderHeader = (suffix?: string) => (
    <div className={HEADER}>
      <span id="wn-t" className="kk whitespace-nowrap">
        {`:: 06 · `}
        <b>Wniosek</b>
        {suffix && ` · ${suffix}`}
      </span>
    </div>
  );
  if (insight.state !== "ready") {
    return (
      <section aria-labelledby="wn-t" className={PANEL}>
        {renderHeader(insight.state === "collecting" ? `zbieramy dane ${insight.nights}/${MIN_NIGHTS}` : undefined)}
        <p className="m-0 px-6 py-4 text-[13.5px] leading-5 text-[#52525b]">
          {insight.state === "collecting"
            ? `Po ${MIN_NIGHTS} nocach z wpisem snu sprawdzimy, przy którym nawyku śpisz dłużej.`
            : "Brak wyraźnego związku między nawykami a długością snu."}
        </p>
      </section>
    );
  }

  const { habit, withMin, withoutMin, withN, withoutN, diffMin, nights } = insight;
  const widths = insightBars(goalMin, withMin, withoutMin);
  return (
    <section aria-labelledby="wn-t" className={PANEL}>
      {renderHeader(plPlural(nights, "noc", "noce", "nocy"))}
      <div className="pt-3">
        {(
          [
            [`Z „${habit.name}”`, withMin, widths.with, "bg-[#3f7350]"],
            ["Bez tego nawyku", withoutMin, widths.without, "bg-[#c2410c]"],
          ] as const
        ).map(([label, min, width, color]) => (
          <div key={label} className="mx-6 grid h-8 grid-cols-[120px_minmax(0,1fr)_64px] items-center gap-2 text-[13px] text-[#3f3f46]">
            <span className="truncate" title={label}>
              {label}
            </span>
            <span aria-hidden="true" className="h-1.5 overflow-hidden rounded-full bg-[#e4ece6]">
              <i className={cn("block h-full rounded-full", color)} style={{ width: `${width}%` }} />
            </span>
            <b className="text-right font-mono text-[12.5px] font-medium whitespace-nowrap text-[#18181b] tabular-nums">{`${formatDuration(min)} h`}</b>
          </div>
        ))}
      </div>
      <p className="mx-6 mt-2 mb-0 text-[13.5px] leading-5 break-words text-[#27272a]">
        {`W noce z odhaczonym „${habit.name}” śpisz średnio o ${inText(diffMin)} dłużej.${pending ? " Dziś jeszcze nieodhaczony." : ""}`}
      </p>
      <div className="flex flex-wrap gap-1.5 px-6 py-4">
        {habit.remindAt !== remindAt && (
          <Button
            className={cn(BUTTON, "shadow-none aria-disabled:opacity-50")}
            // Not `disabled`, because the browser would take the focus from the button while saving
            aria-disabled={saving}
            onClick={async (e) => {
              if (saving) return;
              const button = e.currentTarget;
              setSaving(true);
              const ok = await onRemind(habit);
              setSaving(false);
              // The button disappears after saving, so the focus moves to the neighboring one
              if (ok && [button, document.body].includes(document.activeElement as HTMLElement)) whyButton.current?.focus();
            }}
          >
            {`Przypomnij o ${formatClockTime(Number(remindAt.slice(0, 2)), Number(remindAt.slice(3, 5)), clock)}`}
          </Button>
        )}
        <Popover>
          <PopoverTrigger asChild>
            <Button ref={whyButton} variant="ghost" className={cn(BUTTON, "hover:bg-black/[.04]")}>
              Skąd to wiem?
            </Button>
          </PopoverTrigger>
          <PopoverContent
            side="top"
            align="end"
            sideOffset={8}
            aria-label="Skąd ten wniosek"
            className="flex w-[290px] flex-col gap-[3px] rounded-[12px] border-[#e4e4e7] px-3.5 py-3 text-xs leading-[18px] text-[#52525b] shadow-[0_14px_34px_rgba(16,24,40,.16)]"
          >
            <b className="font-semibold text-[#18181b]">{`Z ${nights} ostatnich nocy`}</b>
            <span>{`${plPlural(withN, "noc", "noce", "nocy")} z odhaczonym nawykiem: średnio ${formatDuration(withMin)} h`}</span>
            <span>{`${plPlural(withoutN, "noc", "noce", "nocy")} bez niego: średnio ${formatDuration(withoutMin)} h`}</span>
            <span>Liczymy noce z wpisem snu; nawyk liczy się, gdy był odhaczony tego wieczoru.</span>
          </PopoverContent>
        </Popover>
      </div>
    </section>
  );
}
