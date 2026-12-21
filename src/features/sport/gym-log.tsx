"use client";

import { useEffect, useEffectEvent, useLayoutEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Check, Plus } from "lucide-react";
import { toast } from "sonner";

import { ModuleHeader } from "@/components/shell/module-header";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { showLimit } from "@/features/plan/limits";
import { cn } from "@/lib/utils";
import { saveSessionAsTemplate } from "./actions";
import { ExerciseDialog } from "./exercise-dialog";
import { cancelGymLog, saveGymLog, switchDraftTemplate, type GymSaveResult } from "./gym-actions";
import { ExerciseIcon, ExercisePickDialog, FinishDialog } from "./gym-dialogs";
import { ExerciseCard } from "./gym-exercise-card";
import { gymMet, metKcal } from "./kcal";
import { exerciseCatalog, type CatalogItem } from "./library";
import type { WorkoutData } from "./load-sport";
import {
  FUTURE_ERROR,
  estimateMinutes,
  formatKg,
  formatSet,
  formatVolume,
  hhmm,
  historyOrder,
  isBodyweightKind,
  kindOf,
  parseHour,
  plPlural,
  INTERRUPTED_CHANGE,
  recordSetIds,
  sessionVolume,
  type GymSetRow,
  type HistorySession,
} from "./model";
import { SAVE_ERROR, BTN, FERR, LBL, INPUT, SEG, SportDialog, useSave } from "./sport-dialog";
import { SportReadouts } from "./sport-readouts";
import type { Readout } from "./stats-model";
import { isTempId, useGymStore } from "./use-gym-store";
import { useSportClock } from "./use-sport-clock";
import { shortDay } from "./week-model";

const UNSAVED = "Część wpisanych wartości się nie zapisała. Popraw zaznaczone pola i spróbuj ponownie.";
const CARD = "rounded-[12px] border border-black/[.07] bg-white shadow-xs";
const HEADER = "flex items-center justify-between gap-3 border-b border-black/[.07] px-6 py-4";
const ENTRANCE = "animate-[rh-rise_.6s_cubic-bezier(.16,1,.3,1)_both]";
const BTN_RED = "bg-[#b42318] px-4 text-white hover:bg-[#9b1c13]";
const LONG_DAYS = ["niedziela", "poniedziałek", "wtorek", "środa", "czwartek", "piątek", "sobota"];

// The current workout counts as finished here, so records are visible live
export function historyWithWorkout(data: WorkoutData, sets: GymSetRow[]): HistorySession[] {
  const { id, start_local } = data.session;
  return [
    ...data.history.filter((h) => h.sessionId !== id),
    { sessionId: id, startLocal: start_local, completed: true, sets },
  ];
}

