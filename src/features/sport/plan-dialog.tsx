"use client";

// A run length is counted to the minute from distance and pace, and changing the end recalculates the pace
import { useState } from "react";
import Link from "next/link";
import { Plus } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { addDays } from "@/features/calendar/view-range";
import { CHIP, RGI } from "@/features/today/move-dialog";
import type { ActionResult } from "@/lib/action-result";
import { cn } from "@/lib/utils";
import { planGymSession, saveRun } from "./actions";
import { activityKinds, durationLabel } from "./activities";
import { saveActivity } from "./activity-actions";
import type { SportData } from "./load-sport";
import {
  DISTANCE_ERROR,
  estimateMinutes,
  formatPace,
  hhmm,
  isRunKm,
  parseDuration,
  parseHour,
  parseKm,
  RUN_KIND_LABEL,
  type IsoDate,
  type RunKind,
  type SessionBefore,
  type SportItem,
} from "./model";
import { ClashNote, useDayBusy } from "./plan-busy";
import { RUN_KINDS } from "./plan-steps";
import { findClash, minutesTo } from "./plan-times";
import { undoRunResult } from "./run-result-dialog";
import { undoSession } from "./session-actions";
import { DateField, FERR, FLD, LBL_12 as LBL, INPUT, SEG, SportDialog, useSave, useUndoToast } from "./sport-dialog";
import type { PlanPrefill } from "./sport-week";
import { shortDay } from "./week-model";

// Pace as "5:45"; bad values -> null
function runMinutes(km: string, paceText: string): number | null {
  const k = parseKm(km);
  const t = parseDuration(paceText);
  return isRunKm(k) && t ? Math.max(1, Math.round((k * t) / 60)) : null;
}

