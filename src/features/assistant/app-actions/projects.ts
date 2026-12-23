// Projects for the agent: projects with their milestones and fixed blocks, tasks and areas
import { z } from "zod";

import type { IsoDate } from "@/components/controls/calendar-math";
import { isoDateSchema } from "@/features/calendar/schemas";
import { addDays } from "@/features/calendar/view-range";
import { plain } from "@/features/food/library";
import { readAllPages } from "@/features/learn/load-learn";
import { deleteArea, saveArea } from "@/features/projects/area-actions";
import { seriesLabel } from "@/features/projects/blocks-model";
import { loadProjects } from "@/features/projects/load-projects";
import { PROJECT_STATUS, type Area, type Milestone, type Project, type ProjectsData, type SeriesPlan, type Task } from "@/features/projects/model";
import { addProject, changeProject, undoProject, type SaveResult } from "@/features/projects/project-actions";
import { leaveQuestion, newProjectChange, projectChange, NOTHING_NAMED, projectError, taskError, type ProjectChange, type ProjectInput, type SaveChange } from "@/features/projects/project-change";
import { areaInputSchema, projectInputSchema, taskInputSchema } from "@/features/projects/schemas";
import { addTasks, deleteTask, saveTask, type TaskInput } from "@/features/projects/task-actions";
import { hhmm, plPlural } from "@/features/sport/model";
import type { Json } from "@/types/database";
import { dayText, Refusal } from "../changes/planned-change";
import { clean } from "../context/facts";
import { action, byRef, hasRef, onCard, refOf, refSchema, type AppModule, type Env, type Part } from "./core";

const NONE = "none";
const date = isoDateSchema;
const dateOrNone = z.union([isoDateSchema, z.literal(NONE)]);
const start = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Godzina ma postać GG:MM.");
const minutesOf = (hour: string) => Number(hour.slice(0, 2)) * 60 + Number(hour.slice(3, 5));
const link = { href: "/projekty", label: "Pokaż w Projektach" };
const linkTo = (id: string) => ({ href: `/projekty/${id}`, label: "Pokaż projekt" });
const DEFAULT_MINUTES = 60;
const STALE = "Projekt zmienił się w międzyczasie. Przeczytaj go jeszcze raz.";
const TASK_STATUS = { todo: "do zrobienia", doing: "w toku", done: "zrobione" };
const PRIORITY = { hi: "ważne", mid: "średnio ważne", lo: "mało ważne" };

async function loadOne({ supabase, userId }: Env, id: string): Promise<{ data: ProjectsData; p: Project }> {
  const data = await loadProjects(supabase, userId, id);
  const p = data.projects[0];
  if (!p) throw new Refusal("Nie ma takiego projektu. Numery są w wyniku read.");
  return { data, p };
}
const projectBy = async (env: Env, ref: string) => loadOne(env, (await byRef(env, "projects", ref, "projekt")).id);
// The rules of the app, in its own words
function check(schema: z.ZodType, value: unknown): void {
  const parsed = schema.safeParse(value);
  if (!parsed.success) throw new Refusal(parsed.error.issues[0].message);
}
const refuse = (message: string | null) => {
  if (message) throw new Refusal(message);
};
const dateOr = (value: string | null | undefined, now: IsoDate | null): IsoDate | null => (value === NONE ? null : (value ?? now));

// Rows ----------------------------------------------------------------------------------------------------------------

// One save makes rows in several tables, so run() returns all their ids joined with commas. Ids of different tables
// never repeat: every part can look for all of them.
const madeOf = (id: string | undefined) => (id ? id.split(",") : []);
function saved(result: SaveResult, own: string[] = []): { ok: boolean; message?: string; id?: string } {
  if (!result.ok) return { ok: false, message: result.message };
  const undo = result.undo as { tasks_created: string[]; log_ids: string[]; blocks_created: string[] } | undefined;
  return { ok: true, id: [...own, ...(undo ? [...undo.tasks_created, ...undo.log_ids, ...undo.blocks_created] : [])].join(",") };
}
// project_tasks have to stand before these parts: a row on the list of a block takes its state from the project task.
const blockParts = (blocks: string[]): Part[] => [
  { table: "blocks", column: "id", values: blocks },
  { table: "project_blocks", column: "block_id", values: blocks, key: ["block_id"] },
  { table: "learn_course_blocks", column: "block_id", values: blocks, key: ["block_id"] },
  { table: "habit_blocks", column: "block_id", values: blocks, key: ["habit_id", "valid_from"] },
  { table: "block_exceptions", column: "block_id", values: blocks, key: ["block_id", "occurrence_date"] },
  { table: "block_statuses", column: "block_id", values: blocks, key: ["block_id", "occurrence_date"] },
  { table: "tasks", column: "block_id", values: blocks },
];
const newTaskParts = (made: string[]): Part[] => [{ table: "project_tasks", column: "id", values: made }, { table: "project_log", column: "id", values: made }, ...blockParts(made)];

