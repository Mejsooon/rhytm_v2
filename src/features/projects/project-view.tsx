"use client";

// The milestone filter is here, because both the milestone tiles and the toggle above the tasks change it
import { useEffect, useRef, useState, useTransition, type CSSProperties } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Pencil, Plus } from "lucide-react";
import { toast } from "sonner";

import { ModuleHeader } from "@/components/shell/module-header";
import { Button } from "@/components/ui/button";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { LearnReadouts } from "@/features/learn/readouts";
import { plPlural } from "@/features/sport/model";
import { SEG, SEG_ITEM } from "@/features/sport/sport-filters";
import { cn } from "@/lib/utils";
import { blockLabel } from "./blocks-model";
import { EditProjectDialog } from "./edit-project-dialog";
import { Milestones } from "./milestones";
import { condition, currentMilestone, dm, milestoneLabel, milestoneState, PROJECT_STATUS, projectReadout, type Condition, type Project, type ProjectsData, type Task, type TaskStatus } from "./model";
import { HEADER, PANEL } from "./portfolio-side";
import { useProjectSave } from "./portfolio-view";
import { CONDITION_COLOR, ProjectSide, slackText } from "./project-side";
import { addTask, deleteTask, saveTask, setTaskStatus, type TaskInput } from "./task-actions";
import { TaskDialog } from "./task-dialog";
import { MORE_ID, checkId, isUnsaved, TASK_STATUS, TasksBoard } from "./tasks-board";
import { TasksList } from "./tasks-list";

const ENTRANCE = "animate-[rh-rise_.6s_cubic-bezier(.16,1,.3,1)_both]";
const CONDITION_BACKGROUND: Record<Condition["key"], string> = { ok: "#edf4ef", all: "#edf4ef", done: "#edf4ef", risk: "#fff7ed", late: "#fdecec", new: "#eef2fd", none: "#f4f4f5" };
const ACTION = "h-8 border-black/10 bg-white hover:bg-[#f6f6f6] has-[>svg]:px-4";

// An imported repo may be any text, so only http(s) and something shaped like a domain is a link, but not "next.js"
const repoUrl = (r: string) =>
  /^https?:\/\/[^\s/]\S*$/i.test(r) ? r : /^([a-z0-9-]+\.)+[a-z]{2,}(\/\S*)?$/i.test(r) && !/^[^/]+\.(js|ts|py|md|json)$/i.test(r) ? `https://${r}` : null;

// The project after a task change, before the server answers; changed = null: deleted
function withTask(p: Project, t: Task, changed: Partial<Task> | null): Project {
  if (isUnsaved(t)) return { ...p, tasks: [...p.tasks, t] };
  return { ...p, tasks: p.tasks.flatMap((x) => (x.id !== t.id ? x : changed ? { ...x, ...changed } : [])) };
}

// "Zakończ projekt" clicked in the toast after leaving the page: the project page completes it when it opens
let toFinish: { id: string; at: number } | null = null;
function rememberFinish(id: string) {
  toFinish = { id, at: Date.now() };
}

