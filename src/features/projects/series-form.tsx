"use client";

import { useEffect, useRef, useState } from "react";

import type { IsoDate } from "@/components/controls/calendar-math";
import { Input } from "@/components/ui/input";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { WEEKDAYS, WEEKDAYS_SHORT } from "@/features/calendar/pl";
import type { BusySlot } from "@/features/learn/course-model";
import { DIALOG_CHIP } from "@/features/learn/genres-dialog";
import { hhmm, parseHour } from "@/features/sport/model";
import { FERR, FLD, INPUT } from "@/features/sport/sport-dialog";
import { cn } from "@/lib/utils";
import { LABEL } from "./area-field";
import { seriesLabel, seriesLength, seriesText, seriesValid, suggestSeries } from "./blocks-model";
import type { ProjectsData, SeriesPlan } from "./model";
import { loadProjectBusy } from "./project-actions";
import { NO_DAYS, BAD_TIME } from "./schemas";

const DAYS_ID = "pj-blocks-days";
const TIME_ID = "pj-blocks-time";
const STEP =
  "grid size-[30px] cursor-pointer place-items-center border-0 bg-white p-0 text-[15px] text-[#3f3f46] outline-none hover:bg-black/[.04] focus-visible:shadow-focus-inset disabled:cursor-default disabled:text-muted-foreground";

// The time is text, because it is incomplete while being typed
const toFields = (p: SeriesPlan) => ({ days: p.days, time: hhmm(p.startMin) });

