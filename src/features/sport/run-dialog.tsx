"use client";

import { useState } from "react";

import { ChangeBadge } from "@/components/change-badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { TooltipProvider } from "@/components/ui/tooltip";
import { addDays } from "@/features/calendar/view-range";
import { CHIP } from "@/features/today/move-dialog";
import { cn } from "@/lib/utils";
import { saveRun, type RunInput } from "./actions";
import { runKcal } from "./kcal";
import type { SportProfile } from "./load-sport";
import {
  FUTURE_ERROR,
  formatDuration,
  formatPace,
  parseKm,
  runFormInput,
  type IsoDate,
  type RunKind,
  type SportItem,
} from "./model";
import { undoRunResult } from "./run-result-dialog";
import {
  DateField,
  FERR,
  FLD,
  LBL_12 as LBL,
  INPUT,
  RpeScale,
  SportDialog,
  difficultyText,
  useSave,
  useUndoToast,
} from "./sport-dialog";
import { formatNumber } from "./week-model";

// Order and labels of the chips from the mockup; the session title in the database is the full label of the kind
export const KINDS: [RunKind, string][] = [
  ["easy", "Spokojny"],
  ["long", "Długi"],
  ["intervals", "Interwały"],
  ["tempo", "Tempo"],
  ["race", "Zawody"],
];

// Faster or slower than average (needs TooltipProvider)
export function PaceBadge({ paceS, avgPaceS }: { paceS: number; avgPaceS: number | null }) {
  if (avgPaceS === null) return null;
  const difference = Math.round(paceS - avgPaceS);
  return (
    <ChangeBadge
      side="top"
      tri={{
        dir: difference < 0 ? "up" : difference > 0 ? "dn" : "eq",
        h: difference < 0 ? `Szybciej o ${-difference} s/km` : difference > 0 ? `Wolniej o ${difference} s/km` : "Tak jak średnio",
        d: `${difference === 0 ? "Twoje średnie tempo to" : "niż Twoje średnie tempo"} ${formatPace(avgPaceS)} /km z ostatnich biegów`,
      }}
    />
  );
}