// What a change of a project can reach besides its own row. blocks: with their days and tasks, renamed: only the title.
type Touched = { blocks: string[]; renamed: string[]; tasks: string[] };
async function touchedBy({ supabase, userId, clock }: Env, p: Project, change: SaveChange): Promise<Touched> {
  const changesBlocks = (change.blocks?.length ?? 0) > 0;
  const isRenamed = change.project?.title !== undefined && change.project.title !== p.title;
  const links =
    changesBlocks || isRenamed
      ? await readAllPages((first, last) => supabase.from("project_blocks").select("project_id, origin, blocks(*)").eq("user_id", userId).eq("project_id", p.id).order("block_id", { ascending: true }).range(first, last))
      : [];
  const ahead = new Set(p.future.map((b) => b.blockId));
  const blocks = changesBlocks ? links.map((l) => l.blocks).filter((b) => b.recurrence !== null || ahead.has(b.id) || b.start_local.slice(0, 10) >= clock.today).map((b) => b.id) : [];
  if (blocks.length > 0) {
    const { data, error } = await supabase.from("block_exceptions").select("block_id").in("block_id", blocks).not("trip_id", "is", null).limit(1);
    if (error) throw new Error(`Assistant action: exceptions ${error.code}`);
    // The database writes these days by itself after every change of a block, so it is not certain that the rows would come back the same
    if (data.length > 0) throw new Refusal("Stały blok tego projektu ma dni zwolnione przez wyjazd i takiej zmiany nie dałoby się cofnąć. Ta osoba może ją zrobić sama w Projektach.");
  }
  // The tasks in the Trash lose a deleted milestone too
  const gone = change.milestones ? p.milestones.filter((m) => !change.milestones!.some((x) => x.id === m.id)).map((m) => m.id) : [];
  const { data: without, error } = gone.length > 0 ? await supabase.from("project_tasks").select("id").eq("user_id", userId).in("milestone_id", gone) : { data: [], error: null };
  if (error) throw new Error(`Assistant action: tasks ${error.code}`);
  const closed = change.close_open ? p.tasks.filter((t) => t.status !== "done").map((t) => t.id) : [];
  return { blocks, renamed: isRenamed ? links.map((l) => l.blocks.id) : [], tasks: [...closed, ...without.map((t) => t.id)] };
}

// Tasks of a request --------------------------------------------------------------------------------------------------

const blockFields = z.object({ date, start, minutes: z.number().int().min(15).max(1440).nullish() });
const taskDetails = {
  status: z.enum(["todo", "doing", "done"]).nullish(),
  priority: z.enum(["hi", "mid", "lo"]).nullish(),
  note: z.string().max(5000).nullish(),
};
const newTaskFields = z.object({ title: z.string().trim().min(1).max(200), milestone: z.string().trim().min(1).max(80).nullish(), due: date.nullish(), block: blockFields.nullish(), ...taskDetails });
const TASK_FIELDS = 'title: tekst, milestone?: nazwa kamienia, status?: todo|doing|done, priority?: hi|mid|lo, due?: "RRRR-MM-DD", note?: tekst, block?: { date: "RRRR-MM-DD", start: "GG:MM", minutes? } (blok w Kalendarzu na to zadanie)';
// milestone: its name, because a milestone of a new project has no id yet
type NewTask = TaskInput & { milestone: string | null };

const slot = ({ date: on, start: hour, minutes }: z.infer<typeof blockFields>): TaskInput["block"] => ({ date: on, startMin: minutesOf(hour), endMin: minutesOf(hour) + (minutes ?? DEFAULT_MINUTES) });
function milestoneBy(milestones: { id: string | null; name: string }[], text: string): { id: string | null; name: string } {
  const found = milestones.find((m) => plain(m.name) === plain(text)) ?? milestones.find((m) => text.startsWith("#") && hasRef(m.id, text));
  if (!found) throw new Refusal(`Nie ma kamienia „${clean(text)}” w tym projekcie. ${milestones.length > 0 ? `Są: ${milestones.map((m) => clean(m.name)).join(", ")}.` : "Projekt nie ma kamieni."}`);
  return found;
}
function newTask(t: z.infer<typeof newTaskFields>, milestones: { id: string | null; name: string }[], projectStart: IsoDate | null, now: Pick<ProjectsData, "today" | "nowMin">): NewTask {
  const milestone = t.milestone ? milestoneBy(milestones, t.milestone) : null;
  const task: NewTask = { title: t.title, milestoneId: milestone?.id ?? null, milestone: milestone?.name ?? null, status: t.status ?? "todo", priority: t.priority ?? "mid", due: t.due ?? null, note: t.note ?? "", block: t.block ? slot(t.block) : null };
  check(taskInputSchema, task);
  const error = taskError({ ...task, milestoneId: null }, task.block, { start: projectStart, milestones: [] }, now, null);
  if (error) throw new Refusal(`${clean(t.title)}: ${error}`);
  return task;
}
const slotText = (b: TaskInput["block"], today: IsoDate) => (b ? `blok ${dayText(b.date, today)} ${hhmm(b.startMin)}–${hhmm(b.endMin)}` : "bez bloku");
// Up to 50 tasks have to fit on one card
const TASK_NOTE = 60;
const taskText = (t: NewTask, today: IsoDate) =>
  [clean(t.title), t.status !== "todo" && TASK_STATUS[t.status], t.priority !== "mid" && PRIORITY[t.priority], t.milestone && `kamień ${clean(t.milestone)}`, t.due && `termin ${dayText(t.due, today)}`, t.block && slotText(t.block, today), t.note.trim() && onCard("notatka", t.note, TASK_NOTE)].filter(Boolean).join(", ");

