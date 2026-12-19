"use client";

import { useEffect, useRef, useState } from "react";
import { CalendarIcon, ChartLineIcon, ChevronDownIcon } from "lucide-react";
import { Dialog as DialogPrimitive, Popover as PopoverPrimitive } from "radix-ui";
import { toast } from "sonner";

import { DatePicker, TimePicker } from "@/components/controls";
import type { IsoDate } from "@/components/controls/calendar-math";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent } from "@/components/ui/popover";
import { Select, SelectContent, SelectItem, SelectTrigger } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { setBlockTasks, undoBlockTasks, type BlockTasksUndo } from "@/features/projects/block-tasks";
import type { NewCategory } from "@/features/categories/category-dialog";
import type { ProjectOption } from "@/features/projects/load-projects";
import type { StartInsight } from "@/features/today/insight-model";
import type { ActionResult } from "@/lib/action-result";
import { formatClockTime } from "@/lib/time/timezones";
import { cn } from "@/lib/utils";
import { changeOccurrence, createBlock } from "./actions";
import { loadBlockInsight } from "./insight-actions";
import type { BlockProject, CalendarData, CategoryRow } from "./load-calendar";
import { NewCategoryDialog } from "./new-category-dialog";
import type { Recurrence } from "./occurrences";
import { LIST, OPTION, SELECT_FIELD, ProjectField } from "./project-field";
import { ProjectTaskField, useTaskOptions, tasksText } from "./project-task-list";
import { describeRecurrence, repeatsText } from "./recurrence-text";
import { ScopeDialog } from "./scope-dialog";
import {
  DAY_CHANGE_NOT_FOLLOWING,
  DAY_CHANGE_WEEKLY_ONLY,
  type BlockPatch,
  type Scope,
} from "./scope";
import { normalizeSeriesStart } from "./series-start";
import { addDays, weekdayOf } from "./view-range";

export type BlockDialogInitial = {
  title: string;
  categoryId: string | null;
  date: IsoDate;
  startMin: number;
  durationMin: number;
  recurrence: Recurrence | null;
  note: string;
  remind: boolean;
  // The project the dialog opens with: the block's current one, or the one from "Zaplanuj blok"
  project?: BlockProject | null;
  // Edit only: the block and the ORIGINAL date of the occurrence (the block may have been moved)
  blockId?: string;
  occurrenceDate?: IsoDate;
  // Editing a series: only on the first occurrence can "To i następne" change the day
  firstOccurrence?: boolean;
};

type Repeat = "none" | "daily" | "weekdays" | "weekly" | "custom";

const REPEAT_OPTIONS: { value: Repeat; label: string }[] = [
  { value: "none", label: "Nie powtarza się" },
  { value: "daily", label: "Codziennie" },
  { value: "weekdays", label: "W dni robocze" },
  { value: "weekly", label: "Co tydzień" },
  { value: "custom", label: "W wybrane dni" },
];
const WEEKDAYS_TWO_LETTER = ["Pn", "Wt", "Śr", "Cz", "Pt", "Sb", "Nd"];
const WEEKDAYS = ["Poniedziałek", "Wtorek", "Środa", "Czwartek", "Piątek", "Sobota", "Niedziela"];
const WEEKDAYS_SHORT = ["pon.", "wt.", "śr.", "czw.", "pt.", "sob.", "niedz."];
const MONTHS_SHORT = ["sty", "lut", "mar", "kwi", "maj", "cze", "lip", "sie", "wrz", "paź", "lis", "gru"];

const LABEL = "block font-mono text-[11px] font-normal tracking-[.07em] text-muted-foreground uppercase";
const CHIP =
  "h-[30px] gap-1.5 rounded-[6px] border border-black/10 bg-white px-2.5 text-[13px] font-medium text-[#3f3f46] shadow-xs hover:bg-[#f4f4f5] hover:text-[#3f3f46] focus-visible:ring-0 focus-visible:shadow-focus";
const WEEKDAY_BUTTON =
  "h-10 w-full min-w-0 rounded-[6px] p-0 text-[13px] font-medium text-[#52525b] transition-colors hover:bg-white hover:text-[#18181b] focus-visible:ring-0 focus-visible:shadow-focus data-[state=on]:bg-[#3f7350] data-[state=on]:font-semibold data-[state=on]:text-white data-[state=on]:shadow-[0_1px_2px_rgba(16,24,40,.15)]";
const PICKER =
  "h-9 rounded-[6px] border-black/10 px-2.5 text-[13px] font-semibold shadow-none hover:border-[#c4c4cc] aria-expanded:border-[#3f7350] aria-expanded:shadow-[0_0_0_3px_rgba(63,115,80,.15)]";