// "17.11.2026" → "2026-11-17"; bad text or a day outside the calendar → null
function readDate(text: string): string | null {
  const m = text.trim().match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})$/);
  if (!m) return null;
  const iso = `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
  const ms = Date.parse(`${iso}T00:00:00Z`);
  return !Number.isNaN(ms) && new Date(ms).toISOString().startsWith(iso) ? iso : null;
}
// "1:05" (h:mm) or minutes alone "65", a day at most
function readDuration(text: string): number | null {
  const m = text.trim().match(/^(?:(\d{1,2}):([0-5]\d)|(\d{1,4}))$/);
  if (!m) return null;
  const min = m[3] ? Number(m[3]) : Number(m[1]) * 60 + Number(m[2]);
  return min >= 1 && min <= 1440 ? min : null;
}
const formatHMin = (min: number) => `${Math.floor(min / 60)}:${String(min % 60).padStart(2, "0")}`;
const fullDate = (iso: string) => `${iso.slice(8)}.${iso.slice(5, 7)}.${iso.slice(0, 4)}`;
const dayOfMonth = (iso: string) => `${Number(iso.slice(8, 10))}.${iso.slice(5, 7)}`;

// Fields that reach the database only with "Zapisz trening" (sets save on their own). Stored in sessionStorage under
// these names, so they stay Polish: renaming them would lose unfinished workouts.
type Draft = {
  dataTxt: string;
  startTxt: string;
  // null = nobody changed it, so after a change of template it follows the duration from the database
  czasWpisany: string | null;
  trudnosc: number | null;
  notatka: string;
  szablon: boolean;
};

export function GymLog({
  data,
  initial = null,
  onDone,
  onCancelled,
}: {
  data: WorkoutData;
  // Date and start typed before opening, instead of those from the plan
  initial?: { date: string; start: string } | null;
  onDone: () => void;
  // After a cancellation, right before leaving for Sport
  onCancelled: () => void;
}) {
  const router = useRouter();
  const { session, profile } = data;
  const store = useGymStore(data);
  // The clock is needed only for the refresh after midnight, so that the new day is not "the future"
  const { today } = useSportClock({ today: data.today, nowMin: 0, timezone: profile.timezone });

  // The server may have saved the workout although the template failed: then there is nothing to discard
  const [alreadySaved, setAlreadySaved] = useState(false);
  const editing = session.completed || alreadySaved;

  // A plan for later opened for logging gets today's date
  const sessionDay = session.start_local.slice(0, 10);
  const sessionStart = session.start_local.slice(11, 16);
  const sessionMinutes = session.end_local
    ? Math.round((Date.parse(`${session.end_local}Z`) - Date.parse(`${session.start_local}Z`)) / 60000)
    : estimateMinutes(data.templateItems);
  const [draft, setDraft] = useState<Draft>(() => {
    const initialDay = initial?.date ?? sessionDay;
    return {
      dataTxt: fullDate(initialDay > data.today ? data.today : initialDay),
      startTxt: initial?.start ?? sessionStart,
      czasWpisany: null,
      trudnosc: session.difficulty,
      notatka: session.note ?? "",
      szablon: false,
    };
  });
  const { dataTxt: dateText, startTxt: startText, czasWpisany: enteredDuration, trudnosc: difficulty, notatka: note, szablon: updateTemplate } = draft;
  // The draft survives a reload of this tab. The fingerprint keeps it away from a workout saved elsewhere in the
  // meantime or opened with another schedule in the address.
  const key = `rhytm:wpis-treningu:${session.id}`;
  const fingerprint = JSON.stringify([initial, session.completed && [session.start_local, session.end_local, session.difficulty, session.note]]);
  const change = (patch: Partial<Draft>) => {
    const nextDraft = { ...draft, ...patch };
    setDraft(nextDraft);
    try {
      sessionStorage.setItem(key, JSON.stringify({ odcisk: fingerprint, szkic: nextDraft }));
    } catch {
      // No space or blocked site data: the draft stays only on the screen
    }
  };
  const forgetDraft = () => {
    try {
      sessionStorage.removeItem(key);
    } catch {
      // As above
    }
  };
  const restoreDraft = useEffectEvent(() => {
    try {
      const stored = JSON.parse(sessionStorage.getItem(key) ?? "null") as { odcisk: string; szkic: Draft } | null;
      if (stored?.odcisk === fingerprint) setDraft(stored.szkic);
    } catch {
      // As above
    }
  });
  useEffect(() => {
    // After hydration: the server does not know the draft
    const t = setTimeout(restoreDraft);
    return () => clearTimeout(t);
  }, []);
  const durationText = enteredDuration ?? formatHMin(sessionMinutes);
  const day = readDate(dateText);
  const startMin = parseHour(startText);
  const minutes = readDuration(durationText);
  const schedule = day && day <= today && startMin !== null && minutes !== null ? { date: day, start: hhmm(startMin), durationMin: minutes } : null;
  const scheduleError = schedule
    ? ""
    : day === null
      ? "Datę wpisz jako dd.mm.rrrr, np. 17.11.2026."
      : day > today
        ? FUTURE_ERROR
        : startMin === null
          ? "Start wpisz jako gg:mm, np. 16:00."
          : "Czas trwania wpisz jako g:mm, najwyżej 24 godziny.";

  const [dialog, setDialog] = useState<"add" | "save" | "discard" | null>(null);
  // A template picked while sets are filled waits for confirmation (templateId null = empty)
  const [pendingTemplate, setPendingTemplate] = useState<{ templateId: string | null } | null>(null);
  // The previous change of template failed halfway: the same one can be picked again
  const [interrupted, setInterrupted] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
  const [form, setForm] = useState<{ item: CatalogItem } | { item: null; name: string; group: string } | null>(null);
  // A left screen stays in <Activity> with its state, so close the dialogs here
  useLayoutEffect(
    () => () => {
      setDialog(null);
      setForm(null);
    },
    [],
  );
  const [error, setError] = useState("");
  const [waiting, setWaiting] = useState(false);
  const { pending, save: send } = useSave();
  const busy = pending || waiting;

  const { exercises } = store;
  const sets = exercises.flatMap((e) => e.sets);
  const catalog = exerciseCatalog(data.exercises);
  const exerciseMeta = (name: string) => catalog.find((k) => k.name.toLowerCase() === name.toLowerCase());
  const history = historyWithWorkout(data, sets);
  const records = exercises.flatMap((e) => {
    const ids = recordSetIds(history, e.id, e.bodyweight, profile.weightKg);
    const s = e.sets.find((x) => ids.has(x.id));
    return s ? [{ id: e.id, text: `${e.name} ${e.kind === "wr" ? `${formatKg(s.weight_kg)} kg × ${s.reps}` : formatSet(s, e.kind)}` }] : [];
  });
  const filledExercises = exercises.filter((e) => e.sets.every((s) => s.done)).length;
  const added = exercises.filter((e) => !data.templateItems.some((i) => i.exercise_id === e.id)).length;
  const emptyCount = store.totalCount - store.doneCount;
  const backHref = `/sport?miesiac=${sessionDay.slice(0, 7)}`;

  const withBodyweight = new Set(data.exercises.filter((e) => isBodyweightKind(kindOf(e))).map((e) => e.id));
  const previous = data.history
    .filter(
      (h) =>
        h.completed &&
        h.title === session.title &&
        h.sessionId !== session.id &&
        historyOrder(h, { sessionId: session.id, startLocal: session.start_local }) < 0,
    )
    .sort(historyOrder)
    .slice(-5)
    .map((h) => ({ id: h.sessionId, day: dayOfMonth(h.startLocal), kg: sessionVolume(h.sets, withBodyweight, profile.weightKg) }));
  const last = previous.at(-1) ?? null;
  const volume = store.volume;
  const percent = last && last.kg > 0 ? (volume / last.kg) * 100 : null;
  const thisLabel = day === null || day === today ? "dziś" : dayOfMonth(day);
  const bars = [...previous, { id: session.id, day: thisLabel, kg: volume }];
  const max = Math.max(1, ...bars.map((s) => s.kg)) * 1.1;

  // A completed workout keeps the saved kcal until the time or difficulty changes (the save counts the same way)
  const kcal =
    session.completed && session.kcal !== null && session.end_local !== null && minutes === sessionMinutes && difficulty === session.difficulty
      ? session.kcal
      : metKcal(gymMet(difficulty), minutes === null ? null : minutes * 60, profile.weightKg);
  const durationLabel = minutes === null ? "—" : formatHMin(minutes);
  const startLabel = startMin === null ? "—" : hhmm(startMin);
  const readoutItems: Readout[] = [
    {
      k: "Objętość",
      v: formatVolume(volume),
      u: "kg",
      sub: last ? `ostatni ${session.title}: ${formatVolume(last.kg)} kg` : "pierwszy taki trening",
      ...(percent !== null && { bar: { done: Math.min(100, percent), planned: Math.max(0, 100 - percent) } }),
      // A smaller volume while logging is not a drop: a percentage instead of the badge
      ...(percent !== null && percent > 0 && percent < 100 && { note: `${Math.round(percent)}% ost.` }),
      ...(percent !== null &&
        percent >= 100 &&
        last && {
          tri: {
            dir: Math.round(percent) > 100 ? "up" : "eq",
            h: Math.round(percent) > 100 ? `+${Math.round(percent - 100)}% więcej niż ostatni ${session.title}` : `Tyle samo co ostatni ${session.title}`,
            d: `Ostatni ${session.title}: ${formatVolume(last.kg)} kg, ${thisLabel}: ${formatVolume(volume)} kg.`,
          },
        }),
    },
    {
      k: "Serie wpisane",
      v: `${store.doneCount}/${store.totalCount}`,
      u: "",
      sub: store.totalCount === 0 ? "brak serii" : emptyCount > 0 ? `puste: ${emptyCount}` : "wszystkie wpisane",
      bar: { done: (store.doneCount / Math.max(1, store.totalCount)) * 100, planned: (emptyCount / Math.max(1, store.totalCount)) * 100 },
    },
    { k: "Ćwiczenia", v: `${filledExercises}/${exercises.length}`, u: "", sub: "wpisane w całości" },
    { k: "Czas", v: durationLabel, u: "h", sub: `start ${startLabel}` },
  ];

  function openFinish() {
    if (!schedule) {
      toast.error(scheduleError);
      return;
    }
    setError("");
    setDialog("save");
  }

  // First all sets, then the workout, the new template last. A retry safely repeats everything.
  async function save() {
    if (!schedule) return;
    setError("");
    const result = await send(async (): Promise<GymSaveResult> => {
      if (!(await store.flush())) return { ok: false, message: UNSAVED };
      const hasTemplate = session.template_id !== null;
      const saveResult = await saveGymLog(session.id, { ...schedule, difficulty, note, updateTemplate: updateTemplate && hasTemplate });
      if (!saveResult.ok || !updateTemplate || hasTemplate) return saveResult;
      const created = await saveSessionAsTemplate(session.id, session.title).catch(() => ({ ok: false as const, message: SAVE_ERROR }));
      if (created.ok) return saveResult;
      showLimit(created);
      return { ok: false, saved: true, message: `Trening jest zapisany, ale szablon nie powstał. ${created.message}` };
    });
    if (!result) return;
    if (result.ok) {
      forgetDraft();
      onDone();
      return;
    }
    if ("saved" in result && result.saved) setAlreadySaved(true);
    setError(result.message);
  }

  // Sets are already saved; the same save as "Zapisz trening" closes the new schedule and empty sets
  async function finishEditing() {
    if (!schedule) {
      toast.error(scheduleError);
      return;
    }
    const unchanged = schedule.date === sessionDay && schedule.start === sessionStart && schedule.durationMin === sessionMinutes && emptyCount === 0 && sets.length > 0;
    const result = await send(async (): Promise<{ ok: true } | GymSaveResult> => {
      if (!(await store.flush())) return { ok: false, message: UNSAVED };
      return unchanged ? { ok: true } : saveGymLog(session.id, { ...schedule, difficulty, note, updateTemplate: false });
    });
    if (result?.ok) {
      forgetDraft();
      onDone();
    } else if (result) toast.error(result.message);
  }

  async function cancel() {
    setWaiting(true);
    const result = await store.replaceAll(() => cancelGymLog(session.id));
    if (result.ok) {
      forgetDraft();
      onCancelled();
      // replace, because going back to a deleted draft would give a 404 page
      router.replace(backHref);
      return;
    }
    toast.error(result.message);
    setWaiting(false);
    setDialog(null);
  }

  async function changeTemplate(templateId: string | null) {
    setWaiting(true);
    const result = await store.replaceAll(() => switchDraftTemplate(session.id, templateId));
    setWaiting(false);
    setPendingTemplate(null);
    setInterrupted(!result.ok && result.message === INTERRUPTED_CHANGE);
    if (!result.ok) toast.error(result.message);
  }
  function pickTemplate(value: string) {
    // A click on the selected template gives an empty value
    if (value === "" && !interrupted) return;
    const templateId = value === "empty" ? null : value || session.template_id;
    if (store.filledCount > 0 || (added > 0 && !interrupted)) setPendingTemplate({ templateId });
    else void changeTemplate(templateId);
  }

  function afterExerciseSave(saved: CatalogItem, previous: CatalogItem | null) {
    setForm(null);
    if (previous) {
      // The note from the dialog replaces the text changed earlier in the field under the name
      if (previous.id) store.setNote(previous.id, saved.note);
      toast(`Zapisano „${saved.name}”`);
      return;
    }
    // A new exercise joins the workout together with those selected on the list
    const names = [...selected, saved.name];
    closePicker();
    for (const n of names) void store.addExercise(n);
    toast(`Dodano „${saved.name}” do treningu i do Ćwiczeń`);
  }

  function closePicker() {
    setDialog(null);
    setSelected([]);
  }

  const scheduleField = (label: string, hint: string, value: string, invalid: boolean, onPick: (v: string) => void) => (
    <label className="flex w-[120px] flex-none flex-col gap-1.5">
      <span className={cn(LBL, "leading-[14px]")}>{label}</span>
      <Input
        className={cn(INPUT, "h-8 text-[13px] md:text-[13px]")}
        autoComplete="off"
        placeholder={hint}
        value={value}
        aria-invalid={invalid}
        aria-describedby={invalid ? "schedule-error" : undefined}
        onChange={(e) => onPick(e.target.value)}
      />
    </label>
  );

  return (
    <div data-testid="gym" className="flex min-w-0 flex-col">
      <ModuleHeader
        ask
        title={session.title}
        webParent="Sport"
        webParentHref={backHref}
        webAction={
          <>
            <Button asChild variant="ghost" className="px-4">
              <Link href="/sport/szablony">Szablony</Link>
            </Button>
            {editing ? (
              <Button className="px-4" disabled={busy} onClick={() => void finishEditing()}>
                Gotowe
              </Button>
            ) : (
              <>
                <Button variant="outline" className={BTN} disabled={busy} onClick={() => (store.filledCount > 0 ? setDialog("discard") : void cancel())}>
                  Anuluj
                </Button>
                <Button className="gap-1.5 px-4 has-[>svg]:px-4" disabled={busy || store.doneCount === 0} onClick={openFinish}>
                  <Check aria-hidden="true" className="size-[15px]" />
                  Zapisz trening
                </Button>
              </>
            )}
          </>
        }
      />

      <div className="box-border flex w-full flex-col gap-5 px-7 pt-6 pb-10">
        <div className={cn("flex flex-wrap items-end justify-between gap-4 pb-4", ENTRANCE)}>
          <div className="min-w-0">
            <span className="kk">{`:: 01 · Sport · trening siłowy · ${editing ? "edycja" : "wpis"}`}</span>
            <h2 className="m-0 mt-1.5 -mb-1 truncate pb-1 font-[family-name:var(--font-dm-sans)] text-[44px] leading-[46px] font-medium tracking-[-.04em]">
              {session.title}
              {day && <span className="text-[#8a8a86]">{` / ${dayOfMonth(day)}`}</span>}
            </h2>
            <p className="m-0 mt-1.5 text-sm leading-5 text-[#52525b]">
              {[
                data.templateName ? `z szablonu ${data.templateName}` : "pusty trening",
                ...(day ? [`${LONG_DAYS[new Date(`${day}T00:00:00Z`).getUTCDay()]} ${fullDate(day)}`] : []),
                plPlural(exercises.length, "ćwiczenie", "ćwiczenia", "ćwiczeń"),
              ].join(" · ")}
            </p>
          </div>
          {/* Only a draft can change its template; a planned workout has it from the plan */}
          {session.draft && !editing && data.templates.length > 0 && (
            <div className="flex max-w-full min-w-0 items-center gap-2">
              <span className="kk flex-none whitespace-nowrap">Zacznij od szablonu</span>
              <ToggleGroup
                type="single"
                aria-label="Szablon"
                value={session.template_id ?? "empty"}
                onValueChange={pickTemplate}
                disabled={busy}
                className="min-w-0 divide-x divide-black/10 overflow-x-auto rounded-[6px] border border-black/10 bg-white shadow-xs"
              >
                {[...data.templates, { id: "empty", name: "Pusty" }].map((t) => (
                  <ToggleGroupItem key={t.id} value={t.id} className={cn(SEG, "max-w-[160px]")}>
                    <span className="truncate">{t.name}</span>
                  </ToggleGroupItem>
                ))}
              </ToggleGroup>
            </div>
          )}
        </div>

        <div className={ENTRANCE}>
          <SportReadouts goals={[]} month={readoutItems} label="Odczyt treningu" />
        </div>

        <div className="grid grid-cols-[minmax(0,1fr)_340px] items-start gap-4 max-[1100px]:grid-cols-1">
          {/* A value typed while saving or changing the template would be lost, so the fields are locked then */}
          <fieldset disabled={busy} className="m-0 flex min-w-0 flex-col gap-4 border-0 p-0">
            <section aria-label="Dane treningu" className={cn(CARD, "flex flex-wrap items-end gap-4 px-6 py-4 [animation-delay:40ms]", ENTRANCE)}>
              <span className="kk mr-1 self-center">
                :: <b>Dane treningu</b>
              </span>
              {scheduleField("Data", "dd.mm.rrrr", dateText, day === null || day > today, (v) => change({ dataTxt: v }))}
              {scheduleField("Start", "gg:mm", startText, startMin === null, (v) => change({ startTxt: v }))}
              {scheduleField("Czas trwania", "g:mm", durationText, minutes === null, (v) => change({ czasWpisany: v }))}
              {scheduleError && (
                <p id="schedule-error" role="alert" className={cn(FERR, "min-w-[160px] flex-1 self-center")}>
                  {scheduleError}
                </p>
              )}
            </section>

            {exercises.length === 0 && (
              <section aria-label="Pusty trening" className={cn(CARD, "flex flex-col items-center gap-2 p-7 text-center", ENTRANCE)}>
                <span aria-hidden="true" className="grid size-[42px] place-items-center rounded-[6px] bg-[#ecf5ee] text-[#2f5239]">
                  <Plus className="size-5" />
                </span>
                <b className="text-sm leading-5 font-semibold">Pusty trening</b>
                <span className="text-[13px] leading-[18px] text-[#52525b]">Dodaj pierwsze ćwiczenie, żeby zacząć zapisywać serie.</span>
                <Button className="h-8 px-3 text-[13.5px]" onClick={() => setDialog("add")}>
                  Dodaj ćwiczenie
                </Button>
              </section>
            )}

            {exercises.map((e, i) => (
              <ExerciseCard
                key={e.id}
                data={data}
                store={store}
                exercise={e}
                index={i}
                meta={exerciseMeta(e.name)}
                record={records.some((r) => r.id === e.id)}
                onEdit={() => {
                  const item = catalog.find((k) => k.id === e.id);
                  if (item) setForm({ item: { ...item, note: store.noteOf(e.id) } });
                }}
                className={ENTRANCE}
              />
            ))}

            {exercises.length > 0 && (
              <button
                type="button"
                onClick={() => setDialog("add")}
                className="flex h-11 cursor-pointer items-center justify-center gap-2 rounded-[12px] border-[1.5px] border-dashed border-black/10 bg-white text-sm font-medium text-[#52525b] outline-none hover:border-[#3f7350] hover:bg-[#f6faf7] hover:text-[#2f5239] focus-visible:shadow-focus"
              >
                <Plus aria-hidden="true" className="size-4" />
                Dodaj ćwiczenie
              </button>
            )}
            <p className="m-0 text-[12.5px] leading-[18px] text-muted-foreground">
              „Poprzednio” to ta sama seria z ostatniego treningu — kliknij, żeby ją skopiować. Literka serii zmienia jej typ: R rozgrzewka, D drop set, F do
              upadku. Puste serie nie zostaną zapisane.
            </p>
          </fieldset>

          <aside aria-label="Panel treningu" className="flex min-w-0 flex-col gap-4">
            {exercises.length > 0 && (
              <section aria-label="Postęp ćwiczeń" className={cn(CARD, "[animation-delay:100ms]", ENTRANCE)}>
                <div className={HEADER}>
                  <span className="kk">
                    <b>Ćwiczenia</b>
                  </span>
                  <span className="kk">{`${filledExercises} z ${exercises.length} wpisane`}</span>
                </div>
                <ul className="m-0 list-none px-6 py-1">
                  {exercises.map((e) => {
                    const filled = e.sets.filter((s) => s.done).length;
                    return (
                      <li key={e.id} className="flex h-12 items-center gap-4 border-t border-black/[.07] first:border-t-0">
                        <ExerciseIcon name={e.name} group={exerciseMeta(e.name)?.group ?? "Inne"} />
                        <span className="min-w-0 flex-1">
                          <span className="mb-[5px] block truncate text-[13.5px] leading-5">{e.name}</span>
                          <span aria-hidden="true" className="block h-1.5 overflow-hidden rounded-full bg-black/[.06]">
                            <i
                              className="block h-full rounded-full bg-[#3f7350] transition-[width] duration-500 motion-reduce:transition-none"
                              style={{ width: `${(filled / e.sets.length) * 100}%` }}
                            />
                          </span>
                        </span>
                        <span className="w-9 flex-none text-right font-mono text-[12.5px] tabular-nums">{`${filled}/${e.sets.length}`}</span>
                      </li>
                    );
                  })}
                </ul>
              </section>
            )}

            {last && (
              <section aria-label="Objętość treningów" className={cn(CARD, "[animation-delay:140ms]", ENTRANCE)}>
                <div className={HEADER}>
                  <span className="kk min-w-0 truncate">
                    <b>Objętość</b> · {session.title}
                  </span>
                  <span className="kk whitespace-nowrap">{`${bars.length} ostatnich`}</span>
                </div>
                <div
                  role="img"
                  aria-label={`Objętość ostatnich treningów ${session.title}: ${bars.map((s) => `${s.day} ${formatVolume(s.kg)} kg`).join(", ")}`}
                  className="grid h-40 items-end gap-2 px-6 pt-4 pb-2"
                  style={{ gridTemplateColumns: `repeat(${bars.length}, minmax(0, 1fr))` }}
                >
                  {bars.map((s) => (
                    <div key={s.id} className="flex h-full flex-col items-center justify-end gap-1 font-mono text-[11px] leading-5 whitespace-nowrap tabular-nums">
                      <span>{s.kg > 0 ? `${(s.kg / 1000).toFixed(1).replace(".", ",")} t` : "—"}</span>
                      <i
                        className={cn(
                          "block w-full max-w-[34px] rounded-[4px_4px_2px_2px] transition-[height] duration-500 motion-reduce:transition-none",
                          s.id === session.id ? "bg-[#3f7350]" : "bg-[#c9dccd]",
                        )}
                        style={{ height: `${Math.max(4, (s.kg / max) * 100)}%` }}
                      />
                      <span className="text-[#52525b]">{s.day}</span>
                    </div>
                  ))}
                </div>
                <p className="m-0 px-6 pb-4 text-[12.5px] leading-[18px] text-muted-foreground">
                  {volume < last.kg
                    ? `Do poprzedniego wyniku brakuje ${formatVolume(last.kg - volume)} kg.`
                    : previous.every((p) => volume >= p.kg)
                      ? `Najwyższa objętość z ostatnich ${bars.length} treningów.`
                      : `O ${formatVolume(volume - last.kg)} kg więcej niż ostatnio.`}
                </p>
              </section>
            )}

            {(last || session.template_id || exercises.some((e) => !isTempId(e.id))) && (
              <section aria-label="Skróty" className={cn(CARD, "[animation-delay:180ms]", ENTRANCE)}>
                <div className={HEADER}>
                  <span className="kk">
                    <b>Skróty</b>
                  </span>
                </div>
                <div className="flex flex-col px-6 py-1 [&>a]:flex [&>a]:h-10 [&>a]:items-center [&>a]:border-t [&>a]:border-black/[.07] [&>a]:text-[13.5px] [&>a]:text-foreground [&>a]:no-underline [&>a:first-child]:border-t-0 [&>a:hover]:text-[#2f5239]">
                  {last && <Link href={`/sport/trening/${last.id}`}>Podsumowanie ostatniego treningu →</Link>}
                  {exercises
                    .filter((e) => !isTempId(e.id))
                    .slice(0, 1)
                    .map((e) => (
                      <Link key={e.id} href={`/sport/cwiczenia/${e.id}`}>
                        <span className="truncate">{`${e.name} — rekordy →`}</span>
                      </Link>
                    ))}
                  {session.template_id && <Link href={`/sport/szablony/${session.template_id}`}>{`Edytuj szablon ${data.templateName ?? ""} →`}</Link>}
                </div>
              </section>
            )}
          </aside>
        </div>
      </div>

      {dialog === "add" && (
        <ExercisePickDialog
          catalog={catalog}
          inWorkout={exercises.map((e) => e.name)}
          selected={selected}
          onSelect={setSelected}
          onClose={closePicker}
          onAdd={(names) => {
            closePicker();
            for (const n of names) void store.addExercise(n);
          }}
          onNew={(name, group) => setForm({ item: null, name, group })}
        />
      )}
      {form && (
        <ExerciseDialog
          {...form}
          used={[...sets, ...data.history.flatMap((h) => h.sets)].some((s) => s.exercise_id === form.item?.id && s.done)}
          catalog={catalog}
          saveLabel="Dodaj do treningu"
          // A change of measurement clears unfinished sets in the database, so a late save must not come after it
          flush={async () => {
            if (!form.item || (await store.flush())) return true;
            toast.error(UNSAVED);
            return false;
          }}
          onSaved={afterExerciseSave}
          onClose={() => setForm(null)}
        />
      )}
      {dialog === "save" && (
        <FinishDialog
          description={`${session.title} · ${day ? shortDay(day) : "—"} · ${startLabel} · ${durationLabel} h`}
          stats={[
            ["Objętość", `${formatVolume(volume)} kg`],
            ["Serie", `${store.doneCount}/${store.totalCount}`],
            ["Ćwiczenia", String(exercises.filter((e) => e.sets.some((s) => s.done)).length)],
            ["Czas", `${durationLabel} h`],
            ["Kcal", minutes === null ? "podaj czas" : kcal === null ? "—" : `≈ ${kcal}`],
          ]}
          records={records.map((r) => r.text)}
          empty={emptyCount}
          difficulty={difficulty}
          onDifficulty={(v) => change({ trudnosc: v })}
          note={note}
          onNote={(v) => change({ notatka: v })}
          templateName={session.template_id === null ? null : (data.templateName ?? "")}
          template={updateTemplate}
          onTemplate={(v) => change({ szablon: v })}
          newTemplateName={session.title}
          error={error}
          pending={pending}
          onCancel={() => setDialog(null)}
          onFinish={() => void save()}
        />
      )}
      {dialog === "discard" && (
        <SportDialog
          alert
          title="Odrzucić trening?"
          description={`Wpisane serie (${store.filledCount}) nie zostaną zapisane.${
            session.draft ? "" : session.template_id ? " Trening zostanie w planie." : " Trening zostanie w planie, ale usunięte ćwiczenia i serie nie wrócą."
          }`}
          cancelLabel="Wróć"
          pending={waiting}
          onClose={() => setDialog(null)}
          actions={
            <Button className={BTN_RED} disabled={waiting} onClick={() => void cancel()}>
              Odrzuć trening
            </Button>
          }
        />
      )}
      {pendingTemplate && (
        <SportDialog
          alert
          title="Zmienić szablon?"
          description={`${store.filledCount > 0 ? `Wpisane serie (${store.filledCount}) przepadną` : `Dodane ćwiczenia (${added}) znikną`}${
            pendingTemplate.templateId === null ? " i zostanie pusty trening." : ", a ćwiczenia będą takie jak w wybranym szablonie."
          }`}
          cancelLabel="Wróć"
          pending={waiting}
          onClose={() => setPendingTemplate(null)}
          actions={
            <Button className={BTN_RED} disabled={waiting} onClick={() => void changeTemplate(pendingTemplate.templateId)}>
              Zmień szablon
            </Button>
          }
        />
      )}
    </div>
  );
}