// Projects ------------------------------------------------------------------------------------------------------------

// was: the project as it was planned from. Not its version: undoing changes that too, and then the change could not be
// brought back.
type Changed = { id: string; change: ProjectChange; was: string; lost: number; touched: Touched };
type New = { values: ProjectInput; tasks: NewTask[] };

const currentSeries = (p: Project): SeriesPlan | null => {
  const series = p.status === "wip" ? p.series : p.plan;
  return series && { days: series.days, startMin: series.startMin };
};
const valuesOf = (p: Project): ProjectInput => ({
  title: p.title,
  areaId: p.areaId,
  status: p.status,
  start: p.start,
  due: p.due,
  repo: p.repo,
  description: p.description,
  planHours: p.planHours,
  series: currentSeries(p),
  milestones: p.milestones.map(({ id, name, from, to }) => ({ id, name, from, to })),
});

async function planChanged(env: Env, data: ProjectsData, p: Project, change: ProjectChange, mayLose: boolean) {
  const { change: save, lostTasks, notice } = projectChange(p, change, data);
  if (lostTasks > 0 && !mayLose) throw new Refusal(`Z Kalendarza zniknęłyby własne zadania tej osoby wpisane do bloków projektu: ${lostTasks}. Zapytaj o to, a po zgodzie podaj loseTasks: true.`);
  const input: Changed = { id: p.id, change, was: JSON.stringify(valuesOf(p)), lost: lostTasks, touched: await touchedBy(env, p, save) };
  return { input, log: save.log ?? [], notice };
}
async function runChanged(r: Changed, env: Env) {
  const { data, p } = await loadOne(env, r.id);
  // What was added after the plan was made would not go back
  const now = await touchedBy(env, p, projectChange(p, r.change, data).change);
  if (JSON.stringify(valuesOf(p)) !== r.was || (["blocks", "renamed", "tasks"] as const).some((key) => now[key].join() !== r.touched[key].join())) return { ok: false, message: STALE };
  return saved(await changeProject(r.id, r.change, p.updatedAt, r.lost));
}
const changedParts = ({ id, touched }: Changed, made: string[]): Part[] => [
  { table: "projects", column: "id", values: [id] },
  { table: "project_milestones", column: "project_id", values: [id] },
  { table: "project_tasks", column: "id", values: touched.tasks },
  { table: "project_log", column: "id", values: made },
  { table: "blocks", column: "id", values: touched.renamed },
  ...blockParts([...touched.blocks, ...made]),
  { table: "tasks", column: "project_task_id", values: touched.tasks },
];

function areaBy(areas: Area[], text: string): Area {
  const found = areas.find((a) => plain(a.name) === plain(text)) ?? areas.find((a) => text.startsWith("#") && hasRef(a.id, text));
  if (!found) throw new Refusal(`Nie ma obszaru „${clean(text)}”. Są: ${areas.map((a) => clean(a.name)).join(", ")}. Nowy dodaje save_area, w osobnym wywołaniu przed tym.`);
  return found;
}

const milestoneFields = z.object({ id: refSchema.nullish(), name: z.string().trim().min(1).max(80).nullish(), from: date.nullish(), to: date.nullish() });
// The given ones change or join the present ones. Without `from` a new one starts the day after the previous one.
function withMilestones(present: ProjectInput["milestones"], list: z.infer<typeof milestoneFields>[], projectStart: IsoDate | null): ProjectInput["milestones"] {
  const result = present.map((m) => ({ ...m }));
  for (const m of [...list].sort((a, b) => (a.to ?? "").localeCompare(b.to ?? ""))) {
    const known = result.find((x) => (m.id ? hasRef(x.id, m.id) : m.name && plain(x.name) === plain(m.name)));
    if (m.id && !known) throw new Refusal(`Nie ma takiego kamienia w tym projekcie: ${m.id}.`);
    if (known) {
      Object.assign(known, { name: m.name ?? known.name, from: m.from ?? known.from, to: m.to ?? known.to });
      continue;
    }
    const { name, to } = m;
    if (!name || !to) throw new Refusal("Nowy kamień potrzebuje name i to.");
    const previous = result.map((x) => x.to).filter((d) => d < to).sort().at(-1);
    const from = previous ? addDays(previous, 1) : (projectStart ?? to);
    result.push({ id: null, name, from: m.from ?? (from > to ? to : from), to });
  }
  return result.sort((a, b) => a.from.localeCompare(b.from) || a.to.localeCompare(b.to));
}