const INVALID = "border-[#d92d20] shadow-[0_0_0_3px_rgba(217,45,32,.12)]";
const BTN = "h-9 rounded-[6px] border-black/10 bg-white px-4 shadow-xs hover:bg-[#f4f4f5] hover:text-foreground";
const BTN_P = "h-9 rounded-[6px] px-4 hover:bg-[#27272a]";

function toTime(minutes: number): string {
  return `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
}
function fromTime(value: string): number {
  const [h, m] = value.split(":").map(Number);
  return h * 60 + m;
}

export function BlockDialog({
  mode,
  initial,
  categories,
  projects,
  projectCategoryId = null,
  clock,
  weekStart,
  today,
  onCategoryCreated,
  onSaved,
  onCancel,
  onUndone,
}: {
  mode: "create" | "edit";
  initial: BlockDialogInitial;
  categories: CategoryRow[];
  projects: CalendarData["projects"];
  // The remembered projects category; null = the one named "Projekty"
  projectCategoryId?: string | null;
  clock: "24" | "12";
  weekStart: "mon" | "sun";
  today: IsoDate;
  onCategoryCreated?: (category: NewCategory) => void;
  onSaved: () => void;
  onCancel: () => void;
  onUndone?: () => void;
}) {
  const [step, setStep] = useState<"form" | "scope">("form");
  const [categoryOpen, setCategoryOpen] = useState(false);
  const [dayOpen, setDayOpen] = useState(false);
  const [title, setTitle] = useState(initial.title);
  const [categoryId, setCategoryId] = useState(initial.categoryId);
  const [selectedProject, setSelectedProject] = useState<ProjectOption | null>(initial.project ?? null);
  const [date, setDate] = useState(initial.date);
  const [startMin, setStartMin] = useState(initial.startMin);
  const [endMin, setEndMin] = useState(initial.startMin + initial.durationMin);
  const [note, setNote] = useState(initial.note);
  const [remind, setRemind] = useState(initial.remind);
  // The reminder is on by default, so on its own it does not expand this section
  const [moreOpen, setMoreOpen] = useState(initial.note !== "");
  const [added, setAdded] = useState<NewCategory[]>([]);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [saveTried, setSaveTried] = useState(false);
  // Guards against a double save (two quick clicks before the pending state refreshes)
  const savingRef = useRef(false);
  // A failed load means no warning
  const [insight, setInsight] = useState<StartInsight | null>(null);
  useEffect(() => {
    let active = true;
    loadBlockInsight()
      .then((result) => {
        if (active && result.ok) setInsight(result.insight);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const initialRepeat: Repeat = initial.recurrence?.freq ?? "none";
  const initialWeekdays = initial.recurrence?.byWeekday ?? [weekdayOf(initial.date)];
  const initialUntil = initial.recurrence?.until ?? null;
  const [repeat, setRepeat] = useState<Repeat>(initialRepeat);
  const [weekdays, setWeekdays] = useState<number[]>(initialWeekdays);
  const [until, setUntil] = useState<IsoDate | null>(initialUntil);

  const durationMin = endMin - startMin;
  const recurrence: Recurrence | null =
    repeat === "none"
      ? null
      : {
          freq: repeat,
          ...(repeat === "custom"
            ? { byWeekday: [...weekdays].sort((a, b) => a - b) }
            : {}),
          ...(until ? { until } : {}),
        };

  const categoryOptions = [
    ...categories
      .filter((c) => !c.is_system)
      .map((c) => ({ id: c.id, name: c.name, color: c.color })),
    ...added.filter((d) => !categories.some((c) => c.id === d.id)),
  ];

  // The block's current project stays in the list even when it is on hold or finished
  const projectOptions: ProjectOption[] =
    initial.project && !projects.some((p) => p.id === initial.project?.id) ? [...projects, initial.project] : projects;
  // The project field is shown only with the projects category. An older block that has a project in another category
  // shows it too until the category changes, so that a plain edit does not unlink the project; changing the category
  // unlinks it on save. Without a projects category the field is always shown, otherwise there would be no way to link
  // a project.
  const projectsCategory = (categoryOptions.find((c) => c.id === projectCategoryId) ?? categoryOptions.find((c) => c.name.trim().toLowerCase() === "projekty"))?.id;
  const showProject =
    projectOptions.length > 0 &&
    (projectsCategory === undefined || categoryId === projectsCategory || (Boolean(initial.project) && categoryId === initial.categoryId));
  const project = showProject ? selectedProject : null;
  const projectChanged = project?.id !== initial.project?.id;

  // null = selection untouched, so the tasks this occurrence already has
  const taskOptions = useTaskOptions(
    project?.id ?? null,
    initial.blockId ? { blockId: initial.blockId, date: initial.occurrenceDate ?? initial.date } : null,
  );
  const [selectedTasks, setSelectedTasks] = useState<{ project: string; ids: string[] } | null>(null);
  const pinned = taskOptions?.ok ? taskOptions.pinned : [];
  const tasks = project && selectedTasks?.project === project.id ? selectedTasks.ids : pinned;
  const tasksChanged = taskOptions?.ok === true && (tasks.length !== pinned.length || tasks.some((id) => !pinned.includes(id)));
  // A past block remembers its tasks, so the list no longer changes
  const blockOver = taskOptions?.ok === true && (date < taskOptions.today || (date === taskOptions.today && endMin <= taskOptions.nowMin));

  function dayText(d: IsoDate): string {
    const year = d.slice(0, 4) === today.slice(0, 4) ? "" : ` ${d.slice(0, 4)}`;
    return `${WEEKDAYS_SHORT[weekdayOf(d) - 1]} ${Number(d.slice(8))} ${MONTHS_SHORT[Number(d.slice(5, 7)) - 1]}${year}`;
  }
  const timeText = (min: number) => formatClockTime(Math.floor(min / 60), min % 60, clock);
  const h = Math.floor(durationMin / 60);
  const m = durationMin % 60;
  const durationText = durationMin <= 0 ? "" : `${h ? `${h} h` : ""}${h && m ? " " : ""}${m ? `${m} min` : ""}`;

  const titleError = saveTried && title.trim() === "";
  const tooShort = durationMin < 15;
  const best = insight?.ready && !tooShort ? insight.best : null;
  const timeHint: "warn" | "good" | null = !best
    ? null
    : startMin >= 1080 && insight?.evening && insight.evening.rate < best.rate
      ? "warn"
      : startMin >= best.from * 60 && startMin < best.to * 60
        ? "good"
        : null;
  let fieldsError = "";
  if (durationMin <= 0) fieldsError = "Godzina „Do” musi być później niż „Od”.";
  else if (tooShort) fieldsError = "Koniec musi być co najmniej 15 minut po początku.";
  else if (until && until < date)
    fieldsError = "Koniec powtarzania nie może być przed początkiem.";
  const canSave =
    title.trim() !== "" &&
    fieldsError === "" &&
    !(repeat === "custom" && weekdays.length === 0) &&
    !pending;

  const recurring = initial.recurrence !== null;
  const repeatChanged =
    repeat !== initialRepeat ||
    until !== initialUntil ||
    (repeat === "custom" && [...weekdays].sort().join() !== [...initialWeekdays].sort().join());
  // An "only this" exception does not store the category, project, note, reminder or repetition
  const needsSeriesScope =
    categoryId !== initial.categoryId ||
    projectChanged ||
    note !== initial.note ||
    remind !== initial.remind ||
    repeatChanged;

  // null = there was nothing to change
  async function saveTasks(blockId: string, day: IsoDate): Promise<{ count: number; undo: BlockTasksUndo } | null> {
    // A new day or repetition deletes the lists of the days that fell out: pinned tasks move to the new occurrence
    const assign = !blockOver && (tasksChanged || (pinned.length > 0 && (repeatChanged || (recurring && date !== initial.date))));
    if (!assign && !(projectChanged && initial.blockId && initial.project)) return null;
    const result = await setBlockTasks({ blockId, date: day, taskIds: assign ? tasks : pinned, mode: "set" }).catch(() => null);
    if (result?.ok) return { count: result.added, undo: result.undo };
    toast.error(`Blok zapisany, ale zadania z projektu nie. ${result?.message ?? ""}`.trim());
    return null;
  }

  async function saveEdit(scope: Scope) {
    const patch: BlockPatch = {};
    if (title.trim() !== initial.title) patch.title = title.trim();
    if (categoryId !== initial.categoryId) patch.categoryId = categoryId;
    // An unchanged project is not sent, so that it keeps its origin
    if (projectChanged) patch.project = project && { id: project.id, origin: "calendar" };
    if (note !== initial.note) patch.note = note;
    if (remind !== initial.remind) patch.remind = remind;
    if (date !== initial.date) patch.date = date;
    if (startMin !== initial.startMin) patch.startMin = startMin;
    if (durationMin !== initial.durationMin) patch.durationMin = durationMin;
    if (repeatChanged) patch.recurrence = recurrence;

    // Undo only where reversing is simple: a one-off block without a repetition change, and "only this" (an exception).
    // "Following" and "all" split the series or delete tasks of occurrences outside it, so they cannot be undone.
    const canUndo = (!recurring && !repeatChanged) || (recurring && scope === "this");
    const undoPatch: BlockPatch = {};
    if (patch.title !== undefined) undoPatch.title = initial.title;
    if (patch.categoryId !== undefined) undoPatch.categoryId = initial.categoryId;
    if (patch.project !== undefined) undoPatch.project = initial.project ? { id: initial.project.id, origin: initial.project.origin } : null;
    if (patch.note !== undefined) undoPatch.note = initial.note;
    if (patch.remind !== undefined) undoPatch.remind = initial.remind;
    if (patch.date !== undefined) undoPatch.date = initial.date;
    if (patch.startMin !== undefined) undoPatch.startMin = initial.startMin;
    if (patch.durationMin !== undefined) undoPatch.durationMin = initial.durationMin;
    // A moved one-off block has its occurrence under the new date, an exception under the original one
    const savedDate = recurring ? (initial.occurrenceDate ?? initial.date) : date;

    if (savingRef.current) return;
    savingRef.current = true;
    setPending(true);
    setError("");
    let result: Awaited<ReturnType<typeof changeOccurrence>>;
    let pinResult: Awaited<ReturnType<typeof saveTasks>> = null;
    try {
      // Tasks alone do not change the block
      result =
        recurring && Object.keys(patch).length === 0
          ? { ok: true }
          : await changeOccurrence({
              blockId: initial.blockId ?? "",
              date: initial.occurrenceDate ?? initial.date,
              scope,
              patch,
            });
      // "Following" moves this occurrence to the new series, and a change of day or repetition changes its date
      if (result.ok) pinResult = await saveTasks(result.id ?? initial.blockId ?? "", result.date ?? initial.occurrenceDate ?? initial.date);
    } finally {
      savingRef.current = false;
      setPending(false);
    }
    if (!result.ok) {
      // The error (for example a repetition without this day) is shown in the form, where it can be fixed
      setError(result.message);
      setStep("form");
      return;
    }
    // A hidden category hides the block from the calendar, so say where it went
    const hiddenCategory = categories.find((c) => c.id === categoryId && c.hidden);
    const occurrenceDay = initial.occurrenceDate ?? initial.date;
    const scopeText = {
      this: `tylko ${dayText(occurrenceDay)}`,
      following: `od ${Number(occurrenceDay.slice(8))} ${MONTHS_SHORT[Number(occurrenceDay.slice(5, 7)) - 1]}`,
      all: "wszystkie wystąpienia",
    }[scope];
    toast(
      hiddenCategory
        ? `Blok zapisany w ukrytej kategorii „${hiddenCategory.name}”.`
        : `Zapisano „${title.trim()}”${recurring ? ` · ${scopeText}` : ""}`,
      // One toast id per block: a new edit replaces the previous toast, so an old Undo cannot overwrite a newer change.
      // Sonner merges the data of toasts with the same id, so no Undo has to be an explicit `action: undefined`
      // (otherwise the old one would stay).
      {
        id: `edit-block-${initial.blockId ?? ""}`,
        ...(canUndo && (Object.keys(undoPatch).length > 0 || pinResult)
          ? {
              action: {
                label: "Cofnij",
                onClick: () => {
                  // Tasks first: their rows remember the date the block is on now
                  void (async () => {
                    const tasksUndone = pinResult ? await undoBlockTasks(pinResult.undo) : { ok: true as const };
                    if (!tasksUndone.ok || Object.keys(undoPatch).length === 0) return tasksUndone;
                    return changeOccurrence({
                      blockId: initial.blockId ?? "",
                      date: savedDate,
                      scope: recurring ? "this" : "all",
                      patch: undoPatch,
                      undo: true,
                    });
                  })().then((result) => {
                    if (result.ok) onUndone?.();
                    else toast.error(result.message);
                  });
                },
              },
            }
          : { action: undefined }),
      },
    );
    onSaved();
  }

  async function save() {
    if (title.trim() === "") {
      setSaveTried(true);
      return;
    }
    if (!canSave) return;
    if (mode === "edit") {
      const blockChanged = title.trim() !== initial.title || date !== initial.date || startMin !== initial.startMin || durationMin !== initial.durationMin || needsSeriesScope;
      if (recurring) {
        // Tasks go to a single occurrence, so without block changes there is nothing to ask about
        if (!blockChanged && tasksChanged) await saveEdit("this");
        else setStep("scope");
        return;
      }
      await saveEdit("all");
      return;
    }
    if (savingRef.current) return;
    savingRef.current = true;
    setPending(true);
    setError("");
    let result: ActionResult;
    let pinResult: Awaited<ReturnType<typeof saveTasks>> = null;
    try {
      result = await createBlock({
        title: title.trim(),
        categoryId,
        date,
        startMin,
        durationMin,
        recurrence,
        note,
        remind,
        project: project
          ? { id: project.id, origin: !projectChanged && initial.project?.origin === "project" ? "project" : "calendar" }
          : undefined,
      });
      if (result.ok && result.id) pinResult = await saveTasks(result.id, normalizeSeriesStart(date, recurrence));
    } finally {
      savingRef.current = false;
      setPending(false);
    }
    if (!result.ok) {
      setError(result.message);
      return;
    }
    const hiddenCategory = categories.find((c) => c.id === categoryId && c.hidden);
    const id = result.id;
    // Undo deletes the whole new block (a series from its first day)
    const seriesStart = normalizeSeriesStart(date, recurrence);
    toast(
      hiddenCategory
        ? `Blok zapisany w ukrytej kategorii „${hiddenCategory.name}”.`
        : `Dodano „${title.trim()}” · ${dayText(date)} ${timeText(startMin)}${recurrence ? " · powtarza się" : ""}${project ? ` · ${project.title}` : ""}${pinResult ? ` · ${tasksText(pinResult.count)}` : ""}`,
      id
        ? {
            // The same id as for an edit: a later edit replaces this toast, a drag or a delete hides it
            id: `edit-block-${id}`,
            action: {
              label: "Cofnij",
              onClick: () => {
                void (async () => {
                  // Moved tasks return to their blocks before this one disappears together with its list
                  const tasksUndone = pinResult ? await undoBlockTasks(pinResult.undo) : { ok: true as const };
                  return tasksUndone.ok ? changeOccurrence({ blockId: id, date: seriesStart, scope: "all", delete: true, discard: true }) : tasksUndone;
                })().then((result) => {
                  if (result.ok) onUndone?.();
                  else toast.error(result.message);
                });
              },
            },
          }
        : undefined,
    );
    onSaved();
  }

  if (step === "scope" && initial.recurrence) {
    const changes = [
      date !== initial.date ? `nowy dzień: ${WEEKDAYS_SHORT[weekdayOf(date) - 1]}` : null,
      startMin !== initial.startMin || durationMin !== initial.durationMin
        ? `nowa godzina: ${timeText(startMin)}–${timeText(endMin)}`
        : null,
      title.trim() !== initial.title ? `nowy tytuł: „${title.trim()}”` : null,
      categoryId !== initial.categoryId
        ? `kategoria: ${categoryOptions.find((c) => c.id === categoryId)?.name ?? "bez kategorii"}`
        : null,
      projectChanged ? (project ? `projekt: ${project.title}` : "bez projektu") : null,
    ].filter(Boolean);
    return (
      <ScopeDialog
        subtitle={`„${initial.title}” powtarza się ${repeatsText(initial.recurrence)}${changes.length ? ` · ${changes.join(", ")}` : ""}.`}
        date={initial.occurrenceDate ?? initial.date}
        timeLabel={`${timeText(initial.startMin)}–${timeText(initial.startMin + initial.durationMin)}`}
        disableThis={
          projectChanged
            ? "Kategoria, projekt, notatka i przypomnienie zmieniają się dla całej serii."
            : needsSeriesScope
              ? "Kategoria, notatka i przypomnienie zmieniają się dla całej serii."
              : undefined
        }
        note={
          !projectChanged
            ? undefined
            : project
              ? "„Wszystkie wystąpienia” dolicza do projektu także minione, zrobione bloki."
              : "„Wszystkie wystąpienia” odejmuje od projektu także minione bloki."
        }
        // Another day: a daily or weekdays series allows only "only this", other series allow "following" only on the
        // first occurrence (the same rules as in planScopeChange)
        disableFollowing={
          date === initial.date
            ? undefined
            : repeat === "daily" || repeat === "weekdays"
              ? DAY_CHANGE_WEEKLY_ONLY
              : !initial.firstOccurrence
                ? DAY_CHANGE_NOT_FOLLOWING
                : undefined
        }
        disableAll={
          date !== initial.date && (repeat === "daily" || repeat === "weekdays")
            ? DAY_CHANGE_WEEKLY_ONLY
            : undefined
        }
        pending={pending}
        error={error}
        onPick={saveEdit}
        onCancel={() => setStep("form")}
      />
    );
  }

  const [dateYear, dateMonth, dateDay] = date.split("-").map(Number);
  const [todayYear, todayMonth, todayDay] = today.split("-").map(Number);
  function pickDay(d: IsoDate) {
    setDate(d);
    setDayOpen(false);
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onCancel()}>
      <DialogContent className="flex max-h-[calc(100vh-48px)] w-[min(540px,calc(100vw-32px))] flex-col gap-0 rounded-[10px] border-black/[.07] p-0 text-sm shadow-[0_10px_15px_-3px_rgba(0,0,0,.1),0_4px_6px_-4px_rgba(0,0,0,.1)] sm:max-w-none">
        <div className="flex-none px-5 pt-5 pr-14 pb-1">
          <DialogTitle className="m-0 mb-0.5 text-lg leading-6 tracking-[-.01em]">
            {mode === "create" ? "Nowy blok" : "Edytuj blok"}
          </DialogTitle>
          <DialogPrimitive.Description className="m-0 text-[13px] leading-[18px] text-[#52525b]">
            {mode === "create"
              ? "Zarezerwuj czas na jedną rzecz. Zadania dodasz w bloku."
              : recurring
                ? "To blok cykliczny — przy zapisie zapytamy, których wystąpień dotyczy zmiana."
                : "Blok jednorazowy."}
          </DialogPrimitive.Description>
        </div>

        <div className="flex min-h-0 flex-col gap-2 overflow-y-auto px-5 py-3.5">
          <div className="mb-1.5 flex flex-col gap-1.5">
            <label className="flex flex-col gap-1.5">
              <span className={LABEL}>Tytuł</span>
              <Input
                value={title}
                maxLength={120}
                autoFocus
                placeholder="np. Nauka C#"
                aria-invalid={titleError}
                aria-describedby={titleError ? "title-error" : undefined}
                onChange={(e) => setTitle(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key !== "Enter" || e.nativeEvent.isComposing) return;
                  e.preventDefault();
                  void save();
                }}
                className={cn("h-9 rounded-[6px] text-sm", titleError && INVALID)}
              />
            </label>
            {titleError && (
              <span id="title-error" className="text-xs text-[#b42318]">
                Podaj tytuł bloku.
              </span>
            )}
          </div>

          <div className="mb-1.5 flex flex-col gap-1.5">
            <span className={LABEL}>Kategoria</span>
            <div className="flex flex-wrap gap-1.5">
              <ToggleGroup
                type="single"
                aria-label="Kategoria"
                value={categoryId ?? ""}
                // A second click clears the selection (a block without a category)
                onValueChange={(v) => setCategoryId(v || null)}
                spacing={1.5}
                className="flex-wrap"
              >
                {categoryOptions.map((c) => (
                  <ToggleGroupItem
                    key={c.id}
                    value={c.id}
                    className={cn(
                      CHIP,
                      "data-[state=on]:border-[#18181b] data-[state=on]:bg-white data-[state=on]:text-[#18181b] data-[state=on]:shadow-[0_0_0_1px_#18181b]",
                    )}
                  >
                    <span aria-hidden="true" className="size-[7px] flex-none rounded-full" style={{ background: c.color }} />
                    {c.name}
                  </ToggleGroupItem>
                ))}
              </ToggleGroup>
              <Button
                type="button"
                variant="outline"
                aria-haspopup="dialog"
                onClick={() => setCategoryOpen(true)}
                className={cn(CHIP, "border-dashed text-[#52525b]")}
              >
                + Nowa
              </Button>
            </div>
          </div>

          {showProject && <ProjectField options={projectOptions} value={project} onChange={setSelectedProject} />}
          {project && taskOptions?.ok && taskOptions.options.length > 0 && !blockOver && (
            <ProjectTaskField
              options={taskOptions.options}
              selected={tasks}
              onToggle={(id) => setSelectedTasks({ project: project.id, ids: tasks.includes(id) ? tasks.filter((x) => x !== id) : [...tasks, id] })}
              series={repeat === "none" ? null : mode === "create" ? "Trafią do pierwszego terminu, nie do każdego powtórzenia." : "Trafią tylko do tego terminu, nie do każdego powtórzenia."}
            />
          )}

          <div className="mb-0.5 flex items-end gap-2.5">
            <div className="flex min-w-0 flex-col gap-1.5">
              <span className={LABEL}>Dzień</span>
              <Popover open={dayOpen} onOpenChange={setDayOpen}>
                <PopoverPrimitive.Trigger asChild>
                  <Button type="button" variant="outline" aria-label="Dzień" className={cn(PICKER, "gap-2")}>
                    <CalendarIcon aria-hidden="true" className="size-3.5 text-muted-foreground" />
                    <b className="font-semibold tabular-nums">{dayText(date)}</b>
                    <ChevronDownIcon aria-hidden="true" className="size-3.5 text-muted-foreground" />
                  </Button>
                </PopoverPrimitive.Trigger>
                {/* The popover is outside the dialog box (a portal), so it does not force scrolling */}
                <PopoverContent align="start" aria-label="Wybierz dzień" className="w-auto rounded-[8px] border-black/[.07] p-2.5 shadow-[0_10px_15px_-3px_rgba(0,0,0,.1),0_4px_6px_-4px_rgba(0,0,0,.1)]">
                  <Calendar
                    mode="single"
                    required
                    selected={new Date(dateYear, dateMonth - 1, dateDay)}
                    defaultMonth={new Date(dateYear, dateMonth - 1, dateDay)}
                    today={new Date(todayYear, todayMonth - 1, todayDay)}
                    weekStartsOn={weekStart === "sun" ? 0 : 1}
                    onSelect={(d) =>
                      d &&
                      pickDay(
                        `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}` as IsoDate,
                      )
                    }
                    className="p-0"
                    classNames={{
                      today: "rounded-md shadow-[inset_0_0_0_1px_#3f7350] text-[#2f5239] font-semibold",
                    }}
                  />
                  <div className="mt-2 flex gap-1.5 border-t border-[#f0f0f2] pt-2">
                    <Button type="button" variant="outline" onClick={() => pickDay(today)} className={CHIP}>
                      Dziś
                    </Button>
                    <Button type="button" variant="outline" onClick={() => pickDay(addDays(today, 1))} className={CHIP}>
                      Jutro
                    </Button>
                  </div>
                </PopoverContent>
              </Popover>
            </div>
            <div className="flex flex-col gap-1.5">
              <span className={LABEL}>Od</span>
              <TimePicker
                clock={clock}
                ariaLabel="Od"
                minuteStep={15}
                className={PICKER}
                value={toTime(startMin)}
                onChange={(v) => {
                  const newStart = fromTime(v);
                  setStartMin(newStart);
                  setEndMin(Math.min(newStart + durationMin, 1440));
                }}
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <span className={LABEL}>Do</span>
              <TimePicker
                clock={clock}
                ariaLabel="Do"
                minuteStep={15}
                allowEndOfDay
                className={cn(PICKER, tooShort && INVALID)}
                value={toTime(endMin)}
                onChange={(v) => setEndMin(fromTime(v))}
                footer={(close) => (
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs text-[#52525b] tabular-nums">{durationText && `Długość: ${durationText}`}</span>
                    <Button type="button" size="sm" onClick={close}>
                      Gotowe
                    </Button>
                  </div>
                )}
              />
            </div>
            <span className="flex h-[38px] items-center text-[13px] whitespace-nowrap text-[#52525b] tabular-nums">
              {durationText}
            </span>
          </div>
          {fieldsError && (
            <p role="alert" className="m-0 text-xs text-[#b42318]">
              {fieldsError}
            </p>
          )}

          {timeHint && best && (
            <div
              role="status"
              className={cn(
                "flex items-center gap-2 rounded-[8px] border py-2 pr-2 pl-3 text-[13px] leading-[18px] animate-in fade-in-0 slide-in-from-top-1 duration-200 ease-[cubic-bezier(.16,1,.3,1)] motion-reduce:animate-none",
                timeHint === "warn"
                  ? "border-[#f2e2a6] bg-[#fdf8e4] text-[#5c4605]"
                  : "border-[#dcebe0] bg-[#f6faf7] text-[#2f5239]",
              )}
            >
              <ChartLineIcon aria-hidden="true" className="size-[15px] flex-none" />
              <span className="min-w-0 flex-1">
                {timeHint === "warn"
                  ? `Bloki po 18:00 kończysz w ${insight?.evening?.rate}%, a te między ${best.from} a ${best.to} — w ${best.rate}% (ostatnie 4 tygodnie).`
                  : `Dobra pora: bloki między ${best.from} a ${best.to} kończysz w ${best.rate}% (ostatnie 4 tygodnie).`}
              </span>
              {timeHint === "warn" && (
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    setStartMin(best.from * 60);
                    setEndMin(Math.min(best.from * 60 + durationMin, 1440));
                  }}
                  className="h-8 rounded-[6px] border-black/10 bg-white px-3 text-[13.5px] text-[#18181b] shadow-xs hover:bg-[#f4f4f5] hover:text-[#18181b]"
                >
                  Ustaw {timeText(best.from * 60)}–{timeText(Math.min(best.from * 60 + durationMin, 1440))}
                </Button>
              )}
            </div>
          )}

          <div className="mb-1.5 flex flex-col gap-1.5">
            <span className={LABEL}>Powtarzanie</span>
            <Select
              value={repeat}
              onValueChange={(v) => {
                // Custom days start from the block's day, and an edited series from its own
                if (v === "custom") setWeekdays(initialRepeat === "custom" ? initialWeekdays : [weekdayOf(date)]);
                setRepeat(v as Repeat);
              }}
            >
              <SelectTrigger aria-label={`Powtarzanie: ${REPEAT_OPTIONS.find((o) => o.value === repeat)?.label}`} className={SELECT_FIELD}>
                <span className="min-w-0 flex-1 truncate text-left">{REPEAT_OPTIONS.find((o) => o.value === repeat)?.label}</span>
              </SelectTrigger>
              <SelectContent position="popper" align="start" sideOffset={2} className={LIST}>
                {REPEAT_OPTIONS.map((o) => (
                  <SelectItem key={o.value} value={o.value} className={OPTION}>
                    <span>{o.label}</span>
                    {(o.value === "weekdays" || o.value === "weekly") && (
                      <span className="flex-none text-xs font-normal opacity-75">
                        {o.value === "weekdays" ? "pn–pt" : WEEKDAYS_SHORT[weekdayOf(date) - 1]}
                      </span>
                    )}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {repeat === "custom" && (
              <ToggleGroup
                type="multiple"
                aria-label="Dni tygodnia"
                value={weekdays.map(String)}
                onValueChange={(v) => setWeekdays(v.map(Number))}
                spacing={1}
                className="mt-1 grid w-full grid-cols-7 rounded-[12px] bg-[#f4f4f5] p-1"
              >
                {WEEKDAYS_TWO_LETTER.map((name, i) => (
                  <ToggleGroupItem key={name} value={String(i + 1)} aria-label={WEEKDAYS[i]} className={WEEKDAY_BUTTON}>
                    {name}
                  </ToggleGroupItem>
                ))}
              </ToggleGroup>
            )}
            {repeat !== "none" && (
              <>
                <span className="flex items-center gap-1.5">
                  <span className="text-xs text-[#52525b]">do</span>
                  <DatePicker
                    value={until}
                    onChange={setUntil}
                    weekStart={weekStart}
                    today={today}
                    ariaLabel="Powtarzaj do"
                    placeholder="bez końca"
                  />
                </span>
                <span className="text-xs text-[#52525b]">{describeRecurrence(recurrence, date)}</span>
              </>
            )}
          </div>

          <button
            type="button"
            aria-expanded={moreOpen}
            aria-controls="block-more"
            onClick={() => setMoreOpen(!moreOpen)}
            className="-ml-1.5 inline-flex h-8 flex-none cursor-pointer items-center gap-1.5 self-start rounded-[6px] border-0 bg-transparent pr-2.5 pl-1.5 text-[13.5px] font-medium text-[#3f3f46] outline-none hover:bg-black/[.04] focus-visible:shadow-focus"
          >
            <ChevronDownIcon aria-hidden="true" className={cn("size-3.5 transition-transform duration-200", !moreOpen && "-rotate-90")} />
            Więcej opcji
            {!moreOpen && <span className="font-normal text-[#52525b]">{[note.trim() && "notatka", remind && "przypomnienie"].filter(Boolean).join(", ")}</span>}
          </button>
          {moreOpen && (
            <div id="block-more" className="flex flex-none flex-col gap-3">
              <label className="flex flex-col gap-1.5">
                <span className={LABEL}>
                  Notatka <span className="font-normal text-[#52525b]">opcjonalnie</span>
                </span>
                <Textarea
                  rows={2}
                  value={note}
                  maxLength={2000}
                  placeholder="Np. najpierw migracje, potem UI."
                  onChange={(e) => setNote(e.target.value)}
                  className="min-h-[60px] resize-y rounded-[6px] border-black/10 px-2.5 py-2 text-[13px] leading-5 shadow-xs md:text-[13px]"
                />
              </label>

              <label className="flex w-full cursor-pointer items-center gap-3 rounded-[8px] border border-black/[.07] bg-white px-3 py-2.5">
                <Switch
                  checked={remind}
                  onCheckedChange={setRemind}
                  aria-label="Przypomnienie"
                  className="h-5 w-[34px]"
                />
                <span>
                  <b className="block text-[13px] font-medium">Przypomnij 5 min wcześniej</b>
                  <span className="block text-xs text-[#52525b]">Powiadomienie push przed startem bloku.</span>
                </span>
              </label>
            </div>
          )}
        </div>

        <div className="flex flex-none flex-wrap items-center justify-end gap-2 border-t border-black/[.07] px-5 py-3.5">
          {error && (
            <p role="alert" className="mr-auto text-xs text-destructive-foreground">
              {error}
            </p>
          )}
          <Button type="button" variant="outline" onClick={onCancel} className={BTN}>
            Anuluj
          </Button>
          <Button
            type="button"
            disabled={pending || fieldsError !== "" || (repeat === "custom" && weekdays.length === 0)}
            onClick={save}
            className={BTN_P}
          >
            {mode === "create" ? "Dodaj blok" : "Zapisz zmiany"}
          </Button>
        </div>

        {categoryOpen && (
          <NewCategoryDialog
            usedColors={categoryOptions.map((c) => c.color)}
            names={[...categories.map((c) => c.name), ...added.map((c) => c.name)]}
            onSaved={(newCategory) => {
              setAdded((d) => [...d, newCategory]);
              setCategoryId(newCategory.id);
              setCategoryOpen(false);
              onCategoryCreated?.(newCategory);
            }}
            onCancel={() => setCategoryOpen(false)}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}