export function PlanDialog({
  prefill,
  data,
  flush,
  onDelete,
  onClose,
}: {
  // The changed workout and schedule after coming back from the template editor
  prefill: PlanPrefill & { item: SportItem };
  data: SportData;
  // Deferred deletions go before the save; false = they failed (the message was already shown)
  flush?: () => Promise<boolean>;
  onDelete?: (item: SportItem) => void;
  onClose: () => void;
}) {
  const { today, profile, templates } = data;
  const tomorrow = addDays(today, 1);
  const { item } = prefill;
  const kind = item.kind;
  const sportKinds = activityKinds(data.activityKinds);
  const templateDuration = (id: string | null) => estimateMinutes(templates.find((t) => t.id === id)?.items ?? []);

  const [templateId, setTemplateId] = useState<string | null>(prefill.templateId !== undefined ? prefill.templateId : item.templateId);
  const [runKind, setRunKind] = useState<RunKind>(item.runKind ?? "easy");
  const [distance, setDistance] = useState(item.distanceKm === null ? "" : String(item.distanceKm).replace(".", ","));
  const [paceText, setPaceText] = useState(item.distanceKm && item.endLocal !== null ? formatPace((item.durationMin * 60) / item.distanceKm) : "5:45");
  const [sport, setSport] = useState(item.title);
  const [day, setDay] = useState<IsoDate>(prefill.date && prefill.date >= today ? prefill.date : item.date);

  const start0 = parseHour(prefill.start ?? "") ?? item.startMin;
  // Back from a new template: the duration of the plan stays
  const initialEnd = parseHour(prefill.end ?? "");
  // The duration is the source of the end: a computed one may pass midnight, a typed end too (minutesTo)
  const [durationMin, setDurationMin] = useState<number | null>(
    initialEnd !== null ? (initialEnd - start0 + 1440) % 1440 : item.durationMin,
  );
  // A duration picked by the user; otherwise the server keeps the current one
  const [durationChanged, setDurationChanged] = useState(false);
  const [from, setFrom] = useState(hhmm(start0));
  const [untilText, setUntil] = useState(hhmm((start0 + (durationMin ?? 60)) % 1440));

  const start = parseHour(from);
  const scheduleOk = start !== null && durationMin !== null && durationMin > 0;
  const km = parseKm(distance);
  const planningRun = kind === "run";
  // An older plan without a distance stays without it until someone types one
  const noDistance = item.distanceKm === null && distance.trim() === "";
  const validKm = isRunKm(km) || (km !== null && km === item.distanceKm);
  const badPace = !parseDuration(paceText);
  const runError = !planningRun || noDistance ? "" : !validKm ? DISTANCE_ERROR : badPace ? "Tempo wpisz jako m:ss, np. 5:45." : "";

  function pickDuration(min: number | null) {
    if (min === null) return;
    setDurationMin(min);
    if (start !== null) setUntil(hhmm((start + min) % 1440));
  }
  // A duration picked or typed as the end changes the pace of the run
  function recalculatePace(min: number) {
    if (planningRun && isRunKm(km)) setPaceText(formatPace((min * 60) / km));
  }
  function changeRun(newKm: string, newPace: string) {
    setDistance(newKm);
    setPaceText(newPace);
    setError(null);
    setDurationChanged(true);
    pickDuration(runMinutes(newKm, newPace));
  }

  // Failed to load = no warning
  const dayBusy = useDayBusy(day, item.key);
  const clash = scheduleOk && dayBusy ? findClash(dayBusy, day, start, durationMin) : undefined;

  const [error, setError] = useState<{ run: boolean; message: string } | null>(null);
  const { pending, save: send } = useSave(flush);
  const undoToast = useUndoToast();

  async function savePlan(
    startMin: number,
    min: number,
  ): Promise<{ ok: true; id?: string; before: SessionBefore } | { ok: false; message: string; field?: string }> {
    const endFields = { end: hhmm((startMin + min) % 1440), endDate: addDays(day, Math.floor((startMin + min) / 1440)) };
    if (kind === "gym")
      return planGymSession({
        sessionId: item.sessionId ?? undefined,
        // When the schedule changes, the session stays with its current template and the new one goes separately
        templateId: item.templateId ?? undefined,
        ...(templateId !== item.templateId ? { newTemplateId: templateId } : {}),
        // Template occurrence without a session: plan day from the key t:{template}:{day}
        originalDate: !item.sessionId ? item.key.slice(-10) : undefined,
        date: day,
        start: hhmm(startMin),
        ...endFields,
        showInCalendar: item.showInCalendar,
      });
    // Without a picked duration an older plan without an end does not get a made-up one (null = the server keeps the
    // current one)
    const planMin = item.endLocal === null && !durationChanged ? null : min;
    const shared = {
      ...(item.sessionId && { id: item.sessionId }),
      date: day,
      start: hhmm(startMin),
      difficulty: item.difficulty,
      note: item.note ?? "",
      showInCalendar: item.showInCalendar,
    };
    if (kind === "run") {
      const result = await saveRun({ ...shared, kind: runKind, distanceKm: km, durationS: null, plannedMin: planMin, feeling: item.feeling });
      return result.ok ? { ...result, before: null } : result;
    }
    const sameSport = item.title === sport;
    const k = sportKinds.find((x) => x.name === sport) ?? { name: sport, color: item.color ?? sportKinds[0].color, hasDistance: item.distanceKm !== null };
    const result = await saveActivity({
      ...shared,
      kind: k.name,
      color: k.color,
      hasDistance: k.hasDistance,
      done: false,
      distanceKm: sameSport ? item.distanceKm : null,
      durationS: planMin === null ? null : planMin * 60,
    });
    return result.ok ? { ...result, before: null } : result;
  }

  // Undo of an edit: a run and another sport are saved once more with the data from before the change
  async function restore(i: SportItem): Promise<ActionResult> {
    if (i.kind === "run") return undoRunResult(i);
    const result = await saveActivity({
      id: i.sessionId ?? "",
      kind: i.title,
      color: i.color ?? sportKinds[0].color,
      hasDistance: i.distanceKm !== null || (sportKinds.find((k) => k.name === i.title)?.hasDistance ?? false),
      done: false,
      date: i.date,
      start: hhmm(i.startMin),
      durationS: i.endLocal !== null ? i.durationMin * 60 : null,
      distanceKm: i.distanceKm,
      difficulty: i.difficulty,
      note: i.note ?? "",
      showInCalendar: i.showInCalendar,
    });
    if (!result.ok || !i.sessionId) return result;
    return undoSession(i.sessionId, {
      startLocal: i.startLocal ?? `${i.date}T${hhmm(i.startMin)}:00`,
      endLocal: i.endLocal,
      showInCalendar: i.showInCalendar,
      skippedAt: i.skippedAt ?? null,
      skipReason: i.skipReason,
    });
  }

  async function save() {
    if (!scheduleOk || runError) return;
    setError(null);
    const result = await send(() => savePlan(start, durationMin));
    if (!result) return;
    if (!result.ok) return setError({ run: result.field === "distanceKm", message: result.message });
    const { id, before } = result;
    const whenText = `${shortDay(day)} · ${hhmm(start)}`;
    const endText = `–${hhmm((start + durationMin) % 1440)}`;
    const runTitle = RUN_KINDS.find(([k]) => k === runKind)?.[2] ?? RUN_KIND_LABEL[runKind];
    // A workout without a template has its own title until another template is picked
    const unchanged = kind === "gym" ? templateId === item.templateId : kind === "run" ? runKind === item.runKind : sport === item.title;
    const name = unchanged ? item.title : kind === "gym" ? (templates.find((t) => t.id === templateId)?.name ?? "Siłownia") : kind === "run" ? runTitle : sport;
    undoToast(
      `Zapisano „${name}” · ${whenText}${item.endLocal === null && item.sessionId && !durationChanged ? "" : endText}`,
      // A change of template cannot be undone safely: it replaced the exercises and the plan day
      !id || (kind === "gym" && templateId !== item.templateId) ? undefined : kind !== "gym" ? () => restore(item) : () => undoSession(id, before),
    );
    onClose();
  }

  // Dialog state in the address: the template editor gives it back together with the new template
  const backParams = new URLSearchParams({
    miesiac: data.month,
    plan: day,
    ...(start !== null && { od: hhmm(start) }),
    ...(scheduleOk && { do: hhmm((start + durationMin) % 1440) }),
    szablon: templateId ?? "pusty",
    trening: item.key,
  }).toString();

  return (
    <SportDialog
      title="Edytuj trening"
      description={`${item.title} · zaplanowany na ${shortDay(item.date)} · ${hhmm(item.startMin)}${item.sessionId && item.endLocal === null ? "" : `–${hhmm((item.startMin + item.durationMin) % 1440)}`}`}
      onClose={onClose}
      pending={pending}
      info={
        <>
          {onDelete && (
            <Button
              variant="ghost"
              className="mr-auto px-4 text-[#b42318] hover:text-[#b42318]"
              disabled={pending}
              onClick={() => {
                onClose();
                onDelete(item);
              }}
            >
              Usuń trening
            </Button>
          )}
          {error && !error.run && (
            <p role="alert" className={cn(FERR, "mr-auto max-w-[260px]")}>
              {error.message}
            </p>
          )}
        </>
      }
      actions={
        <Button className="px-4" disabled={pending || !scheduleOk || runError !== ""} onClick={() => void save()}>
          Zapisz zmiany
        </Button>
      }
    >
      {planningRun && (
        <>
          <span className={LBL}>Bieg</span>
          <ToggleGroup
            type="single"
            aria-label="Rodzaj biegu"
            value={runKind}
            onValueChange={(v) => v && setRunKind(v as RunKind)}
            spacing={1.5}
            className="flex-wrap"
          >
            {[...RUN_KINDS, ...(item.runKind === "race" ? ([["race", "Zawody"]] as const) : [])].map(([k, label]) => (
              <ToggleGroupItem key={k} value={k} className={CHIP}>
                {label}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
          <div className="mt-1.5 grid flex-none grid-cols-3 gap-2.5">
            <label className={FLD}>
              <span className={LBL}>Dystans</span>
              <span className="relative block">
                <Input
                  className={cn(INPUT, "pr-9")}
                  inputMode="decimal"
                  autoComplete="off"
                  value={distance}
                  aria-invalid={(!validKm && !noDistance) || Boolean(error?.run)}
                  onChange={(e) => changeRun(e.target.value, paceText)}
                />
                <i aria-hidden="true" className="pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 text-xs text-muted-foreground not-italic">
                  km
                </i>
              </span>
            </label>
            <label className={FLD}>
              <span className={LBL}>Tempo docelowe</span>
              <span className="relative block">
                <Input
                  className={cn(INPUT, "pr-11")}
                  placeholder="m:ss"
                  autoComplete="off"
                  value={paceText}
                  aria-invalid={badPace}
                  onChange={(e) => changeRun(distance, e.target.value)}
                />
                <i aria-hidden="true" className="pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 text-xs text-muted-foreground not-italic">
                  /km
                </i>
              </span>
            </label>
            <div className={FLD}>
              <span className={LBL}>Szacowany czas</span>
              <b data-testid="estimated-time" className="font-mono text-lg leading-9 font-semibold tabular-nums">
                {!runError && scheduleOk ? durationLabel(durationMin) : "—"}
              </b>
            </div>
          </div>
          {(runError || error?.run) && (
            <p role="alert" className={FERR}>
              {runError || error?.message}
            </p>
          )}
        </>
      )}

      {kind === "other" && (
        <>
          <span className={LBL}>Sport</span>
          <ToggleGroup type="single" aria-label="Sport" value={sport} onValueChange={(v) => v && setSport(v)} spacing={1.5} className="flex-wrap">
            {[...new Set([...sportKinds.map((k) => k.name), sport])].map((n) => (
              <ToggleGroupItem key={n} value={n} className={CHIP}>
                {n}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
          <span className="text-xs text-muted-foreground">Brakuje sportu? Dodasz go w „Dodaj trening → Inny sport”.</span>
        </>
      )}

      {kind === "gym" && (
        <>
          <span className={LBL}>Szablon</span>
          <RadioGroup
            aria-label="Szablon treningu"
            value={templateId ?? "pusty"}
            onValueChange={(v) => {
              const id = v === "pusty" ? null : v;
              setTemplateId(id);
              setError(null);
              pickDuration(templateDuration(id));
            }}
            className="flex-none grid-cols-2 gap-2"
          >
            {[null, ...templates].map((t) => (
              <label key={t?.id ?? "pusty"} className={cn(RGI, "gap-3 has-data-[state=checked]:bg-[#fafafa]")}>
                {/* .rd: a green ring instead of a dot */}
                <RadioGroupItem
                  value={t?.id ?? "pusty"}
                  className="mt-0.5 border-[1.5px] shadow-none data-[state=checked]:border-[5px] data-[state=checked]:border-[#3f7350] [&_svg]:hidden"
                />
                <span className="min-w-0">
                  <b className="block truncate text-sm font-medium">{t?.name ?? "Pusty"}</b>{" "}
                  <small className="mt-px block text-xs leading-4 text-muted-foreground">
                    {t ? `${t.items.length} ćw. · ~${estimateMinutes(t.items)} min` : "bez ćwiczeń"}
                  </small>
                </span>
              </label>
            ))}
            {/* .opt.nt: alone in the last row it takes the full width */}
            <Link
              href={`/sport/szablony/nowy?${new URLSearchParams({ plan: backParams })}`}
              onClick={onClose}
              className={cn(RGI, "gap-3 border-dashed text-[#18181b] no-underline outline-none focus-visible:shadow-focus", templates.length % 2 === 1 && "col-span-2")}
            >
              <Plus aria-hidden="true" className="mt-0.5 size-4 flex-none text-[#52525b]" />
              <span>
                <b className="block text-sm font-medium">Utwórz szablon</b>{" "}
                <small className="mt-px block text-xs leading-4 text-muted-foreground">po zapisaniu wrócisz do planu</small>
              </span>
            </Link>
          </RadioGroup>
        </>
      )}

      <span className={cn(LBL, "mt-1.5")}>Dzień</span>
      <div className="flex flex-none flex-wrap items-center gap-2.5">
        <ToggleGroup
          type="single"
          variant="outline"
          aria-label="Dzień"
          value={day === today ? "today" : day === tomorrow ? "tomorrow" : "other"}
          onValueChange={(v) => {
            if (!v) return;
            setDay(v === "today" ? today : v === "tomorrow" ? tomorrow : item.date > tomorrow ? item.date : addDays(today, 2));
          }}
        >
          <ToggleGroupItem value="today" className={SEG}>
            Dziś
          </ToggleGroupItem>
          <ToggleGroupItem value="tomorrow" className={SEG}>
            Jutro
          </ToggleGroupItem>
          <ToggleGroupItem value="other" className={SEG}>
            Inny dzień
          </ToggleGroupItem>
        </ToggleGroup>
        <DateField
          value={day}
          onChange={setDay}
          today={today}
          weekStart={profile.weekStart}
          min={today}
          shortcuts={[
            { label: "Dziś", date: today },
            { label: "Jutro", date: tomorrow },
          ]}
        />
      </div>

      <div className="mt-1.5 grid flex-none grid-cols-[104px_104px_1fr] items-end gap-2.5">
        <label className={FLD}>
          <span className={LBL}>Od</span>
          <Input
            className={INPUT}
            placeholder="gg:mm"
            autoComplete="off"
            value={from}
            aria-invalid={start === null}
            onChange={(e) => {
              setFrom(e.target.value);
              const min = parseHour(e.target.value);
              if (min === null) return;
              // Changing the start keeps the duration; when there was no valid one, it is counted from the typed end
              if (durationMin !== null && durationMin > 0) return setUntil(hhmm((min + durationMin) % 1440));
              const end = parseHour(untilText);
              const newDuration = end !== null ? minutesTo(min, end) : null;
              setDurationMin(newDuration);
              if (newDuration !== null && newDuration > 0) recalculatePace(newDuration);
            }}
          />
        </label>
        <label className={FLD}>
          <span className={LBL}>Do</span>
          <Input
            className={INPUT}
            placeholder="gg:mm"
            autoComplete="off"
            value={untilText}
            aria-invalid={!scheduleOk}
            onChange={(e) => {
              setUntil(e.target.value);
              setDurationChanged(true);
              const end = parseHour(e.target.value);
              const min = end !== null && start !== null ? minutesTo(start, end) : null;
              setDurationMin(min);
              if (min !== null && min > 0) recalculatePace(min);
            }}
          />
        </label>
        {scheduleOk && <span className="font-mono text-[13px] leading-9 text-muted-foreground tabular-nums">{durationLabel(durationMin)}</span>}
      </div>
      {!scheduleOk && (
        <p role="alert" className={FERR}>
          {start === null || durationMin === null ? "Podaj godzinę w formacie GG:MM." : "Koniec musi być po początku."}
        </p>
      )}
      {clash && <ClashNote item={clash} />}
    </SportDialog>
  );
}