const projectFields = z.object({
  id: refSchema.nullish(),
  name: z.string().trim().min(1).max(120).nullish(),
  area: z.string().trim().min(1).max(30).nullish(),
  status: z.enum(["plan", "wip", "hold", "done"]).nullish(),
  start: dateOrNone.nullish(),
  due: dateOrNone.nullish(),
  description: z.string().max(2000).nullish(),
  repo: z.string().max(500).nullish(),
  hours: z.number().int().min(1).max(40).nullish(),
  series: z.union([z.object({ days: z.array(z.number().int().min(1).max(7)).min(1).max(7), start }), z.literal(NONE)]).nullish(),
  milestones: z.array(milestoneFields).max(30).nullish(),
  tasks: z.array(newTaskFields).max(50).nullish(),
  closeOpen: z.boolean().nullish(),
  dropCalendar: z.boolean().nullish(),
  loseTasks: z.boolean().nullish(),
});
type ProjectFields = z.infer<typeof projectFields>;
function seriesOf(series: ProjectFields["series"], now: SeriesPlan | null): SeriesPlan | null {
  if (!series) return now;
  return series === NONE ? null : { days: [...new Set(series.days)].sort((a, b) => a - b), startMin: minutesOf(series.start) };
}
const NO_ROOM = "do terminu nie ma już miejsca na stałe bloki";

async function planNew(input: ProjectFields, env: Env) {
  const { today, nowMin } = env.clock;
  const { areas, lastAreaId, timezone, weekStart } = await loadProjects(env.supabase, env.userId);
  if (!input.name) throw new Refusal("Nowy projekt potrzebuje name.");
  const area = input.area ? areaBy(areas, input.area) : (areas.find((a) => a.id === lastAreaId) ?? areas[0]);
  if (!area) throw new Refusal("Nie ma żadnego obszaru. Najpierw dodaj go przez save_area.");
  const from = dateOr(input.start, today);
  const values: ProjectInput = {
    title: input.name,
    areaId: area.id,
    status: input.status ?? "plan",
    start: from,
    due: dateOr(input.due, null),
    repo: input.repo ?? "",
    description: input.description ?? "",
    planHours: input.hours ?? 3,
    series: seriesOf(input.series, null),
    milestones: withMilestones([], input.milestones ?? [], from),
  };
  check(projectInputSchema, values);
  refuse(projectError(values, null, today));
  const tasks = (input.tasks ?? []).map((t) => newTask(t, values.milestones, from, { today, nowMin }));
  const { notice } = newProjectChange(values, { today, nowMin, timezone, weekStart });
  return {
    input: { values, tasks },
    name: clean(values.title),
    after: [
      clean(area.name),
      PROJECT_STATUS[values.status].toLowerCase(),
      from && from !== today && `start ${dayText(from, today)}`,
      values.due && `termin ${dayText(values.due, today)}`,
      values.series && (notice ? NO_ROOM : `stałe bloki: ${seriesLabel(values.series)}`),
      input.hours && `${input.hours} h w tygodniu`,
      values.description.trim() && onCard("opis", values.description),
      values.repo.trim() && onCard("repozytorium", values.repo),
      values.milestones.length > 0 && `kamienie: ${values.milestones.map((m) => `${clean(m.name)} (do ${dayText(m.to, today)})`).join(", ")}`,
      tasks.length > 0 && `zadania: ${tasks.map((t) => taskText(t, today)).join("; ")}`,
    ].filter(Boolean).join(" · "),
    title: "Projekt dodany",
    openTitle: "Dodać projekt?",
    link,
  };
}

