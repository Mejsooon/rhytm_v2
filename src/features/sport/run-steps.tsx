"use client";

import { useState } from "react";

import { StepDialog } from "@/components/step-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { TooltipProvider } from "@/components/ui/tooltip";
import { addDays } from "@/features/calendar/view-range";
import { cn } from "@/lib/utils";
import { saveRun } from "./actions";
import { runKcal } from "./kcal";
import type { SportProfile } from "./load-sport";
import { DISTANCE_ERROR, formatDuration, formatPace, hhmm, isRunKm, parseDuration, parseHour, parseKm, type IsoDate, type RunKind, type SportItem } from "./model";
import { KINDS, PaceBadge } from "./run-dialog";
import { deleteItems } from "./session-actions";
import { FERR, FLD, LBL_12 as LBL, INPUT, useSave, useUndoToast } from "./sport-dialog";
import type { PlanPrefill } from "./sport-week";
import { DayPicker, HowFields, TILE_ROW, INPUT_UNIT, WeekAfter, MUTED_BUTTON } from "./steps";
import { shortDay, formatNumber } from "./week-model";

export function RunSteps({
  date,
  start,
  today,
  profile,
  items,
  week,
  avgPaceS,
  flush,
  onPlan,
  onSaved,
  onClose,
}: {
  // Day and time from the button or the address, today at the latest
  date: IsoDate;
  start: string;
  today: IsoDate;
  profile: SportProfile;
  // Dots at days that already have something saved
  items: SportItem[];
  // This week after saving: its start, current km and goal (null = no km goal)
  week: { from: IsoDate; km: number; goal: number | null };
  // Average pace (s/km) of recent runs for the badge at the pace
  avgPaceS: number | null;
  // Deferred deletions go before the save; false = they failed (the message was already shown)
  flush?: () => Promise<boolean>;
  onPlan: (prefill: PlanPrefill) => void;
  // After a successful save (before onClose)
  onSaved?: () => void;
  onClose: () => void;
}) {
  const [step, setStep] = useState(1);
  const [kind, setKind] = useState<RunKind>("easy");
  const [distance, setDistance] = useState("");
  const [duration, setDuration] = useState("");
  const [day, setDay] = useState<IsoDate>(date);
  const [time, setTime] = useState(start);
  const [difficulty, setDifficulty] = useState<number | null>(null);
  const [note, setNote] = useState("");
  const [tried, setTried] = useState(false);
  const [error, setError] = useState("");
  const { pending, save: send } = useSave(flush);
  const undoToast = useUndoToast();

  const km = parseKm(distance);
  const seconds = parseDuration(duration);
  const badDistance = distance.trim() !== "" && !isRunKm(km);
  const badDuration = duration.trim() !== "" && !seconds;
  const runResult = isRunKm(km) && seconds ? { km, s: seconds, pace: seconds / km } : null;
  const kcal = runResult && runKcal(runResult.km, profile.weightKg);
  const startMin = parseHour(time);
  const inWeek = day >= week.from && day <= addDays(week.from, 6);

  async function save() {
    setTried(true);
    if (!runResult || startMin === null || difficulty === null) return;
    setError("");
    const result = await send(() =>
      saveRun({
        kind,
        date: day,
        start: hhmm(startMin),
        distanceKm: runResult.km,
        durationS: runResult.s,
        difficulty,
        note,
        showInCalendar: true,
        plannedMin: null,
        feeling: null,
      }),
    );
    if (!result) return;
    if (!result.ok) return setError(result.message);
    const { id } = result;
    undoToast(`Zapisano bieg ${formatNumber(runResult.km)} km · ${formatPace(runResult.pace)} /km`, id ? () => deleteItems({ sessionIds: [id], occurrences: [] }) : undefined);
    onSaved?.();
    onClose();
  }

  const canContinue = step === 1 ? runResult !== null : startMin !== null;
  return (
    <StepDialog
      kick="zapisz bieg"
      step={step}
      of={3}
      title={step === 1 ? "Jaki bieg?" : step === 2 ? "Kiedy?" : "Jak było?"}
      crumbs={[
        `${KINDS.find(([k]) => k === kind)![1]}, ${km === null ? "—" : formatNumber(km)} km · ${seconds ? formatDuration(seconds) : "—"}`,
        `${shortDay(day)}, ${time}`,
      ].slice(0, step - 1)}
      error={error}
      pending={pending}
      onStep={(n) => {
        setStep(n);
        setError("");
      }}
      onClose={onClose}
      actions={
        step < 3 ? (
          <Button className={cn("px-4", MUTED_BUTTON)} aria-disabled={!canContinue} onClick={() => canContinue && setStep(step + 1)}>
            Dalej
          </Button>
        ) : (
          <Button className={cn("px-4", MUTED_BUTTON)} aria-disabled={difficulty === null} disabled={pending} onClick={() => void save()}>
            Zapisz bieg
          </Button>
        )
      }
    >
      {step === 1 && (
        <>
          <ToggleGroup type="single" aria-label="Rodzaj biegu" value={kind} onValueChange={(v) => v && setKind(v as RunKind)} spacing={2} className="grid w-full flex-none grid-cols-5">
            {KINDS.map(([k, label]) => (
              <ToggleGroupItem key={k} value={k} className={cn(TILE_ROW, "justify-center px-1.5")}>
                <b>{label}</b>
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
          <div className="mt-2 grid flex-none grid-cols-2 gap-2.5">
            <label className={FLD}>
              <span className={LBL}>Dystans</span>
              <span className="relative block">
                <Input className={cn(INPUT, "pr-9")} inputMode="decimal" autoComplete="off" value={distance} aria-invalid={badDistance} onChange={(e) => setDistance(e.target.value)} />
                <i aria-hidden="true" className={INPUT_UNIT}>
                  km
                </i>
              </span>
            </label>
            <label className={FLD}>
              <span className={LBL}>Czas</span>
              <Input className={INPUT} placeholder="mm:ss" autoComplete="off" value={duration} aria-invalid={badDuration} onChange={(e) => setDuration(e.target.value)} />
            </label>
          </div>
          {(badDistance || badDuration) && (
            <p role="alert" className={FERR}>
              {badDuration ? "Czas wpisz jako mm:ss albo g:mm:ss, np. 45:52." : DISTANCE_ERROR}
            </p>
          )}
          {duration.trim() === "" && (
            <span className="text-[13px] text-muted-foreground">
              Nie masz jeszcze czasu?{" "}
              <button
                type="button"
                className="cursor-pointer rounded-[4px] font-medium text-[#2f5239] outline-none hover:underline focus-visible:shadow-focus"
                onClick={() => onPlan({ kind: "run", distanceText: isRunKm(km) ? distance.trim() : undefined, runKind: kind })}
              >
                Zaplanuj ten bieg
              </button>
            </span>
          )}
          <TooltipProvider>
            <div className="mt-1 flex flex-none gap-8 rounded-[8px] bg-[#fafaf8] px-3.5 py-3 [&_b]:font-mono [&_b]:text-lg [&_b]:leading-[26px] [&_b]:font-semibold [&_b]:tabular-nums [&_small]:text-[12.5px] [&_small]:text-muted-foreground [&>span]:flex [&>span]:flex-col">
              <span>
                <small>Tempo</small>
                <span className="inline-flex items-center gap-2">
                  <b data-testid="tempo">{runResult ? `${formatPace(runResult.pace)} /km` : "—"}</b>
                  {runResult && <PaceBadge paceS={runResult.pace} avgPaceS={avgPaceS} />}
                </span>
              </span>
              <span>
                <small>Kcal</small>
                <b data-testid="kcal">{kcal !== null ? `≈ ${kcal}` : "—"}</b>
              </span>
            </div>
          </TooltipProvider>
        </>
      )}
      {step === 2 && (
        <>
          <DayPicker value={day} onChange={setDay} today={today} weekStart={profile.weekStart} past items={items.filter((i) => !i.planned)} />
          <div className="flex flex-none flex-wrap items-end gap-2.5">
            <label className={cn(FLD, "w-[116px]")}>
              <span className={LBL}>Start</span>
              <Input className={INPUT} placeholder="gg:mm" autoComplete="off" value={time} aria-invalid={startMin === null} onChange={(e) => setTime(e.target.value)} />
            </label>
            {startMin !== null && runResult && (
              <span className="font-mono text-[13px] leading-9 text-muted-foreground tabular-nums">
                {`do ${hhmm((startMin + Math.round(runResult.s / 60)) % 1440)} · ${formatDuration(runResult.s)}`}
              </span>
            )}
          </div>
          {startMin === null && (
            <p role="alert" className={FERR}>
              Godzina startu jako gg:mm, np. 07:30.
            </p>
          )}
        </>
      )}
      {step === 3 && (
        <HowFields
          difficulty={difficulty}
          onDifficulty={setDifficulty}
          missing={tried}
          note={note}
          onNote={setNote}
          placeholder="trasa, pogoda, co poszło dobrze"
          footer={<WeekAfter km={inWeek ? week.km + (runResult?.km ?? 0) : null} goal={week.goal} kcal={kcal !== null ? `≈ ${kcal} kcal` : ""} />}
        />
      )}
    </StepDialog>
  );
}
