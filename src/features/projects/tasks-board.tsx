"use client";

// Dragging a card changes the status, the "…" menu does the same from the keyboard. The checkbox, the menu and the due
// date are shared with the list.
import { useState } from "react";
import { Calendar, Ellipsis, Plus } from "lucide-react";

import type { IsoDate } from "@/components/controls/calendar-math";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { blockLabel } from "./blocks-model";
import { dm, daysBetween, milestoneLabel, relDays, type Priority, type Project, type Task, type TaskStatus } from "./model";
import { MENU, MENU_ITEM } from "./projects-table";

export const TASK_STATUS: Record<TaskStatus, { label: string; color: string }> = {
  todo: { label: "Do zrobienia", color: "#a1a1aa" },
  doing: { label: "W toku", color: "#8ea3e0" },
  done: { label: "Zrobione", color: "#3f7350" },
};
export const PRIORITY: Record<Priority, { label: string; color: string }> = {
  hi: { label: "Wysoki", color: "#b42318" },
  mid: { label: "Średni", color: "#a16207" },
  lo: { label: "Niski", color: "#a1a1aa" },
};
export const STATUSES = Object.keys(TASK_STATUS) as TaskStatus[];
export const byDue = (a: Task, b: Task) => (a.due ?? "9999").localeCompare(b.due ?? "9999");
// Just added: it has no id from the server yet
export const isUnsaved = (t: Task) => t.updatedAt === "";
const RECENT_DONE_LIMIT = 6;
// The focus returns here after a status change
export const checkId = (taskId: string) => `tk-${taskId}`;
export const MORE_ID = "tk-more";

export type TaskHandlers = {
  onStatus: (t: Task, to: TaskStatus) => void;
  onOpen: (t: Task) => void;
  onDelete: (t: Task) => void;
};

// The checkbox bounces after being checked, but not when the page opens
export function TaskCheck({ task: t, onStatus }: { task: Task; onStatus: TaskHandlers["onStatus"] }) {
  const checked = t.status === "done";
  const [state, setState] = useState({ checked, changed: false });
  if (state.checked !== checked) setState({ checked, changed: true });
  return (
    <Checkbox
      id={checkId(t.id)}
      checked={checked}
      disabled={isUnsaved(t)}
      onCheckedChange={() => onStatus(t, checked ? "todo" : "done")}
      aria-label={`Zrobione: ${t.title}`}
      className={cn(
        "size-[18px] cursor-pointer bg-white hover:border-[#3f7350] data-[state=checked]:border-[#3f7350] data-[state=checked]:bg-[#3f7350] [&_svg]:size-3 [&_svg]:stroke-3",
        state.changed && "[&_svg]:animate-[rh-pop_.35s_cubic-bezier(.34,1.56,.64,1)]",
      )}
    />
  );
}