async function planEdit(id: string, input: ProjectFields, env: Env) {
  const { data, p } = await projectBy(env, id);
  if (input.tasks?.length) throw new Refusal("Do istniejącego projektu zadania dodaje add_tasks.");
  const to = input.status ?? p.status;
  const question = to === "wip" || to === p.status ? null : leaveQuestion(p, to);
  if (question && question.open > 0 && typeof input.closeOpen !== "boolean") throw new Refusal(`Projekt ma otwarte zadania: ${question.open}. Zapytaj, czy je zamknąć razem z projektem, i podaj closeOpen: true albo false.`);
  const leave = { closeOpen: input.closeOpen ?? false, removeCalendar: input.dropCalendar ?? false };
  const old = valuesOf(p);
  const from = dateOr(input.start, p.start);
  const values: ProjectInput = {
    title: input.name ?? old.title,
    areaId: input.area ? areaBy(data.areas, input.area).id : old.areaId,
    status: to,
    start: from,
    due: dateOr(input.due, p.due),
    repo: input.repo ?? old.repo,
    description: input.description ?? old.description,
    planHours: input.hours ?? old.planHours,
    series: to === "done" ? null : seriesOf(input.series, old.series),
    milestones: input.milestones ? withMilestones(old.milestones, input.milestones, from) : old.milestones,
  };
  const isOnlyStatus = !input.series && JSON.stringify({ ...values, status: null, series: null }) === JSON.stringify({ ...old, status: null, series: null });
  if (isOnlyStatus && to === p.status) throw new Refusal("Projekt już tak wygląda.");
  if (!isOnlyStatus) {
    check(projectInputSchema, values);
    refuse(projectError(values, p, data.today));
  }
  // With the status alone the app also moves a start that is still ahead
  const change: ProjectChange = isOnlyStatus ? { kind: "status", to, leave } : { kind: "edit", values, leave };
  const { input: changed, log, notice } = await planChanged(env, data, p, change, input.loseTasks === true);
  // The log of the project does not name these
  const unnamed = [
    values.areaId !== old.areaId && `obszar: ${clean(data.areas.find((a) => a.id === values.areaId)!.name)}`,
    values.description !== old.description && onCard("opis", values.description),
    values.repo !== old.repo && onCard("repozytorium", values.repo),
    ...values.milestones.flatMap((m) => {
      const was = old.milestones.find((x) => x.id === m.id);
      return was && was.name !== m.name ? [`kamień ${clean(was.name)} → ${clean(m.name)}`] : [];
    }),
  ].filter((text) => text !== false);
  const keepsPinned = question !== null && question.calendar > 0 && !leave.removeCalendar;
  return {
    input: changed,
    name: clean(p.title),
    before: PROJECT_STATUS[p.status].toLowerCase(),
    after: [...log.filter((text) => unnamed.length === 0 || text !== NOTHING_NAMED).map((text) => clean(text, 200)), ...unnamed, notice && NO_ROOM, keepsPinned && "bloki przypięte w Kalendarzu zostają"].filter(Boolean).join(" · "),
    needsClick: input.loseTasks === true || leave.removeCalendar || changed.touched.blocks.length > 0,
    title: "Projekt zmieniony",
    openTitle: "Zmienić projekt?",
    link: linkTo(p.id),
  };
}

const saveProjectAction = action<ProjectFields, New | Changed>({
  signature: `save_project { id?: "#…", name?: tekst, area?: nazwa obszaru, status?: plan|wip|hold|done (planowany, w toku, wstrzymany, zrobiony), start?: "RRRR-MM-DD"|"none", due?: "RRRR-MM-DD"|"none", description?: tekst, repo?: tekst, hours?: 1–40 godzin w tygodniu, series?: { days: [1–7] (1 = poniedziałek), start: "GG:MM" }|"none" (stałe bloki co tydzień), milestones?: [{ id?: "#…", name, from?, to }], tasks?: [{ ${TASK_FIELDS} }] (tylko w nowym projekcie), closeOpen?: true|false (przy done: czy zamknąć otwarte zadania), dropCalendar?: true (usuń też bloki przypięte w Kalendarzu), loseTasks?: true } dodaje projekt ze wszystkim naraz albo, z id, zmienia istniejący; pominięte pola i kamienie zostają. Nowy bez status jest planowany. Wyjście z „w toku” zwalnia przyszłe bloki projektu`,
  schema: projectFields,
  plan: (input, env) => (input.id ? planEdit(input.id, input, env) : planNew(input, env)),
  scope(r, id) {
    const made = madeOf(id);
    if ("change" in r) return changedParts(r, made);
    return [{ table: "projects", column: "id", values: made }, { table: "project_milestones", column: "project_id", values: made }, ...newTaskParts(made)];
  },
  async run(r, env) {
    if ("change" in r) return runChanged(r, env);
    const project = await addProject(r.values);
    if (!project.ok) return { ok: false, message: project.message };
    const own = [project.id!];
    if (r.tasks.length === 0) return saved(project, own);
    const { data: milestones, error } = await env.supabase.from("project_milestones").select("id, name").eq("project_id", project.id!).eq("user_id", env.userId);
    const tasks = error ? null : saved(await addTasks(project.id!, r.tasks.map((t) => ({ ...t, milestoneId: milestones.find((m) => m.name === t.milestone)?.id ?? null }))));
    if (tasks?.ok) return saved(project, [...own, tasks.id!]);
    // No project without its tasks
    await undoProject(project.undo as Json);
    return { ok: false, message: tasks?.message };
  },
});

const deleteProjectAction = action({
  signature: 'delete_project { id: "#…", dropCalendar?: true (usuń też bloki przypięte do niego w Kalendarzu) } przenosi projekt do Kosza razem z zadaniami i zwalnia jego przyszłe bloki',
  schema: z.object({ id: refSchema, dropCalendar: z.boolean().nullish() }),
  isRemoval: true,
  async plan({ id, dropCalendar }, env) {
    const { data, p } = await projectBy(env, id);
    const { input } = await planChanged(env, data, p, { kind: "delete", leave: { closeOpen: false, removeCalendar: dropCalendar ?? false } }, true);
    return { input, name: clean(p.title), before: plPlural(p.tasks.length, "zadanie", "zadania", "zadań"), after: "w Koszu", title: "Projekt usunięty", openTitle: "Usunąć projekt?", link };
  },
  scope: (r, id) => changedParts(r, madeOf(id)),
  run: runChanged,
});

