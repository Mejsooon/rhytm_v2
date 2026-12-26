"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Check, Plus, X } from "lucide-react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Popover,
  PopoverAnchor,
  PopoverContent,
} from "@/components/ui/popover";
import type { HabitBlockItem } from "@/features/habits/block-items";
import {
  formatQty,
  HabitQtyPopover,
} from "@/features/habits/habit-qty-popover";
import type { HabitQty } from "@/features/habits/load-habits";
import { setBlockTasks, undoBlockTasks, type BlockTasksUndo } from "@/features/projects/block-tasks";
import { addTask, deleteTask, toggleTask } from "@/features/tasks/actions";
import type { TaskRow } from "@/features/tasks/model";
import type { OccStatus } from "@/features/today/status-model";
import type { ActionResult } from "@/lib/action-result";
import { formatClockTime } from "@/lib/time/timezones";
import type { BlockProject, CalendarData, CategoryRow } from "./load-calendar";
import type { Occurrence } from "./occurrences";
import { projectDot } from "./project-field";
import { ProjectTaskList, useTaskOptions, tasksText } from "./project-task-list";
import { recurrenceBadge } from "./recurrence-text";
import { weekdayOf } from "./view-range";

const WEEKDAYS = [
  "",
  "Poniedziałek",
  "Wtorek",
  "Środa",
  "Czwartek",
  "Piątek",
  "Sobota",
  "Niedziela",
];
const MONTHS = [
  "",
  "stycznia",
  "lutego",
  "marca",
  "kwietnia",
  "maja",
  "czerwca",
  "lipca",
  "sierpnia",
  "września",
  "października",
  "listopada",
  "grudnia",
];
const TEMP_PREFIX = "tmp-";
const STATUS: Record<OccStatus, { text: string; className: string }> = {
  done: { text: "Zrobione", className: "bg-[#ecf5ee] text-[#2f5239]" },
  partial: { text: "Częściowo", className: "bg-[#fbf3e2] text-[#8a6a1f]" },
  missed: { text: "Niezrobione", className: "bg-[#fdecec] text-[#b42318]" },
  pending: { text: "Do potwierdzenia", className: "bg-[#fdf4d7] text-[#7a5a06]" },
  running: { text: "Trwa", className: "bg-[#ecf5ee] text-[#2f5239]" },
  planned: { text: "Zaplanowane", className: "bg-[#f4f4f5] text-[#52525b]" },
};
const BUTTON =
  "h-[30px] gap-1.5 rounded-[8px] px-2.5 text-[13px] has-[>svg]:px-2.5";
const CHECKBOX =
  "size-[18px] rounded-[5px] border-[1.5px] bg-white shadow-none data-[state=checked]:border-[#3f7350] data-[state=checked]:bg-[#3f7350] data-[state=checked]:text-white [&_svg]:size-[11px] [&_svg]:stroke-[3]";
const FLASH =
  "animate-[rh-tkfl_1.2s_ease-out] [&_svg]:animate-[rh-pop_.35s_cubic-bezier(.34,1.56,.64,1)]";

// Through applyOptimistic the popover changes only tasks, so it works with any store that has them (Calendar:
// CalendarData, Today: TodayData)
export type TasksChange = <D extends { tasks: TaskRow[] }>(data: D) => D;

type ApplyOptimistic = (
  change: TasksChange,
  action: () => Promise<ActionResult>,
) => Promise<boolean>;