// A project from loadProjects(…, id) is the only one in the data. taskId: from `?zadanie=`, the dialog of that task
// opens right away
export function ProjectView({ data: serverData, taskId = null }: { data: ProjectsData; taskId?: string | null }) {
  const router = useRouter();
  const { projects, pending, question, change, save } = useProjectSave(serverData);
  const data: ProjectsData = { ...serverData, projects };
  const p = projects[0];
  const [editing, setEditing] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  // A deleted milestone disappears from the filter too
  const milestone = p.milestones.find((m) => m.id === selected) ?? null;
  const tasks = p.tasks.filter((t) => !milestone || t.milestoneId === milestone.id);
  const [view, setView] = useState<"board" | "list">("board");
  // The task from when the dialog opened; null = new. openCount: every opening has fresh fields, a data refresh does
  // not touch them.
  const [dialog, setDialog] = useState<{ task: Task | null; openCount: number } | null>(null);
  const open = (task: Task | null) => setDialog((o) => ({ task, openCount: (o?.openCount ?? 0) + 1 }));
  const newTaskMilestone = (milestone ?? currentMilestone(p, data.today))?.id ?? null;

  // The button in the toast and the end of a dialog save come later than they were created
  const latest = useRef({ p, dialog, visible: false });
  useEffect(() => {
    latest.current = { p, dialog, visible: true };
  });
  useEffect(() => {
    const t = latest;
    return () => void (t.current.visible = false);
  }, []);

  function finish() {
    const { p: current, visible } = latest.current;
    if (visible) return void (current.status !== "done" && change(current, { kind: "status", to: "done" }));
    rememberFinish(p.id);
    router.push(`/projekty/${p.id}`);
  }
  // The page may have opened from memory, so the question waits for refreshed data
  const [refreshing, startRefresh] = useTransition();
  // Arrives together with the refreshed data. State, not a ref: in strict mode the effect runs twice on the old data.
  const [refreshed, setRefreshed] = useState<typeof toFinish>(null);
  useEffect(() => {
    const request = toFinish;
    if (request?.id !== p.id || refreshing) return;
    // An old click after which the page did not open must not finish the project
    if (refreshed !== request && Date.now() - request.at < 15_000)
      return startRefresh(() => {
        setRefreshed(request);
        router.refresh();
      });
    toFinish = null;
    if (refreshed === request && p.status !== "done") change(p, { kind: "status", to: "done" });
  });

  // After a column change the card is created anew, so the focus has to be returned to its checkbox, after the dialog
  // closes
  const focusTarget = useRef<{ id: string; keyboard: boolean } | null>(null);
  const followCard = (id: string) => (focusTarget.current = { id, keyboard: document.activeElement?.matches(":focus-visible") ?? false });
  useEffect(() => {
    if (!focusTarget.current || dialog) return;
    const { id, keyboard } = focusTarget.current;
    focusTarget.current = null;
    // After a mouse click the page does not scroll after the card
    (document.getElementById(checkId(id)) ?? document.getElementById(MORE_ID))?.focus({ preventScroll: !keyboard });
  });

  // A dialog from the address opens once per address; an unknown task does not open it
  const [handled, setHandled] = useState<string | null>(null);
  if (handled !== taskId) {
    setHandled(taskId);
    const task = p.tasks.find((t) => t.id === taskId);
    if (task) open(task);
  }

  function closeDialog(which: typeof dialog) {
    // The save ends, and another dialog is already in place of its own
    if (latest.current.dialog !== which) return;
    setDialog(null);
    if (taskId !== null) router.replace(`/projekty/${p.id}`, { scroll: false });
  }

  function describeStatus(t: Task, after: Project): [text: string, extra?: { label: string; onClick: () => void }] {
    const a = condition(after, data.today);
    if (after.status === "wip" && a.open === 0)
      return [
        `Wszystkie zadania zrobione · ${a.done}/${a.total}`,
        { label: "Zakończ projekt", onClick: finish },
      ];
    const forecastText = ` · prognoza ${a.forecast ? dm(a.forecast) : "—"}`;
    const m = after.milestones.find((x) => x.id === t.milestoneId);
    const state = m && milestoneState(after, m, data.today);
    if (m && state?.label === "zrobiony" && milestoneState(p, m, data.today).label !== "zrobiony") return [`Kamień „${m.name}” zrobiony · ${state.done}/${state.total}${forecastText}`];
    return [`„${t.title}” → ${TASK_STATUS[t.status].label} · ${a.done}/${a.total}${forecastText}`];
  }

  function changeStatus(t: Task, status: TaskStatus, byMouse = false) {
    if (t.status === status) return;
    const previousFocus = focusTarget.current;
    if (!byMouse) followCard(t.id);
    const newFocus = focusTarget.current;
    const changed = { status, doneOn: status === "done" ? data.today : null };
    const description = describeStatus({ ...t, ...changed }, withTask(p, t, changed));
    void save(t, status, () => setTaskStatus(t.id, status), () => description, { projectId: p.id, change: (x) => withTask(x, t, changed) }).then((ok) => {
      // A rejected repeat does not rerender anything, so only the next render would take the focus
      if (!ok && focusTarget.current === newFocus) focusTarget.current = previousFocus;
    });
  }

  function removeTask(t: Task) {
    void save(t, "delete", () => deleteTask(t.id), () => [`Usunięto zadanie „${t.title}”`], { projectId: p.id, change: (x) => withTask(x, t, null) });
  }

  function addNewTask(i: TaskInput, suffix: string, onError: (message: string) => void): Promise<boolean> {
    const { block, ...fields } = i;
    const t: Task = { ...fields, id: crypto.randomUUID(), doneOn: i.status === "done" ? data.today : null, updatedAt: "", block: null, future: [] };
    const description = `Dodano „${i.title}”${suffix} · ${plPlural(p.tasks.length + 1, "zadanie", "zadania", "zadań")}${block ? ` · blok ${blockLabel(block, data.today)}` : ""}`;
    return save(t, "add", () => addTask(p.id, i), () => [description], { projectId: p.id, change: (x) => withTask(x, t, t) }, onError);
  }

  // The block from when the dialog opened goes together with the new one, so that the server knows whether the dialog
  // touched it
  function saveDialog(t: Task, i: TaskInput, onError: (message: string) => void): Promise<boolean> {
    const { block, ...fields } = i;
    const seen = t.block && { date: t.block.date, startMin: t.block.startMin, endMin: t.block.endMin };
    const changed = { ...fields, doneOn: i.status !== "done" ? null : t.status === "done" ? t.doneOn : data.today };
    if (i.status !== t.status) followCard(t.id);
    const [text, extra] = i.status === t.status ? [`Zapisano „${i.title}”`] : describeStatus({ ...t, ...changed }, withTask(p, t, changed));
    const blockText =
      block && (!seen || blockLabel(block, data.today) !== blockLabel(seen, data.today))
        ? ` · blok ${blockLabel(block, data.today)}`
        : t.block && !block
          ? // A block that is not the task's own stays, only the task leaves it
            t.block.own ? " · blok zdjęty z Kalendarza" : " · zadanie zdjęte z bloku"
          : "";
    return save(t, "dialog", (version) => saveTask(t.id, i, { updatedAt: version, block: seen }), () => [text + blockText, extra], { projectId: p.id, change: (x) => withTask(x, t, changed) }, onError);
  }

  const actions = { onStatus: (t: Task, to: TaskStatus) => changeStatus(t, to), onOpen: open, onDelete: removeTask };

  const c = condition(p, data.today);
  const readout = projectReadout(p, data);
  const conditionReadout = readout.find((r) => r.k === "Kondycja")!;
  const badge =
    c.key === "none"
      ? PROJECT_STATUS[p.status]
      : c.key === "done"
        ? c.label
        : `${c.label} · ${c.key === "all" ? "wszystko zrobione" : c.key === "new" ? `ocena od ${dm(c.evalOn!)}` : slackText(c.slack)}`;
  const repoHref = repoUrl(p.repo);
  // The dialog keeps the project version from its opening, so during a save it would be outdated at once
  const edit = pending ? undefined : () => setEditing(true);

  return (
    <div className="flex min-w-0 flex-col">
      <ModuleHeader
        ask
        title={p.title}
        webParent="Projekty"
        webParentHref="/projekty"
        webAction={
          <Button className="gap-1.5 shadow-none has-[>svg]:px-4" onClick={() => open(null)}>
            <Plus aria-hidden="true" className="size-[15px]" />
            Dodaj zadanie
          </Button>
        }
      />

      <div className="box-border flex w-full flex-col gap-5 px-7 pt-6 pb-10">
        <div className={cn("flex items-end justify-between gap-4 max-[1100px]:flex-wrap", ENTRANCE)}>
          <div className="min-w-0">
            <span className="kk block truncate">
              {`:: 01 · Projekty · ${data.areas.find((a) => a.id === p.areaId)?.name ?? "—"}`}
              {p.repo && " · "}
              {repoHref ? (
                <a href={repoHref} target="_blank" rel="noopener noreferrer" className="rounded-sm text-inherit no-underline underline-offset-3 outline-none hover:text-[#18181b] hover:underline focus-visible:shadow-focus">
                  {p.repo}
                </a>
              ) : (
                <span>{p.repo}</span>
              )}
            </span>
            <h2 className="m-0 mt-1.5 font-[family-name:var(--font-dm-sans)] text-[44px] leading-[46px] font-medium tracking-[-.04em] break-words">
              {p.title}
              <span className="text-[#8a8a86]"> / projekt</span>
            </h2>
            {p.description && <p className="m-0 mt-1.5 max-w-[90ch] text-sm leading-5 break-words whitespace-pre-line text-[#52525b]">{p.description}</p>}
          </div>
          <div className="flex flex-none items-center gap-2">
            <TooltipProvider>
              <Tooltip>
                <TooltipTrigger asChild>
                  <span
                    tabIndex={0}
                    className="inline-flex h-8 cursor-default items-center gap-[7px] rounded-md px-3 text-[13px] font-medium whitespace-nowrap outline-none focus-visible:shadow-[0_0_0_2px_#1f3a2b]"
                    style={{ color: CONDITION_COLOR[c.key], background: CONDITION_BACKGROUND[c.key] }}
                  >
                    <i aria-hidden="true" className="size-2 flex-none rounded-[2px] bg-current" />
                    {badge}
                  </span>
                </TooltipTrigger>
                <TooltipContent side="bottom" align="end" className="flex max-w-[300px] min-w-[220px] flex-col gap-0.5 text-xs leading-4">
                  <b className="mb-1 font-mono text-[11px] font-medium tracking-[.06em] text-[#a1a1aa] uppercase">Kondycja</b>
                  {conditionReadout.rows.map((x) => (
                    <span key={x.k} className="flex items-baseline justify-between gap-5 py-0.5">
                      <span className="whitespace-nowrap text-[#a1a1aa]">{x.k}</span>
                      <em className="text-right font-medium text-[#fafafa] not-italic tabular-nums">{x.v}</em>
                    </span>
                  ))}
                  <span className={cn(conditionReadout.rows.length > 0 && "mt-1.5 border-t border-white/[.14] pt-1.5 text-[#a1a1aa]")}>{conditionReadout.note}</span>
                </TooltipContent>
              </Tooltip>
            </TooltipProvider>
            <Button asChild variant="outline" className={ACTION}>
              <Link href="/projekty">
                <ArrowLeft aria-hidden="true" className="size-[15px]" />
                Portfel
              </Link>
            </Button>
            {c.key === "all" && (
              <Button className="h-8 shadow-none" onClick={() => change(p, { kind: "status", to: "done" })}>
                Zakończ projekt
              </Button>
            )}
            <Button variant="outline" aria-haspopup="dialog" disabled={!edit} className={ACTION} onClick={edit}>
              <Pencil aria-hidden="true" className="size-[15px]" />
              Edytuj
            </Button>
          </div>
        </div>

        {/* The condition has its own colour in the readout, not only green or red */}
        <div
          className={cn("[animation-delay:40ms] [&_[aria-label=Kondycja]>b]:text-(--condition) [&_[aria-label=Kondycja]>b+span]:text-(--condition)", ENTRANCE)}
          style={{ "--condition": CONDITION_COLOR[c.key] } as CSSProperties}
        >
          <LearnReadouts items={readout} label="Odczyt projektu" />
        </div>

        {/* Under 1340 px the axis and the milestone tiles do not fit next to the right column */}
        <div className="grid grid-cols-[minmax(0,1fr)_340px] items-start gap-4 max-[1340px]:grid-cols-1">
          <div className="flex min-w-0 flex-col gap-4">
            <Milestones data={data} project={p} selected={milestone?.id ?? null} onSelect={setSelected} onEdit={edit} />

            <section aria-labelledby="tk-t" className={cn(PANEL, "[animation-delay:120ms]")}>
              {/* Many milestones wrap under the title instead of being cut off */}
              <div className={cn(HEADER, "flex-wrap")}>
                <span id="tk-t" className="kk whitespace-nowrap">
                  {":: 03 · "}
                  <b>Zadania</b>
                  {` · ${tasks.length}`}
                </span>
                <div className="flex min-w-0 items-center gap-2">
                  {p.milestones.length > 0 && (
                    <ToggleGroup type="single" aria-label="Filtr kamienia milowego" value={milestone?.id ?? "all"} onValueChange={(v) => v && setSelected(v === "all" ? null : v)} className={cn(SEG, "min-w-0")}>
                      {[{ id: "all", name: "Wszystkie", label: "Wszystkie" }, ...p.milestones.map((m) => ({ ...m, label: milestoneLabel(m, p.milestones) }))].map((m) => (
                        <ToggleGroupItem key={m.id} value={m.id} title={m.name} className={cn(SEG_ITEM, "h-7 px-2.5 text-[13px]", m.id !== "all" && "min-w-0 shrink")}>
                          <span className="truncate">{m.label}</span>
                        </ToggleGroupItem>
                      ))}
                    </ToggleGroup>
                  )}
                  <ToggleGroup type="single" aria-label="Widok zadań" value={view} onValueChange={(v) => v && setView(v as typeof view)} className={cn(SEG, "flex-none")}>
                    <ToggleGroupItem value="board" className={cn(SEG_ITEM, "h-7 px-2.5 text-[13px]")}>
                      Tablica
                    </ToggleGroupItem>
                    <ToggleGroupItem value="list" className={cn(SEG_ITEM, "h-7 px-2.5 text-[13px]")}>
                      Lista
                    </ToggleGroupItem>
                  </ToggleGroup>
                </div>
              </div>
              {view === "board" ? (
                <TasksBoard
                  project={p}
                  tasks={tasks}
                  today={data.today}
                  {...actions}
                  onDrop={(t, to) => changeStatus(t, to, true)}
                  onAdd={(title, status) => {
                    const m = p.milestones.find((x) => x.id === newTaskMilestone);
                    return addNewTask({ title, milestoneId: newTaskMilestone, status, priority: "mid", due: null, note: "", block: null }, m ? ` · ${milestoneLabel(m, p.milestones)}` : "", (message) =>
                      toast.error(`Nie dodano „${title}”. ${message}`),
                    );
                  }}
                />
              ) : (
                <TasksList project={p} milestone={milestone} today={data.today} {...actions} />
              )}
              <p className="m-0 border-t border-black/[.07] px-6 py-3 font-mono text-[11.5px] leading-5 text-muted-foreground">
                {`${milestone ? milestone.name : "wszystkie kamienie"} · ${tasks.filter((t) => t.status === "done").length}/${tasks.length} zrobione · ${
                  view === "board" ? "przeciągnij kartę albo użyj menu „…” → Przenieś do" : "odhacz zadanie albo zmień status w menu „…”"
                }`}
              </p>
            </section>
          </div>
          <ProjectSide data={data} project={p} onEdit={edit} />
        </div>
      </div>

      {question}
      {dialog && (
        <TaskDialog
          key={dialog.openCount}
          project={p}
          task={dialog.task}
          data={data}
          milestoneId={newTaskMilestone}
          onSave={(i, onError) => (dialog.task ? saveDialog(dialog.task, i, onError) : addNewTask(i, "", onError))}
          onDelete={(t) => {
            closeDialog(dialog);
            removeTask(t);
          }}
          onClose={() => closeDialog(dialog)}
        />
      )}
      {editing && <EditProjectDialog project={p} data={data} onClose={() => setEditing(false)} onSaved={() => {}} />}
    </div>
  );
}