const deleteMilestone = action({
  signature: 'delete_milestone { id: "#…" } usuwa kamień projektu; jego zadania trzeba najpierw przenieść przez edit_task',
  schema: z.object({ id: refSchema }),
  isRemoval: true,
  async plan({ id }, env) {
    const milestone = await byRef(env, "project_milestones", id, "kamień");
    const { data, p } = await loadOne(env, milestone.project_id);
    const old = valuesOf(p);
    const values = { ...old, milestones: old.milestones.filter((m) => m.id !== milestone.id) };
    refuse(projectError(values, p, data.today));
    const { input } = await planChanged(env, data, p, { kind: "edit", values }, false);
    return { input, name: clean(milestone.name), before: clean(p.title), title: "Kamień usunięty", openTitle: "Usunąć kamień?", link: linkTo(p.id) };
  },
  scope: (r, id) => changedParts(r, madeOf(id)),
  run: runChanged,
});

// Tasks ---------------------------------------------------------------------------------------------------------------

const addTasksAction = action({
  signature: `add_tasks { project: "#…", tasks: [{ ${TASK_FIELDS} }] } dodaje zadania do istniejącego projektu`,
  schema: z.object({ project: refSchema, tasks: z.array(newTaskFields).min(1).max(50) }),
  async plan({ project, tasks: list }, env) {
    const { data, p } = await projectBy(env, project);
    const tasks = list.map((t) => newTask(t, p.milestones, p.start, data));
    const isOne = tasks.length === 1;
    return {
      input: { project: p.id, tasks },
      name: clean(p.title),
      after: tasks.map((t) => taskText(t, data.today)).join("; "),
      title: isOne ? "Zadanie dodane" : "Zadania dodane",
      openTitle: isOne ? "Dodać zadanie?" : "Dodać zadania?",
      link: linkTo(p.id),
    };
  },
  scope: (_, id) => newTaskParts(madeOf(id)),
  run: async ({ project, tasks }) => saved(await addTasks(project, tasks)),
});

async function taskBy(env: Env, ref: string): Promise<{ data: ProjectsData; p: Project; task: Task }> {
  const { id, project_id } = await byRef(env, "project_tasks", ref, "zadanie");
  const { data, p } = await loadOne(env, project_id);
  return { data, p, task: p.tasks.find((t) => t.id === id)! };
}
const taskParts = (id: string, blocks: string[], made: string[]): Part[] => [
  { table: "project_tasks", column: "id", values: [id] },
  { table: "project_log", column: "id", values: made },
  ...blockParts([...blocks, ...made]),
  // Its rows on the lists of blocks, also of the ones that stay
  { table: "tasks", column: "project_task_id", values: [id] },
];
// Blocks that go together with the task; from any other one only the task is taken off
const ownBlocks = (task: Task) => task.future.filter((b) => b.own).map((b) => b.blockId);

const taskValues = (task: Task): TaskInput => ({
  title: task.title,
  milestoneId: task.milestoneId,
  status: task.status,
  priority: task.priority,
  due: task.due,
  note: task.note,
  block: task.block && { date: task.block.date, startMin: task.block.startMin, endMin: task.block.endMin },
});

const editTask = action({
  signature: 'edit_task { id: "#…", title?: tekst, status?: todo|doing|done, priority?: hi|mid|lo, due?: "RRRR-MM-DD"|"none", milestone?: nazwa kamienia|"none", note?: tekst, block?: { date: "RRRR-MM-DD", start: "GG:MM", minutes? }|"none" (najbliższy blok tego zadania w Kalendarzu) } zmienia zadanie projektu; pominięte pola zostają',
  schema: z.object({ id: refSchema, title: z.string().trim().min(1).max(200).nullish(), milestone: z.string().trim().min(1).max(80).nullish(), due: dateOrNone.nullish(), block: z.union([blockFields, z.literal(NONE)]).nullish(), ...taskDetails }),
  async plan(input, env) {
    const { data, p, task } = await taskBy(env, input.id);
    const { today } = data;
    const old = taskValues(task);
    const now = old.block;
    const milestoneId = input.milestone === NONE ? null : input.milestone ? milestoneBy(p.milestones, input.milestone).id : old.milestoneId;
    const next: TaskInput = {
      title: input.title ?? old.title,
      milestoneId,
      status: input.status ?? old.status,
      priority: input.priority ?? old.priority,
      due: dateOr(input.due, old.due),
      note: input.note ?? old.note,
      block: input.block === NONE ? null : input.block ? slot({ ...input.block, minutes: input.block.minutes ?? (now && now.endMin - now.startMin) }) : now,
    };
    const differs = (key: keyof TaskInput) => JSON.stringify(next[key]) !== JSON.stringify(old[key]);
    if (!(Object.keys(next) as (keyof TaskInput)[]).some(differs)) throw new Refusal("Zadanie już tak wygląda.");
    check(taskInputSchema, next);
    refuse(taskError(next, differs("block") ? next.block : null, p, data, task));
    const text = (t: TaskInput) =>
      [
        differs("title") && clean(t.title),
        differs("status") && TASK_STATUS[t.status],
        differs("priority") && PRIORITY[t.priority],
        differs("due") && (t.due ? `termin ${dayText(t.due, today)}` : "bez terminu"),
        differs("milestoneId") && (t.milestoneId ? `kamień ${clean(p.milestones.find((m) => m.id === t.milestoneId)!.name)}` : "bez kamienia"),
        differs("block") && slotText(t.block, today),
        differs("note") && onCard("notatka", t.note),
      ].filter(Boolean).join(" · ");
    return {
      input: { id: task.id, next, was: JSON.stringify(old), blocks: differs("block") && task.block?.own ? [task.block.blockId] : [] },
      name: clean(task.title),
      before: text(old),
      after: text(next),
      needsClick: input.block === NONE && now !== null,
      title: "Zadanie zmienione",
      openTitle: "Zmienić zadanie?",
      link: linkTo(p.id),
    };
  },
  scope: ({ id, blocks }, made) => taskParts(id, blocks, madeOf(made)),
  async run({ id, next, was }, env) {
    const { task } = await taskBy(env, refOf(id));
    const old = taskValues(task);
    // As text, because the database puts the fields of stored JSON in another order
    return JSON.stringify(old) === was ? saved(await saveTask(id, next, { updatedAt: task.updatedAt, block: old.block })) : { ok: false, message: STALE };
  },
});