export function BlockPopover({
  occurrence: o,
  tasks,
  habits,
  progress,
  onToggleHabit,
  category,
  project,
  projectTasks,
  clock,
  status,
  applyOptimistic,
  onConfirm,
  onMissed,
  onEdit,
  onDuplicate,
  onMove,
  onDelete,
  onClose,
  align = "start",
  side = "right",
}: {
  occurrence: Occurrence;
  tasks: TaskRow[];
  habits: HabitBlockItem[];
  progress: HabitQty[];
  onToggleHabit: (item: HabitBlockItem, qty?: number) => void;
  category?: CategoryRow;
  project?: BlockProject;
  projectTasks?: CalendarData["projectTasks"];
  clock: "24" | "12";
  status: OccStatus;
  applyOptimistic: ApplyOptimistic;
  onConfirm: () => void;
  onMissed: () => void;
  onEdit: () => void;
  onDuplicate: () => void;
  // Missing = the block cannot be moved (done)
  onMove?: () => void;
  onDelete: () => void;
  onClose: () => void;
  // "end" (the popover's bottom at the anchor's bottom) opens it upwards
  align?: "start" | "end";
  // Agenda rows take the full width, so there it opens below the row
  side?: "right" | "bottom";
}) {
  const [newTitle, setNewTitle] = useState("");
  // null = the list is closed
  const [picking, setPicking] = useState<string[] | null>(null);
  const options = useTaskOptions(picking && project ? project.id : null, { blockId: o.blockId, date: o.key.slice(o.blockId.length + 1) });
  const tempCount = useRef(0);
  const content = useRef<HTMLDivElement>(null);
  // The task or habit just checked: its row flashes
  const [flashed, setFlashed] = useState<string | null>(null);

  // The block button is looked up by the occurrence key, because a refresh may have replaced the element; without it
  // the popover closes
  const blockElement = document.querySelector<HTMLElement>(
    `[data-occurrence-key="${o.key}"]`,
  );
  const anchor = blockElement?.isConnected ? blockElement : null;
  useEffect(() => {
    if (!anchor) onClose();
  });
  if (!anchor) return null;

  // The key holds the original date of the occurrence (the block may have been moved)
  const originalDate = o.key.slice(o.blockId.length + 1);
  const blockTasks = tasks
    .filter(
      (t) => t.block_id === o.blockId && t.occurrence_date === originalDate,
    )
    .sort((a, b) => a.position - b.position);

  const available = options?.ok ? options.options.filter((x) => !blockTasks.some((t) => t.project_task_id === x.id)) : [];

  const duration = Math.min(o.durationMin, 1440 - o.startMin);
  const end = o.startMin + duration;
  const timeRange = `${formatClockTime(Math.floor(o.startMin / 60), o.startMin % 60, clock)}–${formatClockTime(Math.floor(end / 60), end % 60, clock)}`;
  const [, month, day] = o.date.split("-").map(Number);
  const whenText = `${WEEKDAYS[weekdayOf(o.date)]}, ${day} ${MONTHS[month]} · ${timeRange}`;
  const color = category?.color ?? "#a3a3a3";

  // After the block its project task stays on the list, while in the project it is to be planned again
  const beforeEnd = status === "planned" || status === "running";
  const canAddFromProject = project !== undefined && (project.status === "wip" || project.status === "plan") && beforeEnd;
  // One message at a time: an older Undo could insert a task that is already in another block
  const undoToastOptions = (undo: BlockTasksUndo) => ({
    id: "project-tasks",
    action: {
      label: "Cofnij",
      onClick: () =>
        void undoBlockTasks(undo)
          .catch(() => null)
          .then((result) => result?.ok || toast.error("Nie udało się cofnąć. Spróbuj ponownie.")),
    },
  });

  function closePicker() {
    setPicking(null);
    // The focused button disappears together with the list: keep the focus in the popover
    window.setTimeout(() => {
      if (document.activeElement === document.body) content.current?.focus();
    });
  }

  async function addFromProject() {
    if (!picking || picking.length === 0 || !options?.ok) return;
    closePicker();
    const chosen = options.options.filter((x) => picking.includes(x.id));
    let result: Awaited<ReturnType<typeof setBlockTasks>> | null = null;
    const saved = await applyOptimistic(
      (d) => ({
        ...d,
        tasks: [
          ...d.tasks,
          ...chosen.map((x): TaskRow => ({
            id: `${TEMP_PREFIX}${x.id}`,
            user_id: "",
            title: x.title,
            done: false,
            done_at: null,
            due_date: o.date,
            block_id: o.blockId,
            occurrence_date: originalDate,
            position: 0,
            created_at: null,
            project_task_id: x.id,
          })),
        ],
      }),
      async () => (result = await setBlockTasks({ blockId: o.blockId, date: originalDate, taskIds: picking, mode: "add" })),
    );
    const outcome = result as Awaited<ReturnType<typeof setBlockTasks>> | null;
    // After an error the list returns with the same selection
    if (!saved || !outcome?.ok) return setPicking(picking);
    toast(`Przypięto ${tasksText(outcome.added)} do „${o.title}”${outcome.moved > 0 ? ` · z innego bloku: ${outcome.moved}` : ""}`, undoToastOptions(outcome.undo));
  }

  async function unpin(t: TaskRow) {
    const saved = await applyOptimistic(
      (d) => ({ ...d, tasks: d.tasks.filter((x) => x.id !== t.id) }),
      () => deleteTask({ id: t.id }),
    );
    if (!saved || !t.project_task_id) return;
    const { id, title, position, project_task_id, due_date } = t;
    toast(
      `Odpięto „${title}”, zadanie zostaje w projekcie`,
      undoToastOptions({ inserted: [], moved: [], deleted: [{ id, title, position, project_task_id, due_date, block_id: o.blockId, occurrence_date: originalDate }] }),
    );
  }

  function toggle(task: TaskRow) {
    const done = !task.done;
    if (done) setFlashed(task.id);
    void applyOptimistic(
      (d) => ({
        ...d,
        tasks: d.tasks.map((t) =>
          t.id === task.id ? { ...t, done } : t,
        ),
      }),
      () => toggleTask({ id: task.id, done }),
    );
  }

  function toggleHabit(item: HabitBlockItem, qty?: number) {
    const goal = item.habit.goalQty ?? 0;
    if (qty === undefined ? !item.done : qty >= goal)
      setFlashed(item.habit.id);
    onToggleHabit(item, qty);
    // A "X times a week" habit above its goal disappears when unchecked: keep the focus in the popover
    window.setTimeout(() => {
      if (document.activeElement === document.body) content.current?.focus();
    });
  }

  function remove(task: TaskRow) {
    void applyOptimistic(
      (d) => ({ ...d, tasks: d.tasks.filter((t) => t.id !== task.id) }),
      () => deleteTask({ id: task.id }),
    );
  }

  function add() {
    const title = newTitle.trim();
    if (title === "") return;
    setNewTitle("");
    tempCount.current += 1;
    const tempTask: TaskRow = {
      id: `${TEMP_PREFIX}${o.key}-${tempCount.current}`,
      user_id: "",
      title,
      done: false,
      done_at: null,
      due_date: o.date,
      block_id: o.blockId,
      occurrence_date: originalDate,
      position: Number.MAX_SAFE_INTEGER,
      created_at: null,
      project_task_id: null,
    };
    void applyOptimistic(
      (d) => ({ ...d, tasks: [...d.tasks, tempTask] }),
      () => addTask({ blockId: o.blockId, date: originalDate, title }),
    );
  }

  return (
    <Popover open onOpenChange={(open) => !open && onClose()}>
      <PopoverAnchor virtualRef={{ current: anchor }} />
      <PopoverContent
        ref={content}
        role="dialog"
        aria-label="Szczegóły bloku"
        // To the right of the block first; Radix flips it to the left at the right edge and shifts it up at the bottom
        // one (collisionPadding)
        side={side}
        align={align}
        sideOffset={8}
        collisionPadding={12}
        onInteractOutside={(e) => {
          // A click on the same block closes the popover (onBlockClick toggles it) instead of opening it again
          if (e.target instanceof Node && anchor.contains(e.target))
            e.preventDefault();
        }}
        onCloseAutoFocus={(e) => {
          e.preventDefault();
          // A click on another block has already opened the next popover: returning the focus would close it at once
          if (anchor.isConnected && !document.querySelector("[data-slot=popover-content]")) anchor.focus();
        }}
        className="relative flex max-h-(--radix-popover-content-available-height) w-[344px] flex-col overflow-y-auto rounded-[8px] border-black/[.07] p-3.5 text-sm shadow-[0_10px_15px_-3px_rgba(0,0,0,.1),0_4px_6px_-4px_rgba(0,0,0,.1)]"
      >
        <Button
          variant="ghost"
          size="icon-xs"
          aria-label="Zamknij"
          onClick={onClose}
          className="absolute top-2.5 right-2.5 size-[26px] rounded-[6px] text-[#52525b] hover:bg-[#f4f4f5]"
        >
          <X className="size-3.5" aria-hidden="true" />
        </Button>
        <Badge
          className="h-6 gap-1.5 px-[9px]"
          style={{
            background: `${color}1a`,
            color: category?.color ?? "#525252",
          }}
        >
          <span
            aria-hidden="true"
            className="size-1.5 rounded-full bg-current"
          />
          {category?.name ?? "Bez kategorii"}
        </Badge>
        <h3 className="mt-1.5 mb-0.5 pr-7 text-base leading-[22px] font-semibold break-words">
          {o.title}
        </h3>
        <span className="text-[13px] leading-[18px] text-[#52525b] tabular-nums">
          {whenText}
        </span>
        {project && (
          <Link
            href={`/projekty/${project.id}`}
            aria-label={`Projekt: ${project.title}`}
            className="mt-2 flex w-fit max-w-full items-center gap-2 rounded-[4px] text-[13px] leading-[18px] font-medium text-[#2f5239] underline-offset-[3px] hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#18181b]"
          >
            <i aria-hidden="true" className="size-2 flex-none rounded-[2px]" style={{ background: projectDot(project) }} />
            <span className="min-w-0 break-words">{project.title} →</span>
          </Link>
        )}
        <div className="mt-2 flex flex-wrap gap-1.5">
          <Badge className={`h-6 gap-1.5 px-[9px] ${STATUS[status].className}`}>
            <span
              aria-hidden="true"
              className="size-1.5 rounded-full bg-current"
            />
            {STATUS[status].text}
          </Badge>
          <Badge className="h-6 bg-[#f4f4f5] px-[9px] text-[#52525b]">
            {o.recurrence
              ? recurrenceBadge(o.recurrence).slice(2)
              : "jednorazowy"}
          </Badge>
        </div>

        {blockTasks.length + habits.length > 0 && (
          <ul className="mt-3 mb-0 flex list-none flex-col gap-0.5 p-0">
            {blockTasks.map((t) => {
              const tempTask = t.id.startsWith(TEMP_PREFIX);
              const milestone = t.project_task_id === null ? null : (projectTasks?.get(t.project_task_id)?.milestone ?? null);
              const flashing = t.done && flashed === t.id;
              return (
                <li
                  key={t.id}
                  className={`group flex items-center gap-1 rounded-[6px] px-1 py-1.5 text-[13px] hover:bg-[#fafafa] ${flashing ? FLASH : ""}`}
                >
                  <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2">
                    <Checkbox
                      checked={t.done}
                      disabled={tempTask}
                      onCheckedChange={() => toggle(t)}
                      className={CHECKBOX}
                    />
                    <span
                      className={`min-w-0 break-words transition-colors duration-200 ${t.done ? "text-muted-foreground line-through" : ""}`}
                    >
                      {t.title}
                      {t.project_task_id !== null && (
                        <small className="block text-xs leading-[15px] text-[#2f5239]">{`z projektu${milestone ? ` · ${milestone}` : ""}`}</small>
                      )}
                    </span>
                  </label>
                  {(t.project_task_id === null || (!t.done && beforeEnd)) && (
                    <Button
                      variant="ghost"
                      size="icon-xs"
                      aria-label={t.project_task_id === null ? `Usuń zadanie ${t.title}` : `Odepnij od bloku: ${t.title}`}
                      title={t.project_task_id === null ? undefined : "Odepnij od bloku, zadanie zostaje w projekcie"}
                      disabled={tempTask}
                      onClick={() => (t.project_task_id === null ? remove(t) : void unpin(t))}
                      className={`text-muted-foreground focus-visible:opacity-100 group-focus-within:opacity-100 group-hover:opacity-100 [@media(hover:hover)]:opacity-0 ${t.project_task_id === null ? "hover:text-[#b42318]" : ""}`}
                    >
                      <X className="size-3.5" aria-hidden="true" />
                    </Button>
                  )}
                </li>
              );
            })}
            {habits.map((item) => {
              const { habit, done } = item;
              const goal =
                habit.goalQty && habit.goalUnit
                  ? { qty: habit.goalQty, unit: habit.goalUnit }
                  : null;
              const amount = !goal
                ? 0
                : (progress.find(
                    (p) => p.habitId === habit.id && p.date === item.date,
                  )?.qty ?? (done ? goal.qty : 0));
              const progressText = goal
                ? `${formatQty(amount)} z ${formatQty(goal.qty)} ${goal.unit}`
                : null;
              const hasAmount = goal !== null && item.canToggle;
              const checkbox = (
                <Checkbox
                  checked={done}
                  // The trigger of the amount popover would overwrite data-state, which the look of the checkbox
                  // depends on
                  data-state={done ? "checked" : "unchecked"}
                  disabled={!item.canToggle}
                  aria-label={progressText ? `${habit.name}, ${progressText}` : habit.name}
                  onCheckedChange={
                    hasAmount ? undefined : () => toggleHabit(item)
                  }
                  className={CHECKBOX}
                />
              );
              return (
                <li
                  key={habit.id}
                  // min-h: the height of a task row, which also has ×
                  className={`flex min-h-9 items-center gap-2 rounded-[6px] px-1 py-1.5 text-[13px] hover:bg-[#fafafa] ${done && flashed === habit.id ? FLASH : ""}`}
                >
                  {hasAmount ? (
                    <HabitQtyPopover
                      habit={{
                        name: habit.name,
                        goalQty: goal.qty,
                        goalUnit: goal.unit,
                      }}
                      qty={amount}
                      done={done}
                      trigger={checkbox}
                      align="start"
                      onSave={(qty) => toggleHabit(item, qty)}
                    />
                  ) : (
                    checkbox
                  )}
                  <span className="min-w-0 flex-1">
                    <Link
                      href={`/nawyki/${habit.id}`}
                      className={`rounded-[4px] break-words outline-none transition-colors duration-200 hover:underline focus-visible:ring-[3px] focus-visible:ring-ring/50 ${done ? "text-muted-foreground line-through hover:[text-decoration-line:underline_line-through]" : ""}`}
                    >
                      {habit.name}
                    </Link>
                  </span>
                  {progressText && (
                    <span
                      aria-hidden="true"
                      className="flex-none text-xs text-muted-foreground tabular-nums"
                    >
                      {progressText}
                    </span>
                  )}
                </li>
              );
            })}
          </ul>
        )}
        {blockTasks.length + habits.length === 0 && (
          <p className="mt-2.5 mb-0 text-[13px] leading-[18px] text-[#52525b]">
            Brak zadań. Dodaj pierwsze.
          </p>
        )}
        {picking === null && (
          <label className="mt-1 flex items-center gap-2 rounded-[6px] px-1 text-muted-foreground focus-within:shadow-[0_0_0_1px_#3f7350]">
          <Plus className="size-[13px] flex-none" aria-hidden="true" />
          <input
            type="text"
            aria-label="Nowe zadanie"
            placeholder="Nowe zadanie i Enter"
            value={newTitle}
            onChange={(e) => setNewTitle(e.target.value)}
            onKeyDown={(e) => {
              // Enter that confirms an IME choice does not add a task
              if (e.key === "Enter" && !e.nativeEvent.isComposing) {
                e.preventDefault();
                add();
              }
            }}
            className="h-8 min-w-0 flex-1 border-0 bg-transparent text-[13px] text-[#18181b] outline-none placeholder:text-faint-foreground"
          />
          </label>
        )}
        {canAddFromProject && picking === null && (
          <button
            type="button"
            aria-expanded={false}
            onClick={() => setPicking([])}
            className="mt-0.5 flex min-h-8 w-full cursor-pointer items-center gap-2 rounded-[6px] border-0 bg-transparent px-1 text-left text-[13px] font-medium text-[#2f5239] outline-none hover:bg-[#f3f7f4] focus-visible:shadow-focus"
          >
            <Plus className="size-[13px]" aria-hidden="true" />
            Dodaj z projektu
          </button>
        )}
        {picking !== null && project && (
          <div role="group" aria-label="Dodaj z projektu" className="mt-3 border-t border-black/[.07] pt-2.5">
            <div className="flex items-baseline justify-between gap-2 text-[13px] font-medium">
              <span className="flex-none">Dodaj z projektu</span>
              <span className="truncate text-xs font-normal text-muted-foreground">{project.title}</span>
            </div>
            {options?.ok ? (
              <div className="-mx-1.5 mt-1.5 max-h-[248px] overflow-y-auto">
                <ProjectTaskList
                  options={available}
                  selected={picking}
                  onToggle={(id) => setPicking(picking.includes(id) ? picking.filter((x) => x !== id) : [...picking, id])}
                />
                {available.length === 0 && <p className="mx-1.5 mt-2 mb-0 text-[13px] text-muted-foreground">W tym projekcie nie ma więcej otwartych zadań.</p>}
              </div>
            ) : (
              <p role="status" className="mt-2 mb-0 text-[13px] text-muted-foreground">
                {options ? options.message : "Wczytuję zadania…"}
              </p>
            )}
            <div className="mt-2.5 flex justify-end gap-1.5">
              <Button variant="ghost" size="sm" autoFocus onClick={closePicker} className={BUTTON}>
                Anuluj
              </Button>
              {picking.length > 0 && (
                <Button size="sm" onClick={() => void addFromProject()} className={BUTTON}>
                  {`Dodaj ${tasksText(picking.length)}`}
                </Button>
              )}
            </div>
          </div>
        )}

        {status === "pending" && (
          <div className="mt-3 grid grid-cols-2 gap-1.5">
            <Button size="sm" onClick={onConfirm} className={BUTTON}>
              <Check className="size-[13px]" aria-hidden="true" />
              Zrobione
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={onMissed}
              className={BUTTON}
            >
              <X className="size-[13px]" aria-hidden="true" />
              Niezrobione
            </Button>
          </div>
        )}

        {o.note && (
          <p className="mt-2.5 mb-0 text-[13px] leading-[18px] break-words whitespace-pre-wrap text-[#52525b]">
            {o.note}
          </p>
        )}

        <div hidden={picking !== null} className="mt-3 flex flex-wrap gap-1.5 border-t border-[#f0f0f2] pt-3 [&[hidden]]:hidden">
          <Button
            variant="outline"
            size="sm"
            onClick={onEdit}
            className={BUTTON}
          >
            Edytuj
          </Button>
          <Button variant="outline" size="sm" onClick={onDuplicate} className={BUTTON}>
            Duplikuj
          </Button>
          {onMove && (
            <Button variant="outline" size="sm" onClick={onMove} className={BUTTON}>
              Przenieś
            </Button>
          )}
          <Button
            variant="ghost"
            size="sm"
            onClick={onDelete}
            className={`${BUTTON} text-[#b42318] hover:bg-[#f4f4f5] hover:text-[#b42318]`}
          >
            Usuń
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}
