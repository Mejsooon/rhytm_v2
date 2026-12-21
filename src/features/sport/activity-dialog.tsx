"use client";

import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { addDays } from "@/features/calendar/view-range";
import { cn } from "@/lib/utils";
import { ACTIVITY_COLORS, activityKinds, parseActivityTime, type ActivityKindRow } from "./activities";
import { saveActivity, type ActivityInput } from "./activity-actions";
import type { SportProfile } from "./load-sport";
import { FUTURE_ERROR, hhmm, parseHour, parseKm, type IsoDate, type SportItem } from "./model";
import { undoSession } from "./session-actions";
import { DateField, FERR, FLD, LBL_12 as LBL, INPUT, RpeScale, SportDialog, useSave, useUndoToast } from "./sport-dialog";
import { shortDay, formatNumber } from "./week-model";

const GYM_WIDE =
  "h-9 w-full justify-start gap-2 rounded-[10px] border border-[#e4e4e7] bg-white px-2.5 text-[13px] font-medium text-[#18181b] hover:border-[#c4c4cc] hover:bg-white hover:text-[#18181b] focus-visible:ring-0 focus-visible:shadow-focus data-[state=on]:border-[#18181b] data-[state=on]:bg-white data-[state=on]:shadow-[0_0_0_1px_#18181b]";