const deleteTaskAction = action({
  signature: 'delete_task { id: "#…" } przenosi zadanie projektu do Kosza i usuwa jego przyszłe bloki',
  schema: z.object({ id: refSchema }),
  isRemoval: true,
  async plan({ id }, env) {
    const { p, task } = await taskBy(env, id);
    return { input: { id: task.id, blocks: ownBlocks(task) }, name: clean(task.title), before: clean(p.title), after: "w Koszu", title: "Zadanie usunięte", openTitle: "Usunąć zadanie?", link: linkTo(p.id) };
  },
  scope: ({ id, blocks }, made) => taskParts(id, blocks, madeOf(made)),
  async run({ id, blocks }, env) {
    const { task } = await taskBy(env, refOf(id));
    return ownBlocks(task).join() === blocks.join() ? saved(await deleteTask(id)) : { ok: false, message: STALE };
  },
});

// Areas ---------------------------------------------------------------------------------------------------------------

const saveAreaAction = action({
  signature: 'save_area { id?: "#…", name: tekst do 30 znaków } dodaje obszar projektów albo zmienia jego nazwę',
  schema: z.object({ id: refSchema.nullish(), name: z.string() }),
  async plan({ id, name: text }, env) {
    const { areas } = await loadProjects(env.supabase, env.userId);
    const found = id ? areas.find((a) => hasRef(a.id, id)) : undefined;
    if (id && !found) throw new Refusal(`Nie ma takiego obszaru: ${id}.`);
    const name = text.trim();
    const input = { id: found?.id ?? null, name };
    check(areaInputSchema, input);
    if (areas.some((a) => a.id !== found?.id && a.name.trim().toLowerCase() === name.toLowerCase())) throw new Refusal(`Obszar „${clean(name)}” już jest.`);
    return { input, name: clean(found?.name ?? name), after: found ? clean(name) : "nowy obszar", title: found ? "Obszar zmieniony" : "Obszar dodany", openTitle: found ? "Zmienić obszar?" : "Dodać obszar?", link };
  },
  scope: (a, id) => [{ table: "project_areas", column: "id", values: [a.id ?? id] }],
  run: (a) => saveArea(a),
});

// With the ones in the Trash, which move too
const projectsIn = ({ supabase, userId }: Env, area: string) =>
  readAllPages((first, last) => supabase.from("projects").select("id, deleted_at").eq("user_id", userId).eq("area_id", area).order("id", { ascending: true }).range(first, last));

const deleteAreaAction = action({
  signature: 'delete_area { id: "#…", to?: nazwa obszaru, do którego przejdą jego projekty } usuwa obszar',
  schema: z.object({ id: refSchema, to: z.string().trim().min(1).max(30).nullish() }),
  isRemoval: true,
  async plan({ id, to }, env) {
    const { areas } = await loadProjects(env.supabase, env.userId);
    const area = areas.find((a) => hasRef(a.id, id));
    if (!area) throw new Refusal(`Nie ma takiego obszaru: ${id}.`);
    if (areas.length === 1) throw new Refusal("Ostatniego obszaru nie da się usunąć.");
    const own = await projectsIn(env, area.id);
    const live = own.filter((p) => p.deleted_at === null).length;
    if (live > 0 && !to) throw new Refusal(`Ten obszar ma projekty: ${live}. Zapytaj, dokąd je przenieść, i podaj to.`);
    const target = to ? areaBy(areas.filter((a) => a.id !== area.id), to) : null;
    return {
      input: { id: area.id, to: target?.id ?? null, projects: own.map((p) => p.id) },
      name: clean(area.name),
      before: plPlural(live, "projekt", "projekty", "projektów"),
      after: target ? `projekty przejdą do: ${clean(target.name)}` : "",
      title: "Obszar usunięty",
      openTitle: "Usunąć obszar?",
      link,
    };
  },
  scope: ({ id, projects: moved }) => [
    { table: "project_areas", column: "id", values: [id] },
    { table: "projects", column: "id", values: moved },
  ],
  async run({ id, to, projects: moved }, env) {
    if ((await projectsIn(env, id)).map((p) => p.id).join() !== moved.join()) return { ok: false, message: STALE };
    const result = await deleteArea(id, to);
    return result.ok ? { ok: true } : result;
  },
});

