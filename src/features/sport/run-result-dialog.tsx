"use client";

import { useState } from "react";

import { StepDialog } from "@/components/step-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { addDays } from "@/features/calendar/view-range";
import { CHIP } from "@/features/today/move-dialog";
import { cn } from "@/lib/utils";
import type { ActionResult } from "@/lib/action-result";
import { saveRun } from "./actions";
import { runKcal } from "./kcal";
import type { SportData } from "./load-sport";
import {
  DISTANCE_ERROR,
  FEELINGS,
  formatDuration,
  formatKm,
  formatPace,
  hhmm,
  isRunKm,
  parseDuration,
  parseHour,
  parseKm,
  weekStats,
  type Feeling,
  type SportItem,
} from "./model";
import { weekStartOf } from "./overview-model";
import { undoSession } from "./session-actions";
import { DateField, FERR, FLD, LBL, INPUT, useSave, useUndoToast } from "./sport-dialog";
import { HowFields, INPUT_UNIT, WeekAfter, MUTED_BUTTON } from "./steps";
import { shortDay, formatNumber } from "./week-model";

const ROW = "grid grid-cols-[90px_110px_1fr] items-center gap-3 border-t border-[#f4f4f5] px-3 py-2 first:border-t-0";
const toText = (n: number) => String(n).replace(".", ",");

// The run goes back to the plan `item`, and then gets the exact schedule and skip from before the result
export async function undoRunResult(item: SportItem): Promise<ActionResult> {
  const id = item.sessionId ?? "";
  const result = await saveRun({
    id,
    kind: item.runKind ?? "easy",
    date: item.date,
    start: hhmm(item.startMin),
    distanceKm: item.distanceKm,
    durationS: null,
    difficulty: item.difficulty,
    note: item.note ?? "",
    showInCalendar: item.showInCalendar,
    plannedMin: item.endLocal !== null ? item.durationMin : null,
    feeling: item.feeling,
  });
  if (!result.ok) return result;
  return undoSession(id, {
    startLocal: item.startLocal ?? `${item.date}T${hhmm(item.startMin)}:00`,
    endLocal: item.endLocal,
    showInCalendar: item.showInCalendar,
    skippedAt: item.skippedAt ?? null,
    skipReason: item.skipReason,
  });
}