// saved: the series saved in the project, with the length from the calendar if it is there; it no longer follows the
// hours plan. projectId: the edit dialog, without clashes with its own block.
export function useSeries({ saved, enabled, planHours, today, projectId }: { saved: (SeriesPlan & { durationMin?: number }) | null; enabled: boolean; planHours: number; today: IsoDate; projectId?: string }) {
  const [on, setOn] = useState(enabled);
  const [hours, setHours] = useState(planHours);
  const [fields, setFields] = useState(() => toFields(saved ?? suggestSeries(planHours, [], today)));
  // null = the calendar has not answered yet or failed
  const [busy, setBusy] = useState<BusySlot[] | null>(null);
  const chosen = useRef(saved !== null);
  const shownHours = useRef(planHours);
  const requested = useRef(false);

  function load() {
    if (requested.current) return;
    requested.current = true;
    void loadProjectBusy(projectId)
      .catch(() => null)
      .then((result) => {
        // After an error the next switch-on tries again
        if (!result?.ok) return void (requested.current = false);
        setBusy(result.busy);
        if (!chosen.current) setFields(toFields(suggestSeries(shownHours.current, result.busy, today)));
      });
  }
  useEffect(() => {
    if (enabled) load();
    // Only when the dialog opens with the series switched on
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const startMin = parseHour(fields.time);
  const plan: SeriesPlan | null = startMin === null ? null : { days: fields.days, startMin };
  // A block moved close to midnight in the calendar does not block saving other fields
  const unchanged =
    saved !== null && plan !== null && seriesLabel(saved) === seriesLabel(plan) && seriesLength(planHours, saved.days.length) === seriesLength(hours, plan.days.length);
  return {
    on,
    hours,
    ...fields,
    plan,
    busy,
    // An untouched block has the length from the calendar, a changed one gets it from the plan
    durationMin: unchanged ? saved.durationMin : undefined,
    // for the save; with errors the dialog does not save anyway
    value: on ? plan : null,
    errors: { days: on && fields.days.length === 0, time: on && !unchanged && (plan === null || !seriesValid(plan, hours).time) },
    toggle(v: boolean) {
      setOn(v);
      if (v) load();
    },
    setHours(h: number) {
      shownHours.current = h;
      setHours(h);
      if (!chosen.current) setFields(toFields(suggestSeries(h, busy ?? [], today)));
    },
    set(v: Partial<typeof fields>) {
      chosen.current = true;
      setFields({ ...fields, ...v });
    },
    focusError() {
      if (fields.days.length === 0) document.getElementById(DAYS_ID)?.querySelector("button")?.focus();
      else document.getElementById(TIME_ID)?.focus();
    },
  };
}
export type Series = ReturnType<typeof useSeries>;

export function HoursStepper({ series }: { series: Series }) {
  return (
    <span role="group" aria-label="Godzin w tygodniu" className="inline-flex flex-none items-center self-start overflow-hidden rounded-md border border-black/10 bg-white shadow-xs">
      <button type="button" aria-label="Mniej godzin w tygodniu" disabled={series.hours <= 1} onClick={() => series.setHours(series.hours - 1)} className={STEP}>
        −
      </button>
      <span aria-live="polite" className="grid h-[30px] min-w-12 place-items-center border-x border-black/10 font-mono text-xs tabular-nums">
        {`${series.hours} h`}
      </span>
      <button type="button" aria-label="Więcej godzin w tygodniu" disabled={series.hours >= 40} onClick={() => series.setHours(series.hours + 1)} className={STEP}>
        +
      </button>
    </span>
  );
}

export function SeriesForm({
  series,
  tried,
  active,
  start,
  due,
  data,
}: {
  series: Series;
  tried: boolean;
  // Status "W toku": the blocks start right away
  active: boolean;
  start: IsoDate | null;
  due: IsoDate | null;
  data: ProjectsData;
}) {
  const seriesInfo = series.plan && seriesText(series.plan, series.hours, { active, from: start, due, today: data.today, nowMin: data.nowMin, busy: series.busy, durationMin: series.durationMin });
  const noDays = tried && series.errors.days;
  const badTime = tried && series.errors.time;

  return (
    <div className="flex flex-none flex-col gap-3 rounded-[8px] border border-black/[.07] p-3.5">
      <div className="flex flex-wrap gap-4">
        <div className={FLD}>
          <span className={LABEL}>Dni</span>
          <ToggleGroup
            id={DAYS_ID}
            type="multiple"
            aria-label="Dni tygodnia"
            aria-describedby={noDays ? `${DAYS_ID}-error` : undefined}
            value={series.days.map(String)}
            onValueChange={(v) => series.set({ days: v.map(Number).sort((a, b) => a - b) })}
            spacing={1.5}
          >
            {(data.weekStart === "sun" ? [7, 1, 2, 3, 4, 5, 6] : [1, 2, 3, 4, 5, 6, 7]).map((d) => (
              <ToggleGroupItem key={d} value={String(d)} aria-label={WEEKDAYS[d].toLowerCase()} className={cn(DIALOG_CHIP, "w-10 px-0")}>
                {WEEKDAYS_SHORT[d][0].toUpperCase() + WEEKDAYS_SHORT[d].slice(1)}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        </div>
        <div className={FLD}>
          <label htmlFor={TIME_ID} className={LABEL}>
            Godzina
          </label>
          <Input
            id={TIME_ID}
            aria-label="Godzina bloków"
            placeholder="gg:mm"
            maxLength={5}
            autoComplete="off"
            value={series.time}
            aria-invalid={badTime}
            aria-describedby={badTime ? `${TIME_ID}-error` : undefined}
            onChange={(e) => series.set({ time: e.target.value })}
            className={cn(INPUT, "w-[84px] font-sans")}
          />
        </div>
      </div>
      {noDays && (
        <span id={`${DAYS_ID}-error`} role="alert" className={FERR}>
          {NO_DAYS}
        </span>
      )}
      {badTime && (
        <span id={`${TIME_ID}-error`} role="alert" className={FERR}>
          {BAD_TIME}
        </span>
      )}
      {seriesInfo?.sum && (
        <div aria-live="polite" className="flex flex-col gap-3">
          <div className="flex flex-col gap-1">
            <p className="m-0 text-[13px] leading-5 font-medium">{seriesInfo.sum}</p>
            <p className="m-0 text-xs leading-4 text-[#52525b]">{seriesInfo.when}</p>
          </div>
          {seriesInfo.warn && <p className="m-0 text-xs leading-[18px] text-[#7a5a06]">{seriesInfo.warn}</p>}
        </div>
      )}
    </div>
  );
}