export function TaskMenu({ task: t, onStatus, onOpen, onDelete, className }: TaskHandlers & { task: Task; className: string }) {
  return (
    // modal={false}: a modal menu would block clicks in the dialog opened from it
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon-sm" disabled={isUnsaved(t)} aria-label={`Akcje: ${t.title}`} className={cn("flex-none rounded-md text-[#18181b]", className)}>
          <Ellipsis aria-hidden="true" className="size-[15px]" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" sideOffset={6} className={cn(MENU, "w-[200px]")}>
        <DropdownMenuItem className={MENU_ITEM} onSelect={() => onOpen(t)}>
          Otwórz zadanie
        </DropdownMenuItem>
        <DropdownMenuLabel className="px-2 pt-1.5 pb-1 text-[11px] leading-5 font-medium text-muted-foreground">Przenieś do</DropdownMenuLabel>
        {STATUSES.filter((s) => s !== t.status).map((s) => (
          <DropdownMenuItem key={s} className={cn(MENU_ITEM, "gap-5")} onSelect={() => onStatus(t, s)}>
            <i aria-hidden="true" className="size-2 flex-none rounded-[2px]" style={{ background: TASK_STATUS[s].color }} />
            {TASK_STATUS[s].label}
          </DropdownMenuItem>
        ))}
        <DropdownMenuSeparator className="-mx-1.5 my-1 bg-[#f0f0f2]" />
        <DropdownMenuItem className={cn(MENU_ITEM, "text-[#b42318] focus:text-[#b42318]")} onSelect={() => onDelete(t)}>
          Usuń zadanie
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function TaskDue({ task: t, project: p, today, className }: { task: Task; project: Project; today: IsoDate; className?: string }) {
  const daysLeft = t.due ? daysBetween(today, t.due) : 0;
  const [text, color] =
    t.status === "done"
      ? [`zrobione${t.doneOn ? ` ${dm(t.doneOn)}` : ""}`, "text-muted-foreground"]
      : p.status === "done"
        ? ["pominięte", "text-muted-foreground"]
        : !t.due
          ? ["bez terminu", "text-muted-foreground"]
          : [`${dm(t.due)} · ${daysLeft < 0 ? "po terminie" : relDays(daysLeft)}`, daysLeft < 0 ? "text-[#b42318]" : daysLeft <= 3 ? "text-[#c2410c]" : "text-[#52525b]"];
  return <span className={cn("font-mono text-[11.5px] whitespace-nowrap", color, className)}>{text}</span>;
}

export function TasksBoard({
  project: p,
  tasks,
  today,
  onAdd,
  onDrop,
  ...actions
}: TaskHandlers & {
  project: Project;
  tasks: Task[];
  today: IsoDate;
  // false = not added
  onAdd: (title: string, status: TaskStatus) => Promise<boolean>;
  onDrop: (t: Task, to: TaskStatus) => void;
}) {
  const [draggedId, setDraggedId] = useState<string | null>(null);
  const [over, setOver] = useState<TaskStatus | null>(null);
  const [addingTo, setAddingTo] = useState<TaskStatus | null>(null);
  const [showAll, setShowAll] = useState(false);
  function endDrag() {
    setDraggedId(null);
    setOver(null);
  }

  return (
    <div className="grid grid-cols-3 items-start gap-3 px-6 pt-4 pb-5">
      {STATUSES.map((status) => {
        const { label, color } = TASK_STATUS[status];
        const columnTasks = tasks.filter((t) => t.status === status).sort(status === "done" ? (a, b) => (b.doneOn ?? "").localeCompare(a.doneOn ?? "") : byDue);
        const hiddenCount = status === "done" ? columnTasks.length - RECENT_DONE_LIMIT : 0;
        const cards = hiddenCount > 0 && !showAll ? columnTasks.slice(0, RECENT_DONE_LIMIT) : columnTasks;
        const fieldId = `tk-new-${status}`;
        const openField = () => {
          setAddingTo(status);
          document.getElementById(fieldId)?.focus();
        };
        return (
          <section
            key={status}
            aria-label={label}
            // Only our cards: a file dropped from the desktop is not accepted
            onDragOver={(e) => {
              if (draggedId === null) return;
              e.preventDefault();
              setOver(status);
            }}
            onDragLeave={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(null);
            }}
            onDrop={(e) => {
              e.preventDefault();
              const t = tasks.find((x) => x.id === draggedId);
              endDrag();
              if (t) onDrop(t, status);
            }}
            className={cn(
              "flex min-h-40 min-w-0 flex-col gap-2 rounded-[8px] border border-dashed border-transparent bg-[#f6f6f4] p-2 transition-colors duration-150",
              over === status && "border-[#3f7350] bg-[#eef5f0]",
            )}
          >
            <header className="flex h-7 items-center gap-2 pr-0.5 pl-1.5">
              <i aria-hidden="true" className="size-2 flex-none rounded-[2px]" style={{ background: color }} />
              <b className="truncate text-[13px] font-semibold">{label}</b>
              <span className="font-mono text-[11.5px] text-muted-foreground">{columnTasks.length}</span>
              <Button variant="ghost" size="icon-sm" aria-label={`Dodaj zadanie: ${label}`} className="ml-auto size-[26px] rounded-md" onClick={openField}>
                <Plus aria-hidden="true" className="size-3.5" />
              </Button>
            </header>

            {cards.map((t) => {
              const milestone = p.milestones.find((m) => m.id === t.milestoneId);
              const isDone = t.status === "done";
              const skipped = p.status === "done" && !isDone;
              return (
                <article
                  key={t.id}
                  aria-label={t.title}
                  draggable={!isUnsaved(t)}
                  onDragStart={(e) => {
                    e.dataTransfer.effectAllowed = "move";
                    e.dataTransfer.setData("text/plain", t.title);
                    setDraggedId(t.id);
                  }}
                  onDragEnd={endDrag}
                  className={cn(
                    "flex min-w-0 cursor-grab animate-[rh-rise_.35s_cubic-bezier(.16,1,.3,1)_backwards] flex-col gap-2 rounded-md border border-black/[.07] bg-white py-2.5 pr-2.5 pl-3 shadow-xs hover:border-black/[.14]",
                    skipped && "bg-[#fafafa] shadow-none",
                    draggedId === t.id && "opacity-40",
                  )}
                >
                  <div className="flex min-w-0 items-center gap-2">
                    <TaskCheck task={t} onStatus={actions.onStatus} />
                    <TaskName task={t} skipped={skipped} onOpen={actions.onOpen} className="flex-1" />
                    <TaskMenu task={t} {...actions} className="-my-0.5 -mr-1 size-6" />
                  </div>
                  <div className="flex min-w-0 items-center gap-2 text-xs leading-5 whitespace-nowrap text-muted-foreground">
                    <i
                      role="img"
                      aria-label={`Priorytet: ${PRIORITY[t.priority].label}`}
                      title={`Priorytet: ${PRIORITY[t.priority].label}`}
                      className={cn("size-2 flex-none rounded-[2px]", skipped && "opacity-50")}
                      style={{ background: PRIORITY[t.priority].color }}
                    />
                    <span title={milestone?.name} className="truncate">
                      {milestone && milestoneLabel(milestone, p.milestones)}
                    </span>
                    <TaskDue task={t} project={p} today={today} className="ml-auto" />
                  </div>
                  {t.block && !isDone && (
                    <span className="flex h-6 items-center gap-1.5 overflow-hidden rounded-[4px] bg-[#f3f7f4] px-2 text-xs whitespace-nowrap text-[#2f5239]">
                      <Calendar aria-hidden="true" className="size-[13px] flex-none" />
                      {blockLabel(t.block, today)}
                    </span>
                  )}
                </article>
              );
            })}

            {columnTasks.length === 0 && <div className="px-2 py-4 text-center text-[12.5px] leading-5 text-muted-foreground">Przeciągnij tu kartę</div>}
            {hiddenCount > 0 && (
              <button
                type="button"
                id={MORE_ID}
                aria-expanded={showAll}
                onClick={() => setShowAll(!showAll)}
                className="h-7 cursor-pointer rounded-md border-0 bg-transparent text-sm text-muted-foreground outline-none hover:bg-black/[.04] hover:text-[#18181b] focus-visible:shadow-focus"
              >
                {showAll ? "Zwiń" : `Pokaż jeszcze ${hiddenCount}`}
              </button>
            )}
            {addingTo === status ? (
              <Input
                id={fieldId}
                autoFocus
                autoComplete="off"
                maxLength={200}
                placeholder="Nazwa zadania i Enter"
                aria-label={`Nowe zadanie: ${label}`}
                onKeyDown={(e) => {
                  if (e.key === "Escape") setAddingTo(null);
                  if (e.key !== "Enter") return;
                  // The field is cleared at the same moment, so a second Enter has nothing to add
                  const field = e.currentTarget;
                  const title = field.value.trim();
                  if (!title) return;
                  field.value = "";
                  void onAdd(title, status).then((ok) => {
                    if (!ok && !field.value) field.value = title;
                  });
                }}
                className="h-[34px] rounded-md border-black/10 bg-white px-2.5 text-[13px] md:text-[13px]"
              />
            ) : (
              <button
                type="button"
                onClick={openField}
                className="flex h-8 cursor-pointer items-center gap-1.5 rounded-md border-0 bg-transparent px-2 text-sm text-[#52525b] outline-none hover:bg-black/[.04] hover:text-[#18181b] focus-visible:shadow-focus"
              >
                <Plus aria-hidden="true" className="size-3.5" />
                zadanie
              </button>
            )}
          </section>
        );
      })}
    </div>
  );
}

export function TaskName({ task: t, skipped, onOpen, className }: { task: Task; skipped: boolean; onOpen: TaskHandlers["onOpen"]; className?: string }) {
  return (
    <button
      type="button"
      title={t.title}
      disabled={isUnsaved(t)}
      onClick={() => onOpen(t)}
      className={cn(
        "min-w-0 cursor-pointer truncate rounded-sm border-0 bg-transparent p-0 text-left text-sm leading-5 font-medium underline-offset-3 outline-none focus-visible:shadow-focus",
        t.status === "done" ? "text-muted-foreground line-through" : cn("hover:underline", skipped ? "text-muted-foreground" : "text-[#18181b]"),
        className,
      )}
    >
      {t.title}
    </button>
  );
}