export function RunResultDialog({
  item,
  mode,
  data,
  flush,
  onSaved,
  onClose,
}: {
  item: SportItem;
  mode: "save" | "done";
  data: SportData;
  // Deferred deletions go before the save; false = they failed (the message was already shown)
  flush?: () => Promise<boolean>;
  // After a successful save (before onClose)
  onSaved?: () => void;
  onClose: () => void;
}) {
  const { profile } = data;
  const planKm = item.distanceKm;
  // An older plan without an end has no duration or pace
  const planS = item.endLocal !== null ? item.durationMin * 60 : null;
  const planPace = planKm && planS ? planS / planKm : null;

  // A result before the planned day is a run done on another day, by default today
  const isEarly = item.date > data.today;
  const [day, setDay] = useState(isEarly ? data.today : item.date);
  const [start, setStart] = useState(hhmm(item.startMin));
  const startMin = parseHour(start);

  const [step, setStep] = useState(1);
  const [distance, setDistance] = useState(planKm !== null ? toText(planKm) : "");
  const [duration, setDuration] = useState(planS !== null ? formatDuration(planS) : "");
  const [difficulty, setDifficulty] = useState<number | null>(null);
  const [feeling, setFeeling] = useState<Feeling | null>(item.feeling);
  const [note, setNote] = useState(item.note ?? "");
  const [tried, setTried] = useState(false);
  const [error, setError] = useState("");
  const { pending, save: send } = useSave(flush);
  const undoToast = useUndoToast();

  const km = parseKm(distance);
  const seconds = parseDuration(duration);
  // An unchanged planned distance passes also outside the dialog range
  const validKm = isRunKm(km) || (km !== null && km === planKm) ? km : null;
  const badDistance = validKm === null && distance.trim() !== "";
  const badDuration = !seconds && duration.trim() !== "";
  const fieldsError = badDistance ? DISTANCE_ERROR : badDuration ? "Czas wpisz jako mm:ss albo g:mm:ss, np. 57:20." : startMin === null ? "Godzina startu jako gg:mm, np. 07:30." : "";
  const runResult = validKm && seconds ? { km: validKm, s: seconds, pace: seconds / validKm } : null;
  const difference = runResult && planPace !== null ? Math.round(runResult.pace - planPace) : null;

  const kcal = runResult && runKcal(runResult.km, profile.weightKg);
  const thisWeek = weekStartOf(data.today, profile.weekStart);
  const weekKm = weekStartOf(day, profile.weekStart) === thisWeek ? weekStats(data.items, thisWeek).km + (runResult?.km ?? 0) : null;

  function shorten() {
    const fullKm = planKm ?? km;
    if (!fullKm) return;
    setDistance(toText(Math.round(fullKm * 80) / 100));
    // The planned duration gets shorter together with the route; one typed by the user stays
    if (planS !== null && seconds === planS) setDuration(formatDuration(Math.round(planS * 0.8)));
  }

  const canContinue = runResult !== null && startMin !== null;

  async function save() {
    setTried(true);
    const id = item.sessionId;
    if (!runResult || startMin === null || !id || difficulty === null) return;
    setError("");
    const result = await send(() =>
      saveRun({
        id,
        kind: item.runKind ?? "easy",
        date: day,
        start: hhmm(startMin),
        distanceKm: runResult.km,
        durationS: runResult.s,
        difficulty,
        note,
        showInCalendar: item.showInCalendar,
        plannedMin: null,
        feeling,
      }),
    );
    if (!result) return;
    if (!result.ok) return setError(result.message);
    undoToast(
      `${mode === "done" ? `Zrobione: ${item.title}` : "Zapisano bieg"} · ${formatNumber(runResult.km)} km · ${formatPace(runResult.pace)} /km`,
      () => undoRunResult(item),
    );
    onSaved?.();
    onClose();
  }

  return (
    <StepDialog
      kick={mode === "done" ? "oznacz jako zrobiony" : "zapisz wynik"}
      step={step}
      of={2}
      title={step === 1 ? "Jaki wynik?" : "Jak było?"}
      sub={step === 1 ? `${item.title} · plan: ${shortDay(item.date)}, ${hhmm(item.startMin)}${planPace !== null ? `, tempo ${formatPace(planPace)}` : ""}` : undefined}
      crumbs={step === 2 && runResult ? [`${formatNumber(runResult.km)} km · ${formatDuration(runResult.s)}`] : []}
      error={error}
      pending={pending}
      onStep={(n) => {
        setStep(n);
        setError("");
      }}
      onClose={onClose}
      actions={
        step === 1 ? (
          <Button className={cn("px-4", MUTED_BUTTON)} aria-disabled={!canContinue} onClick={() => canContinue && setStep(2)}>
            Dalej
          </Button>
        ) : (
          <Button className={cn("px-4", MUTED_BUTTON)} aria-disabled={difficulty === null} disabled={pending} onClick={() => void save()}>
            {mode === "done" ? "Oznacz jako zrobiony" : "Zapisz wynik"}
          </Button>
        )
      }
    >
      {step === 1 ? (
        <>
          {isEarly && (
            <div className="flex flex-none gap-2.5">
              <div className={FLD}>
                <span className={LBL}>Data</span>
                <DateField
                  value={day}
                  onChange={setDay}
                  today={data.today}
                  weekStart={profile.weekStart}
                  max={data.today}
                  shortcuts={[
                    { label: "Dziś", date: data.today },
                    { label: "Wczoraj", date: addDays(data.today, -1) },
                  ]}
                />
              </div>
              <label className={cn(FLD, "w-[116px]")}>
                <span className={LBL}>Start</span>
                <Input className={INPUT} placeholder="gg:mm" autoComplete="off" value={start} aria-invalid={startMin === null} onChange={(e) => setStart(e.target.value)} />
              </label>
            </div>
          )}
          <div role="table" aria-label="Plan i wynik" className="flex flex-none flex-col overflow-hidden rounded-[12px] border border-[#f0f0f2]">
            <div role="row" className={cn(ROW, "bg-[#fafafa] text-xs leading-4 font-medium text-muted-foreground")}>
              <span role="columnheader" />
              <span role="columnheader">Plan</span>
              <span role="columnheader">Wynik</span>
            </div>
            <div role="row" className={ROW}>
              <span role="rowheader" className={LBL}>Dystans</span>
              <span role="cell" className="font-mono text-muted-foreground tabular-nums">{planKm !== null ? `${formatKm(planKm)} km` : "—"}</span>
              <span role="cell" className="relative block">
                <Input
                  className={cn(INPUT, "pr-9")}
                  inputMode="decimal"
                  autoComplete="off"
                  aria-label="Dystans w kilometrach"
                  value={distance}
                  aria-invalid={badDistance}
                  onChange={(e) => setDistance(e.target.value)}
                />
                <i aria-hidden="true" className={INPUT_UNIT}>
                  km
                </i>
              </span>
            </div>
            <div role="row" className={ROW}>
              <span role="rowheader" className={LBL}>Czas</span>
              <span role="cell" className="font-mono text-muted-foreground tabular-nums">{planS !== null ? formatDuration(planS) : "—"}</span>
              <span role="cell">
                <Input className={INPUT} autoComplete="off" aria-label="Czas biegu" placeholder="mm:ss" value={duration} aria-invalid={badDuration} onChange={(e) => setDuration(e.target.value)} />
              </span>
            </div>
            <div role="row" className={cn(ROW, "min-h-[51px]")}>
              <span role="rowheader" className={LBL}>Tempo</span>
              <span role="cell" className="font-mono text-muted-foreground tabular-nums">{planPace !== null ? `${formatPace(planPace)} /km` : "—"}</span>
              <span role="cell" className="flex items-center gap-2">
                <b className="font-mono text-[15px] font-semibold tabular-nums">{runResult ? `${formatPace(runResult.pace)} /km` : "—"}</b>
                {difference !== null && (
                  <span
                    className={cn(
                      "inline-flex h-5 items-center rounded-[6px] px-1.5 text-xs font-medium",
                      difference === 0 ? "bg-[#fdf6dc] text-[#7a5a06]" : difference < 0 ? "bg-[#ecf5ee] text-[#2f5239]" : "bg-[#fdecec] text-[#b42318]",
                    )}
                  >
                    {difference === 0 ? "jak w planie" : difference < 0 ? `szybciej o ${-difference} s` : `wolniej o ${difference} s`}
                  </span>
                )}
              </span>
            </div>
          </div>
          {fieldsError && (
            <p role="alert" className={FERR}>
              {fieldsError}
            </p>
          )}
          <div className="flex flex-none flex-wrap gap-1.5">
            {planKm !== null && (
              <Button
                variant="outline"
                className={CHIP}
                onClick={() => {
                  setDistance(toText(planKm));
                  if (planS !== null) setDuration(formatDuration(planS));
                }}
              >
                Zgodnie z planem
              </Button>
            )}
            <Button variant="outline" className={CHIP} onClick={shorten}>
              Krótsza trasa
            </Button>
          </div>
        </>
      ) : (
        <HowFields
          difficulty={difficulty}
          onDifficulty={setDifficulty}
          missing={tried}
          note={note}
          onNote={setNote}
          placeholder="trasa, pogoda, co poszło dobrze"
          footer={
            <WeekAfter
              km={weekKm}
              goal={profile.kmGoalOn && profile.weeklyKmGoal > 0 ? profile.weeklyKmGoal : null}
              kcal={kcal !== null ? `≈ ${kcal} kcal` : ""}
            />
          }
        >
          <span className={cn(LBL, "mt-2")}>Samopoczucie</span>
          <ToggleGroup
            type="single"
            aria-label="Samopoczucie"
            value={feeling ?? ""}
            // A second click clears it
            onValueChange={(v) => setFeeling((v || null) as Feeling | null)}
            spacing={1.5}
            className="flex-none flex-wrap"
          >
            {(Object.keys(FEELINGS) as Feeling[]).map((f) => (
              <ToggleGroupItem key={f} value={f} className={CHIP}>
                {FEELINGS[f]}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        </HowFields>
      )}
    </StepDialog>
  );
}