export function ActivityDialog({
  item,
  date,
  start,
  today,
  profile,
  kinds,
  flush,
  onClose,
  onDelete,
}: {
  // A saved workout or a plan that is getting its result
  item: SportItem;
  date: IsoDate;
  start: string;
  today: IsoDate;
  profile: SportProfile;
  kinds: ActivityKindRow[];
  // Deferred deletions go before the save; false = they failed (the message was already shown)
  flush?: () => Promise<boolean>;
  onClose: () => void;
  onDelete?: (item: SportItem) => void;
}) {
  const allKinds = activityKinds(kinds);
  const [kind, setKind] = useState(item.title);
  const [day, setDay] = useState<IsoDate>(date);
  const [time, setTime] = useState(start);
  // A plan takes its duration from the block length (the block may have changed in the plan); an untouched field keeps
  // the seconds
  const blockSeconds = item.endLocal !== null ? item.durationMin * 60 : null;
  const initialSeconds = item.planned ? (blockSeconds ?? item.durationS) : (item.durationS ?? blockSeconds);
  const initialMinutes = Math.round((initialSeconds ?? 0) / 60);
  const initialDuration = initialSeconds === null ? "" : `${Math.floor(initialMinutes / 60)}:${String(initialMinutes % 60).padStart(2, "0")}`;
  const [duration, setDuration] = useState(initialDuration);
  const [km, setKm] = useState(item.distanceKm !== null ? String(item.distanceKm).replace(".", ",") : "");
  const [difficulty, setDifficulty] = useState<number | null>(item.difficulty);
  const [note, setNote] = useState(item.note ?? "");
  const [error, setError] = useState<{ field: "date" | "schedule" | "distance" | "difficulty" | null; text: string } | null>(null);
  const { pending, save: send } = useSave(flush);
  const undoToast = useUndoToast();

  const known = allKinds.find((k) => k.name.toLowerCase() === kind.toLowerCase());
  const name = known?.name ?? kind;
  const withDistance = known?.hasDistance ?? item.distanceKm !== null;
  const color = known?.color ?? item.color ?? ACTIVITY_COLORS[0];
  const seconds = duration === initialDuration ? initialSeconds : parseActivityTime(duration);
  const distance = withDistance ? parseKm(km) : null;

  async function save() {
    const startMin = parseHour(time);
    if (day > today) return setError({ field: "date", text: FUTURE_ERROR });
    if (startMin === null) return setError({ field: "schedule", text: "Podaj godzinę w formacie GG:MM." });
    if (duration.trim() !== "" && seconds === null) return setError({ field: "schedule", text: "Czas wpisz jako g:mm albo w minutach." });
    if (seconds === null) return setError({ field: "schedule", text: "Podaj czas trwania." });
    if (withDistance && km.trim() !== "" && !distance) return setError({ field: "distance", text: "Podaj dystans w kilometrach, np. 25,5." });
    // The plan is becoming a completed workout, which cannot be saved without a rating
    if (item.planned && difficulty === null) return setError({ field: "difficulty", text: "Wybierz trudność, żeby zapisać trening." });

    setError(null);
    const result = await send(() =>
      saveActivity({
        id: item.sessionId ?? undefined,
        kind: name,
        color,
        hasDistance: withDistance,
        done: true,
        date: day,
        start: hhmm(startMin),
        durationS: seconds,
        distanceKm: distance,
        difficulty,
        note,
        showInCalendar: item.showInCalendar,
      }),
    );
    if (!result) return;
    if (!result.ok) return setError({ field: result.field === "date" ? "date" : null, text: result.message });
    // An edited workout has no undo: the save has overwritten the previous values
    let undo: Parameters<typeof undoToast>[1];
    // Result of a plan: back to the plan, then the exact schedule and skip from before the result
    if (item.planned && item.sessionId) {
      const sessionId = item.sessionId;
      const plan: ActivityInput = {
        id: sessionId,
        kind: item.title,
        color: item.color ?? color,
        hasDistance: allKinds.find((k) => k.name === item.title)?.hasDistance ?? item.distanceKm !== null,
        done: false,
        date: item.date,
        start: hhmm(item.startMin),
        durationS: item.durationS,
        distanceKm: item.distanceKm,
        difficulty: item.difficulty,
        note: item.note ?? "",
        showInCalendar: item.showInCalendar,
      };
      undo = async () => {
        const reverted = await saveActivity(plan);
        return reverted.ok
          ? undoSession(sessionId, {
              startLocal: item.startLocal ?? `${item.date}T${hhmm(item.startMin)}:00`,
              endLocal: item.endLocal,
              showInCalendar: item.showInCalendar,
              skippedAt: item.skippedAt ?? null,
              skipReason: item.skipReason,
            })
          : reverted;
      };
    }
    undoToast(`Zapisano „${name}” · ${shortDay(day)}`, undo);
    onClose();
  }

  const message = (field: NonNullable<typeof error>["field"]) =>
    error?.field === field && (
      <p role="alert" className={cn(FERR, field === null && "mr-auto")}>
        {error.text}
      </p>
    );

  return (
    <SportDialog
      wide
      title={item.planned ? "Zapisz wynik" : "Edytuj trening"}
      onClose={onClose}
      pending={pending}
      info={
        <>
          {onDelete && (
            <Button variant="ghost" className="mr-auto px-4 text-[#b42318] hover:text-[#b42318]" disabled={pending} onClick={() => onDelete(item)}>
              Usuń trening
            </Button>
          )}
          {message(null)}
        </>
      }
      actions={
        <Button className="px-4" disabled={pending} onClick={() => void save()}>
          {item.planned ? "Zapisz trening" : "Zapisz zmiany"}
        </Button>
      }
    >
      <span className={LBL}>Sport</span>
      <ToggleGroup
        type="single"
        aria-label="Sport"
        value={name}
        onValueChange={(v) => {
          if (!v) return;
          setKind(v);
          setError(null);
        }}
        className="grid w-full flex-none grid-cols-4"
        spacing={1.5}
      >
        {/* A sport that is no longer listed stays available */}
        {[...allKinds, ...(known ? [] : [{ name, color }])].map((k) => (
          <ToggleGroupItem key={k.name} value={k.name} className={GYM_WIDE}>
            <i aria-hidden="true" className="size-2 flex-none rounded-full" style={{ background: k.color }} />
            <span className="truncate">{k.name}</span>
          </ToggleGroupItem>
        ))}
      </ToggleGroup>

      <div className="mt-1.5 grid flex-none grid-cols-3 gap-2.5">
        <div className={FLD}>
          <span className={LBL}>Data</span>
          <DateField
            value={day}
            onChange={(d) => {
              setDay(d);
              setError(null);
            }}
            invalid={error?.field === "date"}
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
            aria-invalid={error?.field === "schedule" && parseHour(time) === null}
            onChange={(e) => {
              setTime(e.target.value);
              setError(null);
            }}
          />
        </label>
        <label className={FLD}>
          <span className={LBL}>Czas trwania</span>
          <Input
            className={INPUT}
            placeholder="g:mm"
            autoComplete="off"
            value={duration}
            aria-invalid={error?.field === "schedule" && seconds === null}
            onChange={(e) => {
              setDuration(e.target.value);
              setError(null);
            }}
          />
        </label>
      </div>
      {message("date")}
      {message("schedule")}
      {withDistance && (
        <div className="mt-1.5 grid flex-none grid-cols-[1fr_2fr] gap-2.5">
          <label className={FLD}>
            <span className={LBL}>Dystans</span>
            <span className="relative block">
              <Input
                className={cn(INPUT, "pr-9")}
                placeholder="0,0"
                inputMode="decimal"
                autoComplete="off"
                value={km}
                aria-invalid={error?.field === "distance"}
                onChange={(e) => {
                  setKm(e.target.value);
                  setError(null);
                }}
              />
              <i aria-hidden="true" className="pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 text-xs text-muted-foreground not-italic">
                km
              </i>
            </span>
          </label>
          <div className={FLD}>
            <span className={LBL}>Śr. prędkość</span>
            <b className="font-mono text-sm leading-9 font-semibold tabular-nums">{distance && seconds ? `${formatNumber(distance / (seconds / 3600))} km/h` : "—"}</b>
          </div>
        </div>
      )}
      {message("distance")}

      <span className={cn(LBL, "mt-1")}>
        Trudność <span className="text-[#52525b]">· 1 = bardzo lekko, 10 = maks</span>
      </span>
      <RpeScale
        value={difficulty}
        onChange={(n) => {
          setDifficulty(n);
          setError(null);
        }}
        required={item.planned}
        invalid={error?.field === "difficulty"}
      />
      {message("difficulty")}
      <label className={FLD}>
        <span className={LBL}>
          Notatka <span className="text-[#52525b]">opcjonalnie</span>
        </span>
        <Input
          className="h-9 rounded-[6px] border-black/10 px-2.5"
          placeholder={name === "Tenis" ? "z kim, wynik, co poprawić" : "jak poszło, co poprawić"}
          autoComplete="off"
          maxLength={1000}
          value={note}
          onChange={(e) => setNote(e.target.value)}
        />
      </label>
    </SportDialog>
  );
}