export function RunDialog({
  item,
  result = false,
  date,
  start,
  today,
  profile,
  week = null,
  avgPaceS = null,
  flush,
  onSaved,
  onClose,
}: {
  item: SportItem;
  // Result of a plan with a future date: the duration is required, because an empty one would move the plan to today
  result?: boolean;
  date: IsoDate;
  start: string;
  today: IsoDate;
  profile: SportProfile;
  // Week after saving: its start, current km and goal (null = no km goal)
  week?: { from: IsoDate; km: number; goal: number | null } | null;
  // Average pace (s/km) of recent runs for the badge at the pace
  avgPaceS?: number | null;
  // Deferred deletions go before the save; false = they failed (the message was already shown)
  flush?: () => Promise<boolean>;
  // After a successful save (before onClose)
  onSaved?: () => void;
  onClose: () => void;
}) {
  const [kind, setKind] = useState<RunKind>(item.runKind ?? "easy");
  const [day, setDay] = useState<IsoDate>(date);
  const [time, setTime] = useState(start);
  const [distance, setDistance] = useState(item.distanceKm !== null ? String(item.distanceKm).replace(".", ",") : "");
  const [duration, setDuration] = useState(item.durationS !== null ? formatDuration(item.durationS) : "");
  const [difficulty, setDifficulty] = useState<number | null>(item.difficulty);
  const [note, setNote] = useState(item.note ?? "");
  // A missing distance shows only after an attempt to save
  const [tried, setTried] = useState(false);
  const [serverError, setServerError] = useState<{ field?: keyof RunInput; message: string } | null>(null);
  const { pending, save: send } = useSave(flush);
  const undoToast = useUndoToast();

  const noDuration = duration.trim() === "" && !result;
  const km = parseKm(distance);
  // The block length of a plan changes together with the distance (like "Wydłuż"), so the planned pace stays
  const planMin =
    item.planned && item.endLocal !== null
      ? Math.max(1, Math.round(item.durationMin * (item.distanceKm && km ? km / item.distanceKm : 1)))
      : null;
  const form = runFormInput({
    id: item.sessionId,
    kind,
    date: day,
    start: time,
    distanceText: distance,
    durationText: duration,
    difficulty: noDuration ? item.difficulty : difficulty,
    note,
    showInCalendar: item.showInCalendar,
    plannedMin: planMin,
    feeling: item.feeling,
    savedKm: item.distanceKm,
  });
  const errors: Partial<Record<keyof RunInput, string>> = form.ok ? {} : { ...form.errors };
  if (!tried && distance.trim() === "") delete errors.distanceKm;
  if (tried && result && duration.trim() === "") errors.durationS = "Wpisz czas biegu.";
  // The plan is becoming a completed run, which cannot be saved without a rating
  const noRating = item.planned && !noDuration && difficulty === null;
  const showNoRating = tried && noRating && form.ok && form.input.durationS !== null;
  if (!noDuration && day > today) errors.date = FUTURE_ERROR;
  if (serverError?.field) errors[serverError.field] = serverError.message;
  // A server error without a place of its own in the dialog goes to the footer
  const footerError =
    serverError && !(serverError.field && ["date", "start", "durationS", "distanceKm", "note", ...(noDuration ? [] : ["difficulty"])].includes(serverError.field))
      ? serverError.message
      : "";
  const fieldsError = [errors.date, errors.start, errors.durationS, errors.distanceKm].filter(Boolean).join(" ");

  const runResult = form.ok && form.input.durationS !== null && form.input.distanceKm !== null
    ? { km: form.input.distanceKm, s: form.input.durationS }
    : null;
  const paceS = runResult && runResult.s / runResult.km;
  // Completed run: the saved kcal, and after a change of distance the formula with the weight on the day of the run
  // (the save counts the same way)
  const weightKg = (item.planned ? null : item.weightKg) ?? profile.weightKg;
  const kcal = runResult && (!item.planned && runResult.km === item.distanceKm && item.kcal !== null ? item.kcal : runKcal(runResult.km, weightKg));

  // Week after saving: without the edited run, only when the chosen day is in this week
  const inWeek = (d: IsoDate) => week !== null && d >= week.from && d <= addDays(week.from, 6);
  const weekKm =
    week !== null && inWeek(day)
      ? week.km - (!item.planned && inWeek(item.date) ? (item.distanceKm ?? 0) : 0) + (runResult?.km ?? 0)
      : null;

  async function save() {
    setTried(true);
    if (!form.ok || (!noDuration && day > today) || (result && !runResult) || noRating) return;
    setServerError(null);
    const response = await send(() => saveRun(form.input));
    if (!response) return;
    if (!response.ok) return setServerError(response);
    const kmText = km !== null ? ` ${formatNumber(km)} km` : "";
    undoToast(
      runResult ? `Zapisano bieg${kmText} · ${formatPace(runResult.s / runResult.km)} /km` : `Zaplanowano bieg${kmText}`,
      // A result entered in a plan goes back to the plan; an edited run has no undo, because the save has overwritten
      // the previous values
      item.planned && runResult ? () => undoRunResult(item) : undefined,
    );
    onSaved?.();
    onClose();
  }

  return (
    <SportDialog
      title="Edytuj bieg"
      onClose={onClose}
      pending={pending}
      info={
        footerError ? (
          <p role="alert" className={cn(FERR, "mr-auto")}>
            {footerError}
          </p>
        ) : (
          noDuration && <span className="mr-auto text-xs text-muted-foreground">Bez czasu bieg zostanie zaplanowany.</span>
        )
      }
      actions={
        <Button className="px-4" disabled={pending} onClick={() => void save()}>
          {item.planned && !noDuration ? "Zapisz bieg" : "Zapisz zmiany"}
        </Button>
      }
    >
      <span className={LBL}>Rodzaj biegu</span>
      <ToggleGroup
        type="single"
        aria-label="Rodzaj biegu"
        value={kind}
        onValueChange={(v) => v && setKind(v as RunKind)}
        spacing={1.5}
        className="flex-wrap"
      >
        {KINDS.map(([k, label]) => (
          <ToggleGroupItem key={k} value={k} className={CHIP}>
            {label}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>

      <div className="mt-1.5 grid grid-cols-[1.3fr_.8fr_1fr_1fr] gap-2.5">
        <div className={FLD}>
          <span className={LBL}>Data</span>
          <DateField
            value={day}
            invalid={Boolean(errors.date)}
            onChange={(d) => {
              setDay(d);
              setServerError(null);
            }}
            today={today}
            weekStart={profile.weekStart}
            shortcuts={[
              { label: "Dziś", date: today },
              { label: "Wczoraj", date: addDays(today, -1) },
            ]}
          />
        </div>
        <label className={FLD}>
          <span className={LBL}>Start</span>
          <Input
            className={INPUT}
            placeholder="gg:mm"
            autoComplete="off"
            value={time}
            aria-invalid={Boolean(errors.start)}
            onChange={(e) => {
              setTime(e.target.value);
              setServerError(null);
            }}
          />
        </label>
        <label className={FLD}>
          <span className={LBL}>Dystans</span>
          <span className="relative block">
            <Input
              className={cn(INPUT, "pr-9")}
              inputMode="decimal"
              autoComplete="off"
              value={distance}
              aria-invalid={Boolean(errors.distanceKm)}
              onChange={(e) => {
                setDistance(e.target.value);
                setServerError(null);
              }}
            />
            <i aria-hidden="true" className="pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 text-xs text-muted-foreground not-italic">
              km
            </i>
          </span>
        </label>
        <label className={FLD}>
          <span className={LBL}>Czas</span>
          <Input
            className={INPUT}
            placeholder="g:mm:ss"
            autoComplete="off"
            value={duration}
            aria-invalid={Boolean(errors.durationS)}
            onChange={(e) => {
              setDuration(e.target.value);
              setServerError(null);
            }}
          />
        </label>
      </div>
      {fieldsError && (
        <p role="alert" className={FERR}>
          {fieldsError}
        </p>
      )}

      <TooltipProvider>
        <div className="mt-1.5 grid flex-none grid-cols-3 divide-x divide-[#f0f0f2] rounded-[12px] border border-[#f0f0f2] bg-[#fafafa] [&>div]:flex [&>div]:flex-col [&>div]:gap-0.5 [&>div]:px-3 [&>div]:py-2.5">
          <div>
            <span className="text-xs text-muted-foreground">Tempo</span>
            <span className="inline-flex items-center gap-2">
              <b data-testid="tempo" className="font-mono text-lg leading-6 font-semibold tabular-nums">
                {paceS !== null ? `${formatPace(paceS)} /km` : "—"}
              </b>
              {paceS !== null && <PaceBadge paceS={paceS} avgPaceS={avgPaceS} />}
            </span>
            {!runResult && <span className="text-xs text-muted-foreground">wpisz dystans i czas</span>}
          </div>
          <div>
            <span className="text-xs text-muted-foreground">Kcal</span>
            <b data-testid="kcal" className="font-mono text-lg leading-6 font-semibold tabular-nums">
              {kcal !== null ? `≈ ${kcal}` : "—"}
            </b>
            <span className="text-xs text-muted-foreground">{weightKg !== null ? `ponad spoczynek, waga ${formatNumber(weightKg)} kg` : "brak wagi w profilu"}</span>
          </div>
          <div>
            <span className="text-xs text-muted-foreground">Tydzień po zapisie</span>
            <b data-testid="tydzien" className="font-mono text-lg leading-6 font-semibold tabular-nums">
              {weekKm === null ? "—" : `${formatNumber(weekKm)}${week?.goal ? ` / ${formatNumber(week.goal)}` : ""} km`}
            </b>
            {weekKm !== null && week?.goal && (
              <span aria-hidden="true" className="mt-1 block h-1 overflow-hidden rounded-full bg-[#e4e4e7]">
                <i className="block h-full rounded-full bg-[#c2410c]" style={{ width: `${Math.min(100, (weekKm / week.goal) * 100)}%` }} />
              </span>
            )}
          </div>
        </div>
      </TooltipProvider>

      {/* A plan without a duration cannot be rated yet */}
      {!noDuration && (
        <>
          <span className={cn(LBL, "mt-1")}>
            Trudność <span className="text-[#52525b]">· {difficultyText(difficulty)}</span>
          </span>
          <RpeScale
            value={difficulty}
            onChange={(n) => {
              setDifficulty(n);
              setServerError(null);
            }}
            required={item.planned}
            invalid={showNoRating}
          />
          {showNoRating && <p role="alert" className={FERR}>Wybierz trudność, żeby zapisać trening.</p>}
          {errors.difficulty && <p role="alert" className={FERR}>{errors.difficulty}</p>}
        </>
      )}

      <label className={FLD}>
        <span className={LBL}>
          Notatka <span className="text-[#52525b]">opcjonalnie</span>
        </span>
        <Input
          className="h-9 rounded-[6px] border-black/10 px-2.5"
          placeholder="trasa, pogoda, samopoczucie"
          autoComplete="off"
          maxLength={1000}
          value={note}
          onChange={(e) => {
            setNote(e.target.value);
            setServerError(null);
          }}
        />
      </label>
      {errors.note && <p role="alert" className={FERR}>{errors.note}</p>}
    </SportDialog>
  );
}