// List ----------------------------------------------------------------------------------------------------------------

const MAX_LINES = 60;
const DAYS_BACK = 14;
type Line = { text: string; dates: (IsoDate | null)[]; isCurrent: boolean };

function linesOf(p: Project, areas: Map<string, string>, today: IsoDate): { things: Line[]; tasks: Line[] } {
  const name = clean(p.title);
  const isOpen = p.status !== "done";
  const done = (list: Task[]) => `zadania ${list.filter((t) => t.status === "done").length}/${list.length}`;
  const series = currentSeries(p);
  const milestones = new Map(p.milestones.map((m) => [m.id, clean(m.name)]));
  const project: Line = {
    text: [
      `${refOf(p.id)} projekt „${name}”`,
      PROJECT_STATUS[p.status].toLowerCase(),
      `obszar ${areas.get(p.areaId) ?? "brak"}`,
      p.start && `start ${p.start}`,
      p.due && `termin ${p.due}`,
      p.finishedOn && `skończony ${p.finishedOn}`,
      `plan ${p.planHours} h w tygodniu`,
      series && `stałe bloki: ${seriesLabel(series)}`,
      done(p.tasks),
      p.description.trim() && `opis: ${clean(p.description, 200)}`,
    ].filter(Boolean).join(", "),
    dates: [p.start, p.due, p.finishedOn],
    isCurrent: isOpen || (p.finishedOn ?? "") >= addDays(today, -DAYS_BACK),
  };
  const milestoneLine = (m: Milestone): Line => ({ text: `${refOf(m.id)} kamień „${clean(m.name)}” (${name}), ${m.from}–${m.to}, ${done(p.tasks.filter((t) => t.milestoneId === m.id))}`, dates: [m.to], isCurrent: isOpen });
  const taskLine = (t: Task): Line => ({
    text: [
      `${refOf(t.id)} zadanie „${clean(t.title, 120)}” (${name})`,
      t.doneOn ? `zrobione ${t.doneOn}` : TASK_STATUS[t.status],
      t.priority !== "mid" && PRIORITY[t.priority],
      t.due && `termin ${t.due}`,
      t.milestoneId && `kamień ${milestones.get(t.milestoneId)}`,
      t.block && `blok ${t.block.date} ${hhmm(t.block.startMin)}–${hhmm(t.block.endMin)}`,
      t.note.trim() && `notatka: ${clean(t.note, 200)}`,
    ].filter(Boolean).join(", "),
    dates: [t.due, t.doneOn, t.block?.date ?? null],
    isCurrent: isOpen && t.status !== "done",
  });
  return { things: [project, ...p.milestones.map(milestoneLine)], tasks: [...p.tasks].sort((a, b) => (a.due ?? "9999").localeCompare(b.due ?? "9999")).map(taskLine) };
}

export const projects: AppModule = {
  actions: { save_project: saveProjectAction, delete_project: deleteProjectAction, delete_milestone: deleteMilestone, add_tasks: addTasksAction, edit_task: editTask, delete_task: deleteTaskAction, save_area: saveAreaAction, delete_area: deleteAreaAction },
  async list(env, { from, to, name }) {
    const data = await loadProjects(env.supabase, env.userId);
    const areas = new Map(data.areas.map((a) => [a.id, clean(a.name)]));
    const all = data.projects.map((p) => linesOf(p, areas, data.today));
    const lines = [...all.flatMap((x) => x.things), ...all.flatMap((x) => x.tasks)];
    if (from || to || name) {
      const wanted = plain(name ?? "");
      const isIn = (d: IsoDate | null) => d !== null && d >= (from ?? "") && d <= (to ?? "9999");
      return lines.filter((l) => plain(l.text).includes(wanted) && (!(from || to) || l.dates.some(isIn))).map((l) => l.text);
    }
    const current = lines.filter((l) => l.isCurrent).map((l) => l.text);
    return [
      ...current.slice(0, MAX_LINES),
      ...(current.length > MAX_LINES ? [`Pominięto: ${current.length - MAX_LINES}. Pokaże je nazwa projektu.`] : []),
      ...(data.areas.length > 0 ? [`Obszary projektów: ${data.areas.map((a) => `${refOf(a.id)} ${clean(a.name)}`).join(", ")}`] : []),
    ];
  },
};
