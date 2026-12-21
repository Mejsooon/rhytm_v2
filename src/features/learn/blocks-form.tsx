"use client";

import { formatDatePl, type IsoDate } from "@/components/controls/calendar-math";
import { Input } from "@/components/ui/input";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { WEEKDAYS, WEEKDAYS_SHORT } from "@/features/calendar/pl";
import { hhmm, parseHour } from "@/features/sport/model";
import { FERR, FLD, INPUT, LBL_12 as LABEL } from "@/features/sport/sport-dialog";
import { formatClockTime } from "@/lib/time/timezones";
import { cn } from "@/lib/utils";
import { firstPlanDay, planHits, planLabel, type BusySlot } from "./course-model";
import { DIALOG_CHIP } from "./genres-dialog";
import type { BlockPlan, LearnData } from "./model";
import { BLOCK_MINUTES } from "./schemas";

// Text, because the time is incomplete while typing
export type BlocksValue = { days: number[]; time: string; durationMin: number };
export const DAYS_ID = "blocks-days";
export const TIME_ID = "blocks-time";

export const blocksValue = (p: BlockPlan): BlocksValue => ({ days: p.days, time: hhmm(p.startMin), durationMin: p.durationMin });

const validTime = (v: BlocksValue) => {
  const start = parseHour(v.time);
  return start !== null && start + v.durationMin <= 1440;
};
// null = no days, a bad time or a block that crosses midnight
export const blocksPlan = (v: BlocksValue): BlockPlan | null =>
  v.days.length > 0 && validTime(v) ? { days: v.days, startMin: parseHour(v.time)!, durationMin: v.durationMin } : null;

const capitalize = (s: string) => s[0].toUpperCase() + s.slice(1);

export function BlocksForm({
  value,
  onChange,
  busy,
  tried,
  today,
  nowMin,
  clock,
  weekStart,
  starts,
}: {
  value: BlocksValue;
  onChange: (v: BlocksValue) => void;
  // null = the Calendar has not answered yet or failed: no "free" label and no warnings
  busy: BusySlot[] | null;
  tried: boolean;
  today: IsoDate;
  nowMin: number;
  clock: LearnData["clock"];
  weekStart: LearnData["weekStart"];
  // later: a planned course, the blocks appear when it starts
  starts: "now" | "later";
}) {
  const plan = blocksPlan(value);
  const hits = plan && busy ? planHits(plan, busy, today) : [];
  const time = (min: number) => formatClockTime(Math.floor(min / 60) % 24, min % 60, clock);
  const total = value.days.length * value.durationMin;
  const weekly = [total >= 60 && `${Math.floor(total / 60)} h`, total % 60 > 0 && `${total % 60} min`].filter(Boolean).join(" ");
  const noDays = tried && value.days.length === 0;
  const badTime = tried && !validTime(value);

  return (
    <div className="flex flex-none flex-col gap-3 rounded-[8px] border border-black/[.07] p-3.5">
      <div className={FLD}>
        <span className={LABEL}>Dni</span>
        <ToggleGroup
          id={DAYS_ID}
          type="multiple"
          aria-label="Dni tygodnia"
          aria-describedby={noDays ? `${DAYS_ID}-error` : undefined}
          value={value.days.map(String)}
          onValueChange={(v) => onChange({ ...value, days: v.map(Number).sort((a, b) => a - b) })}
          spacing={1.5}
        >
          {(weekStart === "sun" ? [7, 1, 2, 3, 4, 5, 6] : [1, 2, 3, 4, 5, 6, 7]).map((d) => (
            <ToggleGroupItem key={d} value={String(d)} aria-label={WEEKDAYS[d].toLowerCase()} className={cn(DIALOG_CHIP, "w-10 px-0")}>
              {capitalize(WEEKDAYS_SHORT[d])}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
        {noDays && (
          <span id={`${DAYS_ID}-error`} role="alert" className={FERR}>
            Wybierz przynajmniej jeden dzień.
          </span>
        )}
      </div>

      <div className="flex flex-wrap gap-4">
        <div className={FLD}>
          <label htmlFor={TIME_ID} className={LABEL}>
            Godzina
          </label>
          <Input
            id={TIME_ID}
            placeholder="gg:mm"
            maxLength={5}
            autoComplete="off"
            value={value.time}
            aria-invalid={badTime}
            aria-describedby={badTime ? `${TIME_ID}-error` : undefined}
            onChange={(e) => onChange({ ...value, time: e.target.value })}
            className={cn(INPUT, "w-[84px] font-sans")}
          />
        </div>
        <div className={FLD}>
          <span className={LABEL}>Długość</span>
          <ToggleGroup
            type="single"
            aria-label="Długość bloku"
            value={String(value.durationMin)}
            onValueChange={(v) => v && onChange({ ...value, durationMin: Number(v) })}
            spacing={1.5}
            className="flex-wrap"
          >
            {BLOCK_MINUTES.map((n) => (
              <ToggleGroupItem key={n} value={String(n)} className={DIALOG_CHIP}>
                {`${n} min`}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        </div>
      </div>
      {badTime && (
        <span id={`${TIME_ID}-error`} role="alert" className={FERR}>
          Wpisz godzinę jako gg:mm. Blok musi skończyć się przed północą.
        </span>
      )}

      {plan && (
        <div aria-live="polite" className="flex flex-col gap-3">
          <p className="m-0 text-[13px] leading-5 font-medium">
            {`${capitalize(planLabel(plan, clock))}–${time(plan.startMin + plan.durationMin)} · ${weekly} tygodniowo · ${
              starts === "now" ? `od ${formatDatePl(firstPlanDay(plan, today, nowMin)).slice(0, 5)}` : "od startu kursu"
            }`}
          </p>
          {hits.length > 0 && (
            <p className="m-0 text-xs leading-[18px] text-[#7a5a06]">
              {`${hits.map((h) => `${capitalize(WEEKDAYS_SHORT[h.day])} ${time(plan.startMin)} zajmuje „${h.title}”.`).join(" ")} Możesz zapisać mimo to.`}
            </p>
          )}
          {busy && hits.length === 0 && <p className="m-0 text-xs leading-4 text-[#52525b]">Ten termin jest wolny w najbliższych 2 tygodniach.</p>}
        </div>
      )}
    </div>
  );
}
