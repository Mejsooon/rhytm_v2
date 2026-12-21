import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { Hook } from "@/test-utils/memory-supabase";

const { createClient } = vi.hoisted(() => ({ createClient: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createClient }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect: vi.fn(() => { throw new Error("redirect"); }) }));
vi.mock("next/server", () => ({ after: vi.fn() }));

import { changeOccurrence } from "@/features/calendar/actions";
import { setHabitArchived, setHabitCheck, setHabitProgress, updateHabit } from "@/features/habits/actions";
import { changeProject } from "@/features/projects/project-actions";
import { addTask, setTaskStatus } from "@/features/projects/task-actions";
import { setBlockStatus } from "@/features/today/status-actions";
import { deleteItems, markMissed, moveSession } from "@/features/sport/session-actions";
import { applyChange, chooseChange, declineChange, listChanges, redoChange, refreshChange, undoChange } from "./change-actions";
import { insertRow, loadConversationChanges, loadRow, type Db } from "./change-store";
import { planChanges, type Change } from "../simple/change";
import type { ChangeCard, Decision } from "./cards";
import { runDecision } from "./execute";
import type { ResolvedOp } from "./operations";
import { startTargets, type Busy, type Schedule, type Slot } from "./targets";
import { decision, exception, FRI, MON, NOW, planDb, SAT, task, THU, TODAY, uid, USER, WED } from "./test-plan";

let db: ReturnType<typeof planDb>;
let before: Hook | undefined;
const supabase = () => db.client as unknown as Db;

beforeEach(() => {
  vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
  vi.spyOn(console, "error").mockImplementation(() => {});
  before = undefined;
  db = planDb({ before: (query) => before?.(query) });
  createClient.mockImplementation(async () => db.client);
});
afterEach(() => void vi.useRealTimers());

const slot = (date: string, hour: number, durationMin: number): Slot => ({ date, startMin: hour * 60, durationMin });
const cardOf = (ops: ResolvedOp[], text = "Zdanie."): ChangeCard & { text: string } => {
  const modules = new Set(ops.map((op) => (op.kind.endsWith("_block") ? "calendar" : op.kind.includes("habit") ? "habits" : /task|project/.test(op.kind) ? "projects" : "sport")));
  return { type: "change", modules: [...modules] as ChangeCard["modules"], title: "Zrobione", openTitle: "Zmienić?", rows: ops.map((op) => [op.name, "a", "b"]), link: { href: "/", label: "Pokaż" }, text };
};
const store = async (ops: ResolvedOp[], o: Partial<Parameters<typeof insertRow>[2]> = {}) =>
  (await insertRow(supabase(), USER, { kind: "proposal", state: "open", card: cardOf(ops), ops, conversation_id: "c1", message_id: "m1", ...o })).id;
const row = async (id: string) => (await loadRow(supabase(), USER, id))!;
const apply = async (ops: ResolvedOp[]) => {
  const id = await store(ops);
  expect(await applyChange(id)).toMatchObject({ ok: true, change: { state: "applied", canUndo: true } });
  return id;
};

const DAILY: Schedule = { type: "daily", weekdays: [], timesPerWeek: null };
const OPS = {
  moveOneOff: { kind: "move_block", name: "Fryzjer", blockId: uid("Fryzjer"), date: FRI, scope: "this", before: slot(FRI, 15.5, 45), after: slot(SAT, 12, 45) },
  resizeOneOff: { kind: "resize_block", name: "Fryzjer", blockId: uid("Fryzjer"), date: FRI, scope: "this", before: slot(FRI, 15.5, 45), after: slot(FRI, 15.5, 60) },
  moveDay: { kind: "move_block", name: "Nauka", blockId: uid("Nauka"), date: THU, scope: "this", series: true, before: slot(THU, 19, 60), after: slot(FRI, 8, 60) },
  // Already moved to another day before
  moveMovedDay: { kind: "move_block", name: "Nauka", blockId: uid("Nauka"), date: "2026-11-25", scope: "this", series: true, before: slot("2026-11-26", 7, 60), after: slot("2026-11-25", 19, 60) },
  moveRest: { kind: "move_block", name: "Nauka", blockId: uid("Nauka"), date: WED, scope: "following", series: true, before: slot(WED, 19, 60), after: slot(WED, 13, 60) },
  // The first days of the series are cancelled, so the first one ahead is in its middle
  moveRestAfterCancelled: { kind: "move_block", name: "Joga", blockId: uid("Joga"), date: THU, scope: "following", series: true, before: slot(THU, 20.5, 60), after: slot(THU, 21, 60) },
  // With a project, its task and a habit
  moveRestOfProject: { kind: "move_block", name: "Praca", blockId: uid("Praca"), date: WED, scope: "following", series: true, before: slot(WED, 10, 120), after: slot(WED, 14, 120) },
  // From its first day: the same block changes, or all of it goes to the Trash
  moveWholeSeries: { kind: "move_block", name: "Angielski", blockId: uid("Angielski"), date: MON, scope: "following", series: true, before: slot(MON, 12, 60), after: slot(MON, 13, 60) },
  deleteWholeSeries: { kind: "delete_block", name: "Angielski", blockId: uid("Angielski"), date: MON, scope: "following", series: true, before: slot(MON, 12, 60) },
  resizeRest: { kind: "resize_block", name: "Nauka", blockId: uid("Nauka"), date: WED, scope: "following", series: true, before: slot(WED, 19, 60), after: slot(WED, 19, 90) },
  add: { kind: "add_block", name: "Zakupy", after: slot(SAT, 12, 60) },
  deleteOneOff: { kind: "delete_block", name: "Fryzjer", blockId: uid("Fryzjer"), date: FRI, scope: "this", before: slot(FRI, 15.5, 45) },
  deleteDay: { kind: "delete_block", name: "Nauka", blockId: uid("Nauka"), date: THU, scope: "this", series: true, before: slot(THU, 19, 60) },
  deleteRest: { kind: "delete_block", name: "Nauka", blockId: uid("Nauka"), date: WED, scope: "following", series: true, before: slot(WED, 19, 60) },
  moveRun: { kind: "move_workout", name: "Bieg · Spokojny", target: { sessionId: uid("Bieg") }, before: slot(THU, 7, 40), after: slot(FRI, 7.5, 40) },
  // No session in the database yet, only a day of the template
  moveGym: { kind: "move_workout", name: "Klatka", target: { templateId: uid("Klatka"), date: FRI }, before: slot(FRI, 17, 10), after: slot(SAT, 17, 10) },
  run: { kind: "plan_run", name: "Bieg", after: slot(SAT, 12, 60), km: 8 },
  gym: { kind: "plan_gym", name: "Klatka", templateId: uid("Klatka"), after: slot(MON, 23, 120) },
  // Of made plans
  addOfProject: { kind: "add_block", name: "Makieta", after: slot(SAT, 12, 60), projectId: uid("Fanaberia") },
  runOfPlan: { kind: "plan_run", name: "Długi bieg", after: slot(SAT, 12, 60), km: 8, runKind: "long", note: "2 km dalej niż tydzień wcześniej" },
  // In place of the template's own day, which has no session yet
  gymOfPlan: { kind: "plan_gym", name: "Klatka", templateId: uid("Klatka"), after: slot(FRI, 17, 60), weights: { [uid("press")]: 62.5 } },
  distance: { kind: "change_distance", name: "Bieg · Spokojny", sessionId: uid("Bieg"), before: { ...slot(THU, 7, 40), km: 6 }, after: { ...slot(THU, 7, 60), km: 9 } },
  distanceWithoutEnd: { kind: "change_distance", name: "Bieg · Spokojny", sessionId: uid("Długi"), before: { ...slot(SAT, 9, 60), km: null }, after: { ...slot(SAT, 9, 60), km: 12 } },
  check: { kind: "check_habit", name: "Medytacja", habitId: uid("Medytacja"), date: TODAY },
  checkWithProgress: { kind: "check_habit", name: "Czytanie", habitId: uid("Czytanie"), date: TODAY },
  uncheckWithMinutes: { kind: "uncheck_habit", name: "Czytanie", habitId: uid("Czytanie"), date: "2026-11-16" },
  schedule: { kind: "change_habit", name: "Medytacja", habitId: uid("Medytacja"), before: DAILY, after: { type: "weekdays", weekdays: [1, 3], timesPerWeek: null } },
  pause: { kind: "pause_habit", name: "Medytacja", habitId: uid("Medytacja"), before: DAILY },
  addTask: { kind: "add_task", name: "Faktura", projectId: uid("Fanaberia"), due: SAT },
  complete: { kind: "complete_task", name: "Umowa", projectId: uid("Fanaberia"), taskId: uid("Umowa"), before: "doing" },
  taskDue: { kind: "change_task_due", name: "Makieta", projectId: uid("Fanaberia"), taskId: uid("Makieta"), before: FRI, after: SAT },
  // The series of the project ends with it, so its days and tasks after the new date go too
  projectDue: { kind: "change_project_due", name: "Fanaberia", projectId: uid("Fanaberia"), before: "2026-11-30", after: "2026-11-24" },
  confirm: { kind: "confirm_block", name: "Praca", block: uid("Praca"), date: "2026-11-16", at: slot("2026-11-16", 10, 120), status: "partial" },
  sleep: { kind: "log_sleep", name: "Noc 15/16.11", date: "2026-11-16", sleptAt: "23:30", wokeAt: "07:00" },
} satisfies Record<string, ResolvedOp>;
const KINDS = Object.keys(OPS) as (keyof typeof OPS)[];

describe("every operation on the real actions", () => {
  const EXPECTED: Record<keyof typeof OPS, () => unknown> = {
    moveOneOff: () => [db.occurrences(SAT).includes(`Fryzjer ${SAT} 12:00 45`), db.all("tasks").find((t) => t.title === "Grzebień")?.due_date],
    resizeOneOff: () => db.occurrences(FRI).includes(`Fryzjer ${FRI} 15:30 60`),
    moveDay: () => [db.occurrences(THU).some((o) => o.startsWith("Nauka")), db.occurrences(FRI).filter((o) => o.startsWith("Nauka"))],
    moveMovedDay: () => db.occurrences("2026-11-25").filter((o) => o.startsWith("Nauka")),
    moveRest: () => db.occurrences(TODAY, WED).filter((o) => o.startsWith("Nauka")),
    moveRestAfterCancelled: () => db.occurrences(TODAY, THU).filter((o) => o.startsWith("Joga")),
    moveRestOfProject: () => [db.occurrences(WED).filter((o) => o.startsWith("Praca")), db.all("project_blocks").map((x) => x.origin)],
    moveWholeSeries: () => [db.occurrences(MON, "2026-11-30").filter((o) => o.startsWith("Angielski")), db.all("blocks").length],
    deleteWholeSeries: () => [db.occurrences(MON).some((o) => o.startsWith("Angielski")), db.all("trash_items").length],
    resizeRest: () => db.occurrences(TODAY, WED).filter((o) => o.startsWith("Nauka")),
    add: () => db.occurrences(SAT).includes(`Zakupy ${SAT} 12:00 60`),
    deleteOneOff: () => [db.occurrences(FRI).some((o) => o.startsWith("Fryzjer")), db.all("trash_items").length],
    deleteDay: () => [db.occurrences(THU).some((o) => o.startsWith("Nauka")), db.all("tasks").filter((t) => t.occurrence_date === THU).length],
    deleteRest: () => [db.occurrences(WED, "2026-12-20").some((o) => o.startsWith("Nauka")), db.all("block_statuses").some((s) => s.status === "done")],
    moveRun: () => db.all("sport_sessions").find((s) => s.id === uid("Bieg"))?.start_local,
    moveGym: () => db.all("sport_sessions").filter((s) => s.template_date === FRI).map((s) => s.start_local),
    run: () => db.all("runs").at(-1)?.distance_km,
    gym: () => db.all("sport_sessions").at(-1)?.end_local,
    addOfProject: () => db.all("project_blocks").filter((x) => x.block_id === db.all("blocks").at(-1)?.id).map((x) => [x.project_id, x.origin]),
    runOfPlan: () => [db.all("runs").at(-1)?.kind, db.all("sport_sessions").at(-1)?.note],
    gymOfPlan: () => [db.all("sport_sessions").filter((s) => s.template_date === FRI).length, db.all("gym_sets").map((s) => s.weight_kg)],
    distance: () => db.all("sport_sessions").find((s) => s.id === uid("Bieg"))?.end_local,
    distanceWithoutEnd: () => db.all("runs").find((s) => s.session_id === uid("Długi"))?.distance_km,
    check: () => db.all("habit_checks").length,
    checkWithProgress: () => [db.all("habit_checks").at(-1)?.minutes, db.all("habit_progress").length],
    uncheckWithMinutes: () => db.all("habit_checks").length,
    schedule: () => db.all("habit_schedules").at(-1)?.weekdays,
    pause: () => db.all("habit_schedules").at(-1)?.schedule_type,
    addTask: () => db.all("project_tasks").at(-1)?.title,
    complete: () => [db.all("project_tasks").find((t) => t.title === "Umowa")?.status, db.all("tasks").find((t) => t.title === "Umowa")?.done],
    taskDue: () => db.all("project_tasks").find((t) => t.title === "Makieta")?.due_on,
    confirm: () => db.all("block_statuses").find((s) => s.block_id === uid("Praca")),
    sleep: () => db.all("sleep_logs").find((s) => s.date === "2026-11-16"),
    projectDue: () => [db.all("projects")[0].due_on, db.occurrences("2026-11-25").some((o) => o.startsWith("Praca")), db.all("tasks").some((t) => t.title === "Umowa")],
  };
  const RESULTS: Record<keyof typeof OPS, unknown> = {
    moveOneOff: [true, SAT],
    resizeOneOff: true,
    moveDay: [false, [`Nauka ${FRI} 8:00 60`, `Nauka ${FRI} 19:00 60`]],
    moveMovedDay: ["Nauka 2026-11-25 19:00 60"],
    moveRest: [`Nauka ${TODAY} 19:00 60`, `Nauka ${WED} 13:00 60`],
    moveRestAfterCancelled: [`Joga ${THU} 21:00 60`],
    moveRestOfProject: [[`Praca ${WED} 14:00 120`], ["series", "series"]],
    moveWholeSeries: [[`Angielski ${MON} 13:00 60`, "Angielski 2026-11-30 13:00 60"], 6],
    deleteWholeSeries: [false, 1],
    resizeRest: [`Nauka ${TODAY} 19:00 60`, `Nauka ${WED} 19:00 90`],
    add: true,
    deleteOneOff: [false, 1],
    deleteDay: [false, 0],
    deleteRest: [false, true],
    moveRun: `${FRI}T07:30:00`,
    moveGym: [`${SAT}T17:00:00`],
    run: 8,
    gym: "2026-11-24T01:00:00",
    addOfProject: [[uid("Fanaberia"), "calendar"]],
    runOfPlan: ["long", "2 km dalej niż tydzień wcześniej"],
    gymOfPlan: [1, [62.5, 62.5]],
    distance: `${THU}T08:00:00`,
    distanceWithoutEnd: 12,
    check: 2,
    checkWithProgress: [30, 0],
    uncheckWithMinutes: 0,
    schedule: [1, 3],
    pause: "paused",
    addTask: "Faktura",
    complete: ["done", true],
    taskDue: SAT,
    confirm: expect.objectContaining({ status: "partial", moves: 1 }),
    sleep: expect.objectContaining({ slept_at: "23:30", woke_at: "07:00" }),
    projectDue: ["2026-11-24", false, false],
  };

  it.each(KINDS)("%s: applied, undone, applied again and undone again", async (kind) => {
    const start = db.plan();
    const id = await store([OPS[kind]]);
    expect(await applyChange(id)).toMatchObject({ ok: true, change: { state: "applied" } });
    expect(EXPECTED[kind]()).toEqual(RESULTS[kind]);
    for (let round = 0; round < 2; round++) {
      expect(await undoChange(id)).toMatchObject({ ok: true, change: { state: "undone" } });
      expect(db.plan()).toEqual(start);
      if (round === 0) expect(await redoChange(id)).toMatchObject({ ok: true, change: { state: "applied" } });
      if (round === 0) expect(EXPECTED[kind]()).toEqual(RESULTS[kind]);
    }
  });

  it.each(KINDS)("%s: cut in the middle, the truth comes from the plan", async (kind) => {
    const start = db.plan();
    // Applied, but the last write of the card never came
    const id = await apply([OPS[kind]]);
    const applied = db.plan();
    const stored = db.all("assistant_changes")[0];
    const saved = stored.undo as { items: { id?: string; known?: string[] }[] };
    if (saved.items[0].known) delete saved.items[0].id;
    Object.assign(stored, { state: "applying", applied_at: null, after: null });
    expect(await refreshChange(id)).toMatchObject({ ok: true, change: { state: "applying" } });
    vi.setSystemTime(NOW.getTime() + 370_000);
    expect(await refreshChange(id)).toMatchObject({ ok: true, change: { state: "applied" } });
    expect(db.plan()).toEqual(applied);
    // Later edits are not known now, so it asks
    expect(await undoChange(id)).toMatchObject({ ok: false, conflict: expect.stringContaining("nie wiadomo") });
    expect(db.plan()).toEqual(applied);
    expect(await undoChange(id, { force: true })).toMatchObject({ ok: true });
    if (OPS[kind].kind === "add_block") expect(db.all("trash_items")).toHaveLength(1);
    else expect(db.plan()).toEqual(start);

    // Undone, but the card does not know
    Object.assign(stored, { state: "undoing", state_at: new Date(NOW.getTime() - 370_000).toISOString() });
    expect(await refreshChange(id)).toMatchObject({ ok: true, change: { state: "undone" } });
  });

  it.each(KINDS)("%s: nothing was done before the function died", async (kind) => {
    const start = db.plan();
    const id = await apply([OPS[kind]]);
    await undoChange(id);
    Object.assign(db.all("assistant_changes")[0], { state: "applying", applied_at: null, after: null, state_at: new Date(NOW.getTime() - 370_000).toISOString() });
    expect(await refreshChange(id)).toMatchObject({ ok: true, change: { state: "failed", note: expect.stringContaining("tak, jak było") } });
    expect(db.plan()).toEqual(start);
  });
});

describe("later edits", () => {
  const project = () => db.all("projects")[0];
  const values = () => {
    const p = project() as Record<string, never>;
    return { title: p.title, areaId: p.area_id, status: p.status, start: p.start_on, due: p.due_on, repo: p.repo, description: p.description, planHours: p.plan_hours, series: { days: [1, 3], startMin: 600 }, milestones: [{ id: uid("stone"), name: "Start", from: "2026-11-01", to: "2026-11-30" }] };
  };
  const made = () => db.all("blocks").at(-1)!.id as string;
  const habitInput = (schedule: Schedule, o: object = {}) => ({ name: "Medytacja", schedule, remindAt: null, showOnToday: true, goal: null, ...o });

  // edit: by hand after the change. conflict: what the card says. check: after "Cofnij mimo to"
  const CASES: [string, keyof typeof OPS, () => unknown, string, () => void][] = [
    ["a moved block moved again", "moveOneOff", () => changeOccurrence({ blockId: uid("Fryzjer"), date: SAT, scope: "this", patch: { startMin: 800 } }), "termin", () => expect(db.occurrences(FRI)).toContain(`Fryzjer ${FRI} 15:30 45`)],
    ["a moved block done", "moveOneOff", () => Object.assign(db.all("block_statuses").find((s) => s.block_id === uid("Fryzjer"))!, { status: "done", decided_at: "2026-11-21T13:00:00+00:00" }), "zrobiony 21.11", () => expect(db.all("block_statuses").filter((s) => s.block_id === uid("Fryzjer"))).toMatchObject([{ occurrence_date: FRI, status: "done", moves: 2 }])],
    ["a moved block in the Trash", "moveOneOff", () => db.trashBlock(uid("Fryzjer")), "Kosz", () => expect([db.occurrences(FRI).includes(`Fryzjer ${FRI} 15:30 45`), db.all("trash_items").length]).toEqual([true, 0])],
    ["a deleted block restored and changed", "deleteOneOff", () => restoreFromTrash({ duration_min: 90 }), "długość", () => expect(db.occurrences(FRI)).toContain(`Fryzjer ${FRI} 15:30 45`)],
    ["one day moved again", "moveDay", () => changeOccurrence({ blockId: uid("Nauka"), date: THU, scope: "this", patch: { startMin: 540 } }), "dzień 19.11", () => expect(db.occurrences(THU)).toContain(`Nauka ${THU} 19:00 60`)],
    ["a task in the new half", "moveRest", () => db.all("tasks").push({ ...task("Nowe", "Nauka", SAT), block_id: made() }), "zadanie „Nowe”", () => expect(db.all("tasks").find((t) => t.title === "Nowe")).toMatchObject({ block_id: uid("Nauka"), occurrence_date: SAT, due_date: SAT })],
    ["a done day in the new half", "moveRest", () => db.all("block_statuses").push({ ...decision("Nauka", FRI, "done", { decided_at: "2026-11-20T20:00:00+00:00" }), block_id: made() }), "zrobiony 20.11", () => expect(db.all("block_statuses").filter((s) => s.occurrence_date === FRI && s.status === "done")).toMatchObject([{ block_id: uid("Nauka") }])],
    ["a deleted day in the new half", "moveRest", () => changeOccurrence({ blockId: made(), date: FRI, scope: "this", delete: true }), "usunięty dzień 20.11", () => expect(db.occurrences(FRI).some((o) => o.startsWith("Nauka"))).toBe(false)],
    ["a note in the new half", "moveRest", () => changeOccurrence({ blockId: made(), date: WED, scope: "all", patch: { note: "Ważne" } }), "notatka", () => expect(db.all("blocks").filter((b) => b.title === "Nauka")).toHaveLength(1)],
    ["the new half in the Trash", "moveRest", () => db.trashBlock(made()), "Koszu", () => expect([db.all("trash_items").length, db.all("blocks").filter((b) => b.title === "Nauka").length]).toEqual([0, 1])],
    ["an added block with a task", "add", () => db.all("tasks").push({ ...task("Mleko", "x", SAT), block_id: made() }), "trafi z nimi do Kosza", () => expect(db.all("trash_items")).toMatchObject([{ title: "Zakupy", payload: { tasks: [{ title: "Mleko" }] } }])],
    ["a run moved again", "moveRun", () => moveSession({ sessionId: uid("Bieg") }, SAT, "10:00"), "termin", () => expect(db.all("sport_sessions")[0]).toMatchObject({ start_local: `${THU}T07:00:00`, end_local: `${THU}T07:40:00` })],
    ["a moved run missed", "moveRun", () => markMissed({ sessionId: uid("Bieg") }, "tired"), "niezrobiony", () => expect(db.all("sport_sessions")[0]).toMatchObject({ start_local: `${THU}T07:00:00`, skip_reason: "tired" })],
    ["a planned run with a note", "run", () => Object.assign(db.all("sport_sessions").at(-1)!, { note: "Interwały" }), "notatka", () => expect(db.all("sport_sessions")).toHaveLength(2)],
    ["a distance changed again", "distance", () => Object.assign(db.all("runs")[0], { distance_km: 11 }), "dystans", () => expect(db.all("runs")[0].distance_km).toBe(6)],
    ["a checked habit with other progress", "checkWithProgress", () => setHabitProgress(uid("Czytanie"), TODAY, 20), "wpisana ilość", () => expect(db.all("habit_progress")).toMatchObject([{ qty: 10 }])],
    ["a schedule changed again", "schedule", () => updateHabit(uid("Medytacja"), habitInput({ type: "times_per_week", weekdays: [], timesPerWeek: 2 })), "częstotliwość", () => expect(db.all("habit_schedules").filter((v) => v.habit_id === uid("Medytacja"))).toHaveLength(1)],
    ["an added task with a note", "addTask", () => Object.assign(db.all("project_tasks").at(-1)!, { note: "x" }), "notatka", () => expect(db.all("project_tasks").at(-1)!.deleted_at).toBeTruthy()],
    ["a finished task reopened", "complete", () => setTaskStatus(uid("Umowa"), "todo"), "stan", () => expect(db.all("project_tasks")[1].status).toBe("doing")],
    ["a task with another date", "taskDue", () => Object.assign(db.all("project_tasks")[0], { due_on: MON, updated_at: "x" }), "termin", () => expect(db.all("project_tasks")[0].due_on).toBe(FRI)],
    ["a project with another date", "projectDue", () => changeProject(uid("Fanaberia"), { kind: "edit", values: { ...values(), due: "2026-11-27" } }, project().updated_at as string), "termin", () => expect([project().due_on, db.all("tasks").some((t) => t.title === "Umowa")]).toEqual(["2026-11-30", true])],
    ["a confirmed block decided again", "confirm", () => setBlockStatus({ blockId: uid("Praca"), date: "2026-11-16", status: "missed", reason: "tired" }), "stan", () => expect(db.all("block_statuses").find((s) => s.block_id === uid("Praca"))).toMatchObject({ status: null, moves: 1 })],
    ["a night with a note", "sleep", () => Object.assign(db.all("sleep_logs").at(-1)!, { note: "Burza", feeling: 2 }), "notatka, szczegóły nocy", () => expect(db.all("sleep_logs")).toHaveLength(5)],
  ];
  const restoreFromTrash = (o: object) => {
    const [{ payload }] = db.all<{ payload: { block: object } }>("trash_items");
    db.tables.trash_items = [];
    return db.all("blocks").push({ ...payload.block, ...o });
  };

  it.each(CASES)("%s", async (_name, kind, edit, conflict, check) => {
    const id = await apply([OPS[kind]]);
    vi.setSystemTime(NOW.getTime() + 3_600_000);
    await edit();
    const edited = db.plan();
    expect(await undoChange(id)).toMatchObject({ ok: false, conflict: expect.stringContaining(conflict), change: { state: "applied" } });
    expect(db.plan()).toEqual(edited);
    expect(await undoChange(id, { force: true })).toMatchObject({ ok: true, change: { state: "undone" } });
    check();
    // No half is left next to the whole series
    expect(new Set(db.occurrences(TODAY, "2026-12-20")).size).toBe(db.occurrences(TODAY, "2026-12-20").length);
  });

  // What the undo does not touch stays and asks nothing
  const KEPT: [string, keyof typeof OPS, () => unknown, () => void][] = [
    ["another day of the series", "moveDay", () => changeOccurrence({ blockId: uid("Nauka"), date: SAT, scope: "this", patch: { startMin: 480 } }), () => expect(db.occurrences(SAT)).toContain(`Nauka ${SAT} 8:00 60`)],
    ["a deleted day of a whole moved series", "moveWholeSeries", () => changeOccurrence({ blockId: uid("Angielski"), date: "2026-11-30", scope: "this", delete: true }), () => expect(db.occurrences(MON, "2026-12-07").filter((o) => o.startsWith("Angielski"))).toEqual([`Angielski ${MON} 12:00 60`, "Angielski 2026-12-07 12:00 60"])],
    ["a deleted other day", "deleteDay", () => changeOccurrence({ blockId: uid("Nauka"), date: SAT, scope: "this", delete: true }), () => expect(db.occurrences(SAT).some((o) => o.startsWith("Nauka"))).toBe(false)],
    ["a task added to the moved day", "moveDay", () => db.all("tasks").push(task("Nowe", "Nauka", THU, { due_date: FRI })), () => expect(db.all("tasks").find((t) => t.title === "Nowe")).toMatchObject({ occurrence_date: THU, due_date: THU })],
    ["a task deleted from the moved day", "moveDay", () => (db.tables.tasks = db.all("tasks").filter((t) => t.title !== "Rozdział 1")), () => expect(db.all("tasks").some((t) => t.title === "Rozdział 1")).toBe(false)],
    ["a new name and note", "moveOneOff", () => changeOccurrence({ blockId: uid("Fryzjer"), date: SAT, scope: "this", patch: { note: "Krótko" } }), () => expect(db.all("blocks")[0]).toMatchObject({ note: "Krótko", start_local: `${FRI}T15:30:00` })],
    ["a trip that skips days", "moveDay", () => db.all("block_exceptions").push(exception("Nauka", SAT, null, { trip_id: uid("trip2") })), () => expect(db.all("block_exceptions").some((e) => e.occurrence_date === SAT)).toBe(true)],
    ["the length of a moved run", "moveRun", () => Object.assign(db.all("sport_sessions")[0], { end_local: `${FRI}T08:30:00` }), () => expect(db.all("sport_sessions")[0]).toMatchObject({ start_local: `${THU}T07:00:00`, end_local: `${THU}T08:00:00` })],
    ["the name of a habit", "schedule", () => updateHabit(uid("Medytacja"), habitInput(OPS.schedule.after, { name: "Cisza" })), () => expect(db.all("habits")[0].name).toBe("Cisza")],
    ["the name of a task", "taskDue", () => Object.assign(db.all("project_tasks")[0], { title: "Makieta 2", updated_at: "x" }), () => expect(db.all("project_tasks")[0]).toMatchObject({ title: "Makieta 2", due_on: FRI })],
    ["another field of the project, with the lost days back", "projectDue", () => changeProject(uid("Fanaberia"), { kind: "edit", values: { ...values(), description: "Nowy" } }, project().updated_at as string), () => expect([project().description, project().due_on, db.all("tasks").some((t) => t.title === "Umowa")]).toEqual(["Nowy", "2026-11-30", true])],
  ];
  it.each(KEPT)("%s stays and raises no question", async (_name, kind, edit, check) => {
    const id = await apply([OPS[kind]]);
    vi.setSystemTime(NOW.getTime() + 3_600_000);
    await edit();
    expect(await undoChange(id)).toMatchObject({ ok: true });
    check();
  });

  it("what the user has put back by hand is simply undone", async () => {
    for (const [kind, edit] of [
      ["deleteOneOff", () => restoreFromTrash({})],
      ["check", () => setHabitCheck(uid("Medytacja"), TODAY, false)],
      ["pause", () => setHabitArchived(uid("Medytacja"), false)],
    ] as const) {
      const start = db.plan();
      const id = await apply([OPS[kind]]);
      await edit();
      expect(await undoChange(id)).toMatchObject({ ok: true, change: { state: "undone" } });
      if (kind !== "pause") expect(db.plan()).toEqual(start);
    }
  });

  // Every change of a block, also through its project, with every later edit of the same series
  const BLOCK_OPS = KINDS.filter((kind) => "blockId" in OPS[kind] || kind === "projectDue");
  const EDITS: Record<string, (block: string, date: string) => unknown> = {
    task: (block, date) => db.all("tasks").push({ ...task("Nowe", "x", date), block_id: block }),
    done: (block, date) => db.all("block_statuses").push({ ...decision("x", date, "done", { decided_at: "2026-11-18T20:00:00+00:00" }), block_id: block }),
    move: (block, date) => changeOccurrence({ blockId: block, date, scope: "this", patch: { startMin: 400 } }),
    remove: (block, date) => changeOccurrence({ blockId: block, date, scope: "this", delete: true }),
    note: (block, date) => changeOccurrence({ blockId: block, date, scope: "all", patch: { note: "Ważne" } }),
    split: (block, date) => changeOccurrence({ blockId: block, date, scope: "following", patch: { startMin: 410 } }),
    end: (block, date) => changeOccurrence({ blockId: block, date, scope: "following", delete: true }),
    trash: (block) => db.trashBlock(block),
  };
  it.each(BLOCK_OPS.flatMap((kind) => Object.keys(EDITS).map((edit) => [kind, edit] as const)))("%s and then %s: nothing doubles and no work is lost", async (kind, edit) => {
    const title = kind === "projectDue" ? "Praca" : OPS[kind].name;
    const id = await apply([OPS[kind]]);
    const found = [...db.all("blocks")].reverse().find((b) => b.title === title);
    const days = db.occurrences(TODAY, "2026-12-20").filter((o) => o.startsWith(title));
    const on = (days.at(3) ?? days.at(-1))?.split(" ")[1] ?? FRI;
    if (found) await EDITS[edit](found.id as string, found.recurrence ? on : (found.start_local as string).slice(0, 10));
    const edited = db.plan();
    const names = () => db.all("tasks").map((t) => t.title as string).sort();
    const doneDays = () => db.all("block_statuses").filter((s) => s.status === "done").length;
    const [tasks, done] = [names(), doneDays()];
    const first = await undoChange(id);
    if (!first.ok) expect(db.plan()).toEqual(edited);
    const result = first.ok ? first : await undoChange(id, { force: true });
    if (!result.ok) return expect([result.message.startsWith("Nie da się cofnąć"), db.plan()]).toEqual([true, edited]);
    const ahead = db.occurrences(TODAY, "2026-12-20").filter((o) => o.startsWith(title)).map((o) => o.split(" ")[1]);
    if (!kind.includes("MovedDay")) expect(new Set(ahead).size).toBeGreaterThanOrEqual(ahead.length - 1);
    expect(db.all("blocks").filter((b) => b.title === title).length).toBeLessThanOrEqual(edit === "split" ? 2 : 1);
    expect(names()).toEqual(expect.arrayContaining(tasks));
    expect(doneDays()).toBeGreaterThanOrEqual(done);
    if (!["split", "end"].includes(edit)) expect(db.all("block_exceptions").filter((e) => e.trip_id)).toHaveLength(1);
    expect(db.all("trash_items")).toHaveLength(0);
  });

  it("is never undone into a double series, even when forced", async () => {
    const id = await apply([OPS.moveRest]);
    // The new half is split once more, so a block we do not know holds its later days
    await changeOccurrence({ blockId: made(), date: MON, scope: "following", patch: { startMin: 600 } });
    const edited = db.plan();
    for (const force of [false, true]) {
      const result = await undoChange(id, { force });
      expect(result).toMatchObject({ ok: false, message: expect.stringContaining("Nie da się cofnąć"), change: { state: "applied" } });
      expect(result).not.toHaveProperty("conflict");
      expect(db.plan()).toEqual(edited);
    }
  });

  it("a moved day that the user has split off is not called undone", async () => {
    const id = await apply([OPS.moveDay]);
    await changeOccurrence({ blockId: uid("Nauka"), date: WED, scope: "following", patch: { title: "Nauka 2" } });
    expect(await undoChange(id, { force: true })).toMatchObject({ ok: false, message: expect.stringContaining("Dnia 19.11 nie ma już w tej serii"), change: { state: "applied" } });
  });

  it("a finished or deleted workout is not brought back", async () => {
    const id = await apply([OPS.moveRun]);
    Object.assign(db.all("sport_sessions")[0], { completed: true });
    expect(await undoChange(id, { force: true })).toMatchObject({ ok: false, message: expect.stringContaining("zrobiony") });
    db = planDb();
    const gym = await apply([OPS.moveGym]);
    await deleteItems({ sessionIds: [db.all("sport_sessions").at(-1)!.id as string], occurrences: [] });
    expect(await undoChange(gym, { force: true })).toMatchObject({ ok: false, message: expect.stringContaining("już nie ma") });
  });

  it("a habit paused longer ago than the exact undo allows still returns", async () => {
    const id = await apply([OPS.pause]);
    vi.setSystemTime(NOW.getTime() + 5 * 86_400_000);
    expect(await undoChange(id)).toMatchObject({ ok: true });
    expect(db.all("habit_schedules").filter((v) => v.habit_id === uid("Medytacja")).at(-1)).toMatchObject({ valid_from: "2026-11-22", schedule_type: "daily" });
  });
});

describe("right before the change", () => {
  const refuses = async (ops: ResolvedOp[], text: string, o: Parameters<typeof store>[1] = {}) => {
    const id = await store(ops, o);
    const start = db.plan();
    const result = await applyChange(id);
    expect(result).toMatchObject({ ok: false, message: expect.stringContaining(text), change: { state: "open", note: expect.stringContaining("Nic się nie zmieniło") } });
    expect(db.plan()).toEqual(start);
    return id;
  };

  it("a thing that differs from the card is left alone, and the card says how", async () => {
    Object.assign(db.all("blocks")[0], { start_local: `${FRI}T14:00:00` });
    await refuses([OPS.moveOneOff], "inny termin niż na karcie: pt. 20.11 14:00–14:45");
    db = planDb();
    Object.assign(db.all("blocks")[0], { title: "Barber" });
    await refuses([OPS.deleteOneOff], "„Barber”");
    db = planDb();
    db.trashBlock(uid("Fryzjer"));
    await refuses([OPS.moveOneOff], "nie ma już w planie");
    db = planDb();
    db.all("block_statuses").push(decision("Nauka", SAT, "done"));
    await refuses([OPS.deleteRest], "czy się udało");
    db = planDb();
    Object.assign(db.all("runs")[0], { distance_km: 7 });
    await refuses([OPS.distance], "dystans");
    db = planDb();
    await setHabitCheck(uid("Medytacja"), TODAY, true);
    await refuses([OPS.check], "już odhaczony");
    db = planDb();
    await setHabitArchived(uid("Medytacja"), true);
    await refuses([OPS.schedule], "w archiwum");
    db = planDb();
    await setTaskStatus(uid("Umowa"), "done");
    await refuses([OPS.complete], "już zrobione");
    db = planDb();
    Object.assign(db.all("block_statuses").find((s) => s.block_id === uid("Praca"))!, { status: "done" });
    await refuses([OPS.confirm], "czy się udało");
    db = planDb();
    Object.assign(db.all("blocks")[5], { duration_min: 90 });
    await refuses([OPS.confirm], "inny termin");
    db = planDb();
    db.all("sleep_logs").push({ user_id: USER, date: "2026-11-16", slept_at: "22:00:00", woke_at: "06:00:00" });
    await refuses([OPS.sleep], "ma już wpis");
    db = planDb();
    Object.assign(db.all("projects")[0], { status: "hold" });
    await refuses([OPS.addTask], "nie jest już w toku");
  });

  it("a slot taken since the question stops the change, also across sport, midnight and a whole series", async () => {
    db.all("blocks").push({ ...db.all("blocks")[0], id: uid("Nowy"), title: "Nowy", start_local: `${SAT}T12:30:00` });
    await refuses([OPS.moveOneOff], `masz już „Nowy”`);
    await refuses([OPS.run], `masz już „Nowy”`);
    db = planDb();
    await refuses([{ ...OPS.add, after: slot(THU, 7, 30) }], "„Bieg · Spokojny”");
    db.all("sport_sessions").push({ ...db.all("sport_sessions")[0], id: uid("Noc"), start_local: `${FRI}T23:00:00`, end_local: `${SAT}T01:00:00` });
    await refuses([{ ...OPS.add, after: slot(SAT, 0.5, 30) }], "do 1:00");
    await refuses([{ ...OPS.moveRest, after: slot(WED, 22.5, 60) }], "W piątek");
    expect(db.all("assistant_changes").every((c) => c.state === "open")).toBe(true);
  });

  it("a clash that the card already showed does not stop it, a new one does", async () => {
    const busy: Busy[] = [{ ...slot(THU, 7, 40), key: `s:${uid("Bieg")}`, name: "Bieg", source: "sport" }];
    const ops = [{ ...OPS.add, after: slot(THU, 7, 60) }];
    const proposal: Decision = { outcome: "proposal", text: "Sprawdź.", card: cardOf(ops), ops };
    const stored = await runDecision(supabase(), USER, proposal, { conversationId: "c1", messageId: "m1", busy, sources: ["calendar", "sport"] });
    expect(stored).toMatchObject({ ok: true, row: { state: "open", kind: "proposal" } });
    expect(await applyChange(stored.row.id)).toMatchObject({ ok: true });
    await undoChange(stored.row.id);
    Object.assign(db.all("sport_sessions")[0], { start_local: `${THU}T07:20:00`, end_local: `${THU}T08:00:00` });
    expect(await redoChange(stored.row.id)).toMatchObject({ ok: false, message: expect.stringContaining("masz już"), change: { state: "undone" } });
  });

  it("names of a module that may not be read are not said", async () => {
    Object.assign(db.all("assistant_settings")[0], { read_modules: ["calendar"], change_modules: ["calendar"] });
    await refuses([{ ...OPS.add, after: slot(THU, 7, 30) }], "masz jeszcze trening");
  });

  it("a time that has passed, a past due date and yesterday's words stop it", async () => {
    vi.setSystemTime(new Date("2026-11-21T10:30:00Z"));
    await refuses([{ ...OPS.add, after: slot(SAT, 11, 60) }], "już minęła");
    await refuses([OPS.resizeOneOff], "już się skończyło");
    await refuses([{ ...OPS.taskDue, after: FRI }], "już minął");
    await refuses([OPS.check], "na wczoraj");
    vi.setSystemTime(NOW);
    const id = await store([OPS.add], { card: cardOf([OPS.add], "„Zakupy”: dodaję na jutro 12:00–13:00.") });
    vi.setSystemTime(NOW.getTime() + 86_400_000);
    expect(await applyChange(id)).toMatchObject({ ok: false, message: expect.stringContaining("z innego dnia") });
  });

  it("works on days with a DST change", async () => {
    vi.setSystemTime(new Date("2026-10-24T08:00:00Z"));
    const start = db.plan();
    // 25.10 has the hour 2:00–3:00 twice; the plan counts wall-clock time
    const id = await apply([{ kind: "plan_run", name: "Bieg", after: slot("2026-10-25", 1.5, 120), km: null }]);
    expect(db.all("sport_sessions").at(-1)).toMatchObject({ start_local: "2026-10-25T01:30:00", end_local: "2026-10-25T03:30:00" });
    await undoChange(id);
    expect(db.plan()).toEqual(start);
  });

  it("a planned workout is not replaced by a new one", async () => {
    await refuses([{ ...OPS.gym, after: slot(FRI, 20, 60) }], "jest już w planie: pt. 20.11 17:00");
  });

  it("a block too large to undo is not touched", async () => {
    Object.assign(db.all("blocks")[0], { note: "x".repeat(500_001) });
    await refuses([OPS.moveOneOff], "nie dałoby się potem cofnąć");
  });
});

describe("all or nothing", () => {
  const TWO = [OPS.moveOneOff, OPS.moveRun, OPS.check];

  it("several operations succeed and return together", async () => {
    const start = db.plan();
    const id = await apply(TWO);
    expect(await undoChange(id)).toMatchObject({ ok: true });
    expect(db.plan()).toEqual(start);
  });

  it("two days of one series are one undo", async () => {
    const start = db.plan();
    const id = await apply([OPS.moveDay, { ...OPS.deleteDay, date: FRI, before: slot(FRI, 19, 60) }]);
    expect(db.occurrences(THU, FRI).filter((o) => o.startsWith("Nauka"))).toEqual([`Nauka ${FRI} 8:00 60`]);
    expect(await undoChange(id)).toMatchObject({ ok: true });
    expect(db.plan()).toEqual(start);
  });

  it.each([
    ["the second is refused", "sport_sessions", "update", "XX000"],
    ["the second took effect, but its answer was lost", "sport_sessions", "update", { lost: "timeout" }],
    ["the third is refused", "habit_checks", "insert", "XX000"],
    ["the first is cut between its own writes", "tasks", "update", "XX000"],
  ] as const)("%s: the plan is as before and the card says so", async (_name, table, op, code) => {
    const start = db.plan();
    const id = await store(TWO);
    let isDone = false;
    before = (query) => {
      if (isDone || query.table !== table || query.op !== op) return;
      isDone = true;
      return code;
    };
    expect(await applyChange(id)).toMatchObject({ ok: false, message: expect.stringContaining("Wszystko jest tak, jak było"), change: { state: "failed", appliedAt: null } });
    expect(db.plan()).toEqual(start);
  });

  it("a failed repetition is undone again, not failed", async () => {
    const id = await apply(TWO);
    await undoChange(id);
    const start = db.plan();
    before = ({ table, op }) => (table === "habit_checks" && op === "insert" ? "XX000" : undefined);
    expect(await redoChange(id)).toMatchObject({ ok: false, change: { state: "undone" } });
    expect(db.plan()).toEqual(start);
  });

  it("killed between two operations: the first one is taken back", async () => {
    const start = db.plan();
    const id = await store([OPS.moveOneOff, OPS.run]);
    // The function dies together with its connection
    let isDead = false;
    before = ({ table, op }) => {
      if (table === "sport_sessions" && op === "insert") isDead = true;
      return isDead ? "dead" : undefined;
    };
    db.failRpc(() => (isDead ? "dead" : undefined));
    expect(await applyChange(id)).toMatchObject({ ok: false, message: expect.stringContaining("sprawdzi się sam") });
    expect(db.plan()).not.toEqual(start);
    expect((await (async () => { isDead = false; before = undefined; return row(id); })()).state).toBe("applying");
    vi.setSystemTime(NOW.getTime() + 370_000);
    expect(await refreshChange(id)).toMatchObject({ ok: true, change: { state: "failed", note: expect.stringContaining("tak, jak było") } });
    expect(db.plan()).toEqual(start);
  });

  it("killed, and then changed by hand: the user's plan stays and the card says what to check", async () => {
    const id = await apply([OPS.moveOneOff, OPS.moveRun]);
    // The second operation was done, but the look at it was not saved any more
    const stored = db.all("assistant_changes")[0];
    const { blocks, items } = stored.after as { blocks: object; items: unknown[] };
    Object.assign(stored, { state: "applying", applied_at: null, after: { blocks, items: items.slice(0, 1) } });
    await moveSession({ sessionId: uid("Bieg") }, SAT, "10:00");
    vi.setSystemTime(NOW.getTime() + 370_000);
    expect(await refreshChange(id)).toMatchObject({ ok: true, change: { state: "failed", note: expect.stringContaining("W planie zostało: „Bieg · Spokojny”.") } });
    expect(db.occurrences(FRI)).toContain(`Fryzjer ${FRI} 15:30 45`);
    expect(db.all("sport_sessions")[0].start_local).toBe(`${SAT}T10:00:00`);
  });

  it("an undo that fails halfway can be repeated without a question", async () => {
    const start = db.plan();
    const id = await apply(TWO);
    db.failRpc((name) => (name === "undo_block_changes" ? "XX000" : undefined));
    expect(await undoChange(id)).toMatchObject({ ok: false, message: expect.stringContaining("Nie udało się cofnąć wszystkiego"), change: { state: "failed" } });
    db.failRpc(null);
    expect(await undoChange(id)).toMatchObject({ ok: true });
    expect(db.plan()).toEqual(start);
  });

  it("is applied only when the plan really shows it", async () => {
    const id = await store([OPS.moveDay]);
    // The action says yes, but nothing is saved
    before = ({ table, op, values }) => {
      if (table === "block_exceptions" && op === "insert") Object.assign(values!, { new_start_local: `${THU}T19:00:00` });
    };
    expect(await applyChange(id)).toMatchObject({ ok: false, change: { state: "failed" } });
  });

  it("an after state too large to keep: the change stays, and undoing asks", async () => {
    const start = db.plan();
    const id = await store([OPS.moveOneOff]);
    before = ({ table, values }) => (table === "assistant_changes" && Object.keys((values as { after?: { blocks: object } })?.after?.blocks ?? {}).length > 0 ? "23514" : undefined);
    expect(await applyChange(id)).toMatchObject({ ok: true, change: { state: "applied" } });
    expect(await undoChange(id)).toMatchObject({ ok: false, conflict: expect.any(String) });
    expect(await undoChange(id, { force: true })).toMatchObject({ ok: true });
    expect(db.plan()).toEqual(start);
  });
});

describe("a made plan", () => {
  const PLAN = [OPS.addOfProject, { ...OPS.runOfPlan, after: slot(MON, 7, 60) }, OPS.gymOfPlan];
  const sets = () => db.all("gym_sets");
  const later = () => vi.setSystemTime(NOW.getTime() + 370_000);

  it("is applied and undone as a whole, also after an undo that failed halfway", async () => {
    const start = db.plan();
    const id = await apply(PLAN);
    before = ({ table, op }) => (table === "sport_sessions" && op === "delete" ? "XX000" : undefined);
    expect(await undoChange(id)).toMatchObject({ ok: false, change: { state: "failed" } });
    before = undefined;
    expect(await undoChange(id)).toMatchObject({ ok: true, change: { state: "undone" } });
    expect(db.plan()).toEqual(start);
  });

  it.each([["deleted", { deleted_at: "2026-11-17T10:00:00+00:00" }, "już nie ma"], ["finished", { status: "done" }, "nie jest już w toku"]])("a %s project stops it before anything is written", async (_name, change, text) => {
    Object.assign(db.all("projects")[0], change);
    const start = db.plan();
    const id = await store([PLAN[1], PLAN[0]]);
    expect(await applyChange(id)).toMatchObject({ ok: false, message: expect.stringContaining(text), change: { state: "open" } });
    expect(db.plan()).toEqual(start);
  });

  it.each([
    ["the weights are refused", "gym_sets", "update", "XX000"],
    ["the weights were saved, but the answer was lost", "gym_sets", "update", { lost: "timeout" }],
    ["the workout is refused", "gym_sets", "insert", "XX000"],
  ] as const)("the third fails (%s): the first two are taken back", async (_name, table, op, code) => {
    const start = db.plan();
    const id = await store(PLAN);
    let isFailed = false;
    before = (query) => {
      if (isFailed || query.table !== table || query.op !== op) return;
      isFailed = true;
      return code;
    };
    expect(await applyChange(id)).toMatchObject({ ok: false, message: expect.stringContaining("Wszystko jest tak, jak było"), change: { state: "failed" } });
    expect(db.plan()).toEqual(start);
  });

  it("a project that cannot be linked leaves no block", async () => {
    const start = db.plan();
    db.failRpc((name) => (name === "set_block_project" ? "XX000" : undefined));
    expect(await applyChange(await store(PLAN))).toMatchObject({ ok: false, change: { state: "failed" } });
    expect(db.plan()).toEqual(start);
  });

  // The function dies together with its connection, before the given write of weights
  const killedAt = async (ops: ResolvedOp[], write: number) => {
    let writes = 0;
    const isDead = () => writes >= write;
    before = ({ table, op }) => {
      if (!isDead() && table === "gym_sets" && op === "update") writes++;
      return isDead() ? "dead" : undefined;
    };
    db.failRpc(() => (isDead() ? "dead" : undefined));
    const id = await store(ops);
    await applyChange(id);
    before = undefined;
    db.failRpc(null);
    expect((await row(id)).state).toBe("applying");
    later();
    return id;
  };
  const withSquat = () => {
    db.all("exercises").push({ id: uid("squat"), user_id: USER, name: "Squat", rest_s: 90 });
    db.all("workout_template_items").push({ id: uid("item2"), template_id: uid("Klatka"), user_id: USER, exercise_id: uid("squat"), position: 1, sets_count: 1, rest_s: 90, reps_text: "8" });
    return { ...OPS.gymOfPlan, weights: { [uid("press")]: 62.5, [uid("squat")]: 80 } };
  };

  it("killed before or between the weights: the workout is not finished, so all goes back", async () => {
    for (const write of [1, 2]) {
      db = planDb({ before: (query) => before?.(query) });
      vi.setSystemTime(NOW);
      const op = withSquat();
      const start = db.plan();
      const id = await killedAt([PLAN[0], op], write);
      expect(sets()).toHaveLength(3);
      expect(await refreshChange(id)).toMatchObject({ change: { state: "failed", note: expect.stringContaining("tak, jak było") } });
      expect(db.plan()).toEqual(start);
    }
  });

  it.each([["reps", { reps: 8 }], ["a weight", { weight_kg: 70 }]])("killed before the weights, then %s typed by hand: the workout stays and is named", async (_name, typed) => {
    const id = await killedAt([OPS.gymOfPlan], 1);
    Object.assign(sets()[0], typed);
    expect(await refreshChange(id)).toMatchObject({ change: { state: "failed", note: expect.stringContaining("W planie zostało: „Klatka”") } });
    expect(sets()[0]).toMatchObject(typed);
  });

  it("killed before the block got its project: it is not called done", async () => {
    const id = await apply([OPS.addOfProject]);
    db.tables.project_blocks = db.all("project_blocks").slice(0, 1);
    Object.assign(db.all("assistant_changes")[0], { state: "applying", applied_at: null, after: null });
    later();
    expect(await refreshChange(id)).toMatchObject({ change: { state: "failed", note: expect.stringContaining("„Makieta”") } });
  });

  it.each([["reps", { reps: 8 }], ["a done set", { done: true }], ["seconds", { duration_s: 30 }], ["a distance", { distance_km: 1 }]])("%s in a workout: the undo refuses with its name, and nothing changes", async (_name, typed) => {
    const id = await apply(PLAN);
    Object.assign(sets()[0], typed);
    const edited = db.plan();
    for (const force of [false, true]) {
      expect(await undoChange(id, { force })).toMatchObject({ ok: false, message: expect.stringContaining("„Klatka” ma już wpisane serie"), change: { state: "applied" } });
      expect(db.plan()).toEqual(edited);
    }
  });

  it("a changed weight is a later edit: the undo asks first", async () => {
    const start = db.plan();
    const id = await apply(PLAN);
    Object.assign(sets()[1], { weight_kg: 65 });
    const edited = db.plan();
    expect(await undoChange(id)).toMatchObject({ ok: false, conflict: expect.stringContaining("„Klatka”: ciężary") });
    expect(db.plan()).toEqual(edited);
    expect(await undoChange(id, { force: true })).toMatchObject({ ok: true });
    expect(db.plan()).toEqual(start);
  });

  it("a weight of an exercise without a planned one counts too", async () => {
    const id = await apply([{ ...withSquat(), weights: { [uid("press")]: 62.5 } }]);
    Object.assign(sets().find((s) => s.exercise_id === uid("squat"))!, { weight_kg: 20 });
    expect(await undoChange(id)).toMatchObject({ ok: false, conflict: expect.stringContaining("ciężary") });
  });

  it("a weight that is no exact fraction is saved and undone", async () => {
    const start = db.plan();
    const id = await apply([{ ...OPS.gymOfPlan, weights: { [uid("press")]: 64.1 + 2.5 + 1e-9 } }]);
    expect(sets()[0].weight_kg).toBe(66.6);
    expect(await undoChange(id)).toMatchObject({ ok: true });
    expect(db.plan()).toEqual(start);
  });

  it("a day of the template with a session is still taken, another thing at that time still clashes", async () => {
    await moveSession({ templateId: uid("Klatka"), date: FRI }, FRI, "19:00");
    expect(await applyChange(await store([OPS.gymOfPlan]))).toMatchObject({ ok: false, message: expect.stringContaining("jest już w planie") });
    db = planDb();
    db.all("blocks").push({ ...db.all("blocks")[0], id: uid("Nowy"), title: "Nowy", start_local: `${FRI}T17:00:00` });
    expect(await applyChange(await store([OPS.gymOfPlan]))).toMatchObject({ ok: false, message: expect.stringContaining("„Nowy”") });
  });

  describe("an unfinished log of that day", () => {
    const draft = async (values: object, date = FRI, start = "18:00") => {
      const { id } = (await moveSession({ templateId: uid("Klatka"), date: FRI }, date, start)) as { id: string };
      Object.assign(db.all("sport_sessions").find((s) => s.id === id)!, { draft: true });
      Object.assign(sets()[0], values);
    };
    it("that is empty is taken over and comes back empty", async () => {
      await draft({});
      const start = db.plan();
      const id = await apply([OPS.gymOfPlan]);
      expect(sets().map((s) => s.weight_kg)).toEqual([62.5, 62.5]);
      expect(await undoChange(id)).toMatchObject({ ok: true });
      expect(db.plan()).toEqual(start);
    });
    // The draft has exactly the time that the change gives it: 17:00–17:10
    const SAME: [string, ResolvedOp, string][] = [
      ["a plan with weights", { ...OPS.gymOfPlan, after: slot(FRI, 17, 10) }, FRI],
      ["a plan without a known weight", { ...OPS.gymOfPlan, after: slot(FRI, 17, 10), weights: {} }, FRI],
      ["a moved day of the template", OPS.moveGym, SAT],
    ];
    it.each(SAME)("in the same slot, %s: comes back as a draft, also when the next operation fails", async (_name, op, date) => {
      await draft({}, date, "17:00");
      const start = db.plan();
      const id = await apply([op]);
      expect(db.all("sport_sessions").at(-1)).toMatchObject({ draft: false });
      expect(await undoChange(id)).toMatchObject({ ok: true, change: { state: "undone" } });
      expect(db.plan()).toEqual(start);
      before = ({ table, op: query }) => (table === "habit_checks" && query === "insert" ? "XX000" : undefined);
      expect(await applyChange(await store([op, OPS.check]))).toMatchObject({ ok: false, message: expect.stringContaining("Wszystko jest tak, jak było") });
      expect(db.plan()).toEqual(start);
    });
    it.each(SAME)("in the same slot, %s: a function that died before the change did nothing", async (_name, op, date) => {
      await draft({}, date, "17:00");
      const start = db.plan();
      const id = await apply([op]);
      await undoChange(id);
      Object.assign(db.all("assistant_changes")[0], { state: "applying", applied_at: null, after: null, state_at: new Date(NOW.getTime() - 370_000).toISOString() });
      expect(await refreshChange(id)).toMatchObject({ change: { state: "failed", note: expect.stringContaining("tak, jak było") } });
      expect(db.plan()).toEqual(start);
    });
    it.each(["17:00", "18:00"])("from %s that got reps after the change: the undo refuses with its name", async (time) => {
      await draft({}, FRI, time);
      const id = await apply([{ ...OPS.gymOfPlan, after: slot(FRI, 17, 10) }]);
      Object.assign(sets()[0], { reps: 8 });
      const edited = db.plan();
      for (const force of [false, true]) {
        expect(await undoChange(id, { force })).toMatchObject({ ok: false, message: expect.stringContaining("„Klatka” ma już wpisane serie"), change: { state: "applied" } });
        expect(db.plan()).toEqual(edited);
      }
    });
    it("with a typed value stops the change", async () => {
      await draft({ weight_kg: 62.5 });
      expect(await applyChange(await store([OPS.gymOfPlan]))).toMatchObject({ ok: false, message: expect.stringContaining("niedokończony wpis"), change: { state: "open" } });
    });
  });
});

describe("the card", () => {
  it("a double click and two windows apply, undo and repeat a change once", async () => {
    const id = await store([OPS.run]);
    await Promise.all([applyChange(id), applyChange(id), applyChange(id)]);
    expect(await applyChange(id)).toMatchObject({ ok: true, change: { state: "applied" } });
    expect(db.all("sport_sessions")).toHaveLength(3);
    await Promise.all([undoChange(id), undoChange(id)]);
    expect((await row(id)).state).toBe("undone");
    await Promise.all([redoChange(id), redoChange(id)]);
    expect(db.all("sport_sessions")).toHaveLength(3);
    expect((await row(id)).state).toBe("applied");
  });

  it("can be declined and then applied after all", async () => {
    const id = await store([OPS.add]);
    expect(await declineChange(id)).toMatchObject({ ok: true, change: { state: "declined", canUndo: false } });
    expect(await undoChange(id)).toMatchObject({ ok: false });
    expect(await applyChange(id)).toMatchObject({ ok: true });
    expect(await declineChange(id)).toMatchObject({ ok: false, change: { state: "applied" } });
  });

  it("the permission counts at the click; undoing needs none", async () => {
    const id = await apply([OPS.add]);
    const waiting = await store([OPS.moveOneOff]);
    Object.assign(db.all("assistant_settings")[0], { consented_at: null, read_modules: [], change_modules: [] });
    const start = db.plan();
    expect(await applyChange(waiting)).toMatchObject({ ok: false, message: expect.stringContaining("wyłączone"), change: { state: "open" } });
    expect(db.plan()).toEqual(start);
    expect(await undoChange(id)).toMatchObject({ ok: true });
    expect(await redoChange(id)).toMatchObject({ ok: false, message: expect.stringContaining("wyłączone") });
    Object.assign(db.all("profiles")[0], { assistant_enabled: false });
    expect(await redoChange(id)).toMatchObject({ ok: false, change: null });
  });

  it("a change of another account, a bad id and an old card give nothing", async () => {
    const id = await store([OPS.add]);
    db.all("assistant_changes")[0].user_id = "other";
    for (const action of [applyChange, undoChange, redoChange, declineChange, refreshChange]) expect(await action(id)).toEqual({ ok: false, message: "Nie znaleziono tej zmiany.", change: null });
    expect(await applyChange("x'")).toMatchObject({ ok: false, change: null });
    const old = await store([], { card: cardOf([OPS.add]) });
    expect(await applyChange(old)).toMatchObject({ ok: false, message: expect.stringContaining("30 dni") });
  });

  it("at most 100 changes a day", async () => {
    const id = await store([OPS.add]);
    for (let i = 0; i < 100; i++) db.all("assistant_changes").push({ id: `x${i}`, user_id: USER, applied_at: new Date(NOW.getTime() - 1000).toISOString(), kind: "request", card: cardOf([]), ops: [] });
    expect(await applyChange(id)).toMatchObject({ ok: false, message: expect.stringContaining("100") });
    vi.setSystemTime(NOW.getTime() + 86_400_000);
    expect(await applyChange(id)).toMatchObject({ ok: true });
  });

  it("gives the browser no operations and no ids of things", async () => {
    const id = await apply([OPS.moveRun]);
    const listed = await listChanges();
    expect(listed).toMatchObject({ ok: true, changes: [{ id, text: "Zdanie.", messageId: "m1" }] });
    expect(JSON.stringify(listed)).not.toContain(uid("Bieg"));
  });
});

describe("a choice", () => {
  const option = (op: ResolvedOp, label: string) => ({ label, note: null, text: `${label}.`, card: cardOf([op]) });
  const later = { ...OPS.moveOneOff, after: slot(SAT, 14, 45) };
  // As it was stored for answers before the simple agent
  const ask = async () =>
    (
      await insertRow(supabase(), USER, {
        kind: "choice",
        card: { type: "choice", modules: ["calendar"], title: "Kiedy „Fryzjer”?", text: "Kiedy?", options: [option(OPS.moveOneOff, "12:00"), option(later, "14:00"), { label: "Zostaw", note: null, text: "Zostaje.", card: null }] },
        ops: [[OPS.moveOneOff], [later], []],
        conversation_id: "c1",
        message_id: "m1",
      })
    ).id;

  it("a button makes a change of its own, linked to the same message, once", async () => {
    const start = db.plan();
    const id = await ask();
    const results = await Promise.all([chooseChange(id, 1), chooseChange(id, 0)]);
    expect(results.filter((r) => r.ok)).toMatchObject([{ change: { id, state: "applied", chosen: 1, canUndo: false }, made: { state: "applied", messageId: "m1", text: "14:00.", canUndo: true } }]);
    expect(db.occurrences(SAT)).toContain(`Fryzjer ${SAT} 14:00 45`);
    expect(await loadConversationChanges(supabase(), USER, "c1")).toHaveLength(2);
    const { made } = results.find((r) => r.ok) as { made: { id: string } };
    expect(await undoChange(id)).toMatchObject({ ok: false });
    expect(await undoChange(made.id)).toMatchObject({ ok: true });
    expect(db.plan()).toEqual(start);
  });

  it("leaving changes nothing, and another answer is still possible", async () => {
    const id = await ask();
    const start = db.plan();
    expect(await chooseChange(id, 2)).toMatchObject({ ok: true, change: { state: "declined", chosen: 2 } });
    expect(db.plan()).toEqual(start);
    expect(await chooseChange(id, 0)).toMatchObject({ ok: true, made: { state: "applied" } });
    expect(await chooseChange(await ask(), 7)).toMatchObject({ ok: false });
    expect(await applyChange(await ask())).toMatchObject({ ok: false });
  });

  it("an option whose time was taken meanwhile leaves the choice open with the reason", async () => {
    const id = await ask();
    db.all("blocks").push({ ...db.all("blocks")[0], id: uid("Nowy"), title: "Nowy", start_local: `${SAT}T12:00:00` });
    expect(await chooseChange(id, 0)).toMatchObject({ ok: false, message: expect.stringContaining("„Nowy”"), change: { id, state: "open", chosen: null, note: expect.stringContaining("„Nowy”") } });
    expect(await loadConversationChanges(supabase(), USER, "c1")).toHaveLength(1);
    expect(await chooseChange(id, 1)).toMatchObject({ ok: true });
  });

  it("one left behind by a killed function follows its change", async () => {
    const id = await ask();
    await chooseChange(id, 0);
    const [chosen, made] = db.all("assistant_changes");
    Object.assign(chosen, { state: "applying" });
    vi.setSystemTime(NOW.getTime() + 370_000);
    expect(await refreshChange(id)).toMatchObject({ change: { state: "applied", chosen: 0 } });
    Object.assign(chosen, { state: "applying", state_at: new Date(NOW).toISOString() });
    db.tables.assistant_changes = db.all("assistant_changes").filter((c) => c !== made);
    expect(await refreshChange(id)).toMatchObject({ change: { state: "open", chosen: null } });
  });

  it("the permission withdrawn between the question and the click", async () => {
    const id = await ask();
    Object.assign(db.all("assistant_settings")[0], { change_modules: ["sport"] });
    expect(await chooseChange(id, 0)).toMatchObject({ ok: false, message: expect.stringContaining("wyłączone") });
    expect(await chooseChange(id, 2)).toMatchObject({ ok: true });
  });
});

describe("a decision", () => {
  const o = { conversationId: "c1", messageId: "m1", busy: [], sources: ["calendar"] as const };

  it("done is carried out, with one card", async () => {
    const done: Decision = { outcome: "done", text: "Dodaję.", card: cardOf([OPS.add]), ops: [OPS.add] };
    expect(await runDecision(supabase(), USER, done, o)).toMatchObject({ ok: true, row: { state: "applied", kind: "request" } });
    expect(db.all("assistant_changes")).toHaveLength(1);
  });

  it("done without the permission or over the limit only waits for a click", async () => {
    const done: Decision = { outcome: "done", text: "Dodaję.", card: cardOf([OPS.add]), ops: [OPS.add] };
    const start = db.plan();
    const settings = db.all("assistant_settings")[0];
    Object.assign(settings, { change_modules: ["sport"] });
    expect(await runDecision(supabase(), USER, done, o)).toMatchObject({ ok: false, message: expect.stringContaining("wyłączone"), row: { state: "open" } });
    Object.assign(settings, { change_modules: ["calendar"] });
    for (let i = 0; i < 100; i++) db.all("assistant_changes").push({ id: `x${i}`, user_id: USER, applied_at: NOW.toISOString() });
    expect(await runDecision(supabase(), USER, done, o)).toMatchObject({ ok: false, message: expect.stringContaining("100"), row: { state: "open" } });
    expect(db.plan()).toEqual(start);
  });

  it("done on a plan that changed meanwhile waits for a click with the reason", async () => {
    db.trashBlock(uid("Fryzjer"));
    const done: Decision = { outcome: "done", text: "Przesuwam.", card: cardOf([OPS.moveOneOff]), ops: [OPS.moveOneOff] };
    expect(await runDecision(supabase(), USER, done, o)).toMatchObject({ ok: false, message: expect.stringContaining("Nic się nie zmieniło"), row: { state: "open" } });
  });
});

describe("from what the agent asks for to the plan and back", () => {
  const ALL = ["calendar", "sport", "habits", "projects"] as const;
  const CASES: [string, Omit<Change, "id">, string | null, string | null][] = [
    ["a block to another day", { kind: "move_block", date: SAT, start: "12:00" }, "Fryzjer", null],
    ["a longer block", { kind: "resize_block", minutes: 60 }, "Fryzjer", null],
    ["one day of a series", { kind: "move_block", start: "21:45" }, "Nauka", THU],
    ["one day of a series over another thing", { kind: "move_block", start: "20:00", evenIfBusy: true }, "Nauka", THU],
    ["a whole series", { kind: "move_block", start: "13:00", wholeSeries: true, evenIfBusy: true }, "Nauka", WED],
    ["one day of a series deleted", { kind: "delete_block" }, "Nauka", TODAY],
    ["a whole series deleted", { kind: "delete_block", wholeSeries: true }, "Nauka", TODAY],
    ["a block deleted", { kind: "delete_block" }, "Fryzjer", null],
    ["a new block", { kind: "add_block", title: "Zakupy", date: SAT, start: "12:00" }, null, null],
    ["a run", { kind: "move_workout", date: FRI, start: "07:30" }, "Bieg · Spokojny", THU],
    ["a workout from a template", { kind: "move_workout", date: SAT, start: "17:00" }, "Klatka", FRI],
    ["a planned run", { kind: "plan_run", date: SAT, start: "12:00", km: 8 }, null, null],
    ["the distance", { kind: "change_distance", km: 9 }, "Bieg · Spokojny", THU],
    ["a habit ticked", { kind: "check_habit" }, "Medytacja", null],
    ["a habit unticked yesterday", { kind: "uncheck_habit", date: "2026-11-16" }, "Czytanie", null],
    ["the days of a habit", { kind: "change_habit", timesPerWeek: 3 }, "Medytacja", null],
    ["a paused habit", { kind: "pause_habit" }, "Medytacja", null],
    ["a new task", { kind: "add_task", title: "Faktura" }, "Fanaberia", null],
    ["a finished task", { kind: "complete_task" }, "Umowa", null],
    ["the date of a task", { kind: "change_task_due", date: SAT }, "Makieta", null],
    ["the date of a project", { kind: "change_project_due", date: "2026-11-24" }, "Fanaberia", null],
  ];

  it.each(CASES)("%s", async (_, change, name, date) => {
    const start = db.plan();
    const list = await startTargets(supabase(), USER, { changeModules: [...ALL], now: new Date() })([...ALL]);
    const target = list.targets.find((t) => t.name === name && (date === null || ("slot" in t && t.slot.date === date)));
    const planned = planChanges([{ ...change, id: target?.id }], list, ALL);
    if ("problems" in planned) throw new Error(planned.problems.join(" "));
    const { row: stored } = await runDecision(supabase(), USER, { outcome: planned.needsClick ? "proposal" : "done", text: "", card: planned.card, ops: planned.ops }, { conversationId: "c1", messageId: "m1", busy: list.busy, sources: ALL });
    expect(stored.state).toBe(change.kind === "delete_block" ? "open" : "applied");
    if (stored.state === "open") expect(await applyChange(stored.id)).toMatchObject({ ok: true });
    const applied = db.plan();
    expect(applied).not.toEqual(start);
    expect(await undoChange(stored.id)).toMatchObject({ ok: true });
    expect(db.plan()).toEqual(start);
    expect(await redoChange(stored.id)).toMatchObject({ ok: true });
    expect(await undoChange(stored.id)).toMatchObject({ ok: true });
    expect(db.plan()).toEqual(start);
  });
});

it("a task added by hand to a project does not stop undoing its date", async () => {
  const id = await apply([OPS.projectDue]);
  await addTask(uid("Fanaberia"), { title: "Ręczne", milestoneId: null, status: "todo", priority: "mid", due: null, note: "", block: null });
  expect(await undoChange(id)).toMatchObject({ ok: true });
  expect(db.all("project_tasks").some((t) => t.title === "Ręczne")).toBe(true);
});

describe("found by the review", () => {
  const stored = () => db.all("assistant_changes")[0];
  const later = () => vi.setSystemTime(NOW.getTime() + 370_000);
  // The function dies at the first query that fits, and with it its connection. Afterwards it is there again.
  const dieAt = async (id: string, table: string, op: string, nth = 1) => {
    let isDead = false;
    let seen = 0;
    before = (query) => {
      if (query.table === table && query.op === op && ++seen === nth) isDead = true;
      return isDead ? "dead" : undefined;
    };
    db.failRpc(() => (isDead ? "dead" : undefined));
    await applyChange(id);
    before = undefined;
    db.failRpc(null);
  };
  const project = () => db.all("projects")[0] as Record<string, never>;
  const save = (o: object) => {
    const p = project();
    const values = { title: p.title, areaId: p.area_id, status: p.status, start: p.start_on, due: p.due_on, repo: p.repo, description: p.description, planHours: p.plan_hours, series: { days: [1, 3], startMin: 600 }, milestones: [], ...o };
    return changeProject(p.id, { kind: "edit", values }, p.updated_at);
  };
  const seriesDays = (from: string, to = from) => db.occurrences(from, to).filter((o) => o.startsWith("Praca"));

  it("C1: undoing a project date keeps what was done to its series in the Calendar", async () => {
    const id = await apply([OPS.projectDue]);
    await changeOccurrence({ blockId: uid("Praca"), date: WED, scope: "this", delete: true });
    await changeOccurrence({ blockId: uid("Praca"), date: MON, scope: "this", patch: { startMin: 480 } });
    await changeOccurrence({ blockId: uid("Praca"), date: MON, scope: "all", patch: { note: "Ważne" } });
    expect(await undoChange(id)).toMatchObject({ ok: true });
    expect([seriesDays(WED), seriesDays(MON), seriesDays("2026-11-25")]).toEqual([[], [`Praca ${MON} 8:00 120`], ["Praca 2026-11-25 10:00 120"]]);
    expect(db.all("blocks").find((b) => b.id === uid("Praca"))?.note).toBe("Ważne");
    expect(JSON.stringify(stored().undo)).not.toContain('"blocks_before":[{');
  });

  it("C1: a series the user put in the Trash is not left there when it returns", async () => {
    const id = await apply([OPS.projectDue]);
    db.trashBlock(uid("Praca"));
    expect(await undoChange(id)).toMatchObject({ ok: false, conflict: expect.stringContaining("Koszu") });
    expect(await undoChange(id, { force: true })).toMatchObject({ ok: true });
    expect([db.all("blocks").filter((b) => b.title === "Praca").length, db.all("trash_items").length, project().due_on]).toEqual([1, 0, "2026-11-30"]);
  });

  it("C1: a decided day after the new date survives the change and the undo", async () => {
    db.all("block_statuses").push(decision("Praca", "2026-11-25", "done"));
    const start = db.plan();
    const id = await apply([OPS.projectDue]);
    expect(await undoChange(id)).toMatchObject({ ok: true });
    expect(db.plan()).toEqual(start);
  });

  describe("a project whose series has ended gets a new one with the later date", () => {
    const op: ResolvedOp = { ...OPS.projectDue, before: "2026-11-16", after: "2026-11-30" };
    beforeEach(() => {
      Object.assign(project(), { due_on: "2026-11-16" });
      Object.assign(db.all("blocks").find((b) => b.id === uid("Praca"))!, { recurrence: { freq: "custom", byWeekday: [1, 3], until: "2026-11-16" } });
      db.tables.tasks = db.all("tasks").filter((t) => t.block_id !== uid("Praca"));
    });

    it("which goes with the undo, also from the Trash, after a question when it was edited", async () => {
      const start = db.plan();
      const id = await apply([op]);
      const made = db.all("blocks").at(-1)!;
      expect(made).toMatchObject({ title: "Fanaberia" });
      expect(await undoChange(id)).toMatchObject({ ok: true });
      expect(db.plan()).toEqual(start);
      await redoChange(id);
      const again = db.all("blocks").at(-1)!.id as string;
      await changeOccurrence({ blockId: again, date: MON, scope: "this", patch: { startMin: 480 } });
      expect(await undoChange(id)).toMatchObject({ ok: false, conflict: expect.stringContaining("nowe stałe bloki") });
      db.trashBlock(again);
      expect(await undoChange(id, { force: true })).toMatchObject({ ok: true });
      expect(db.plan()).toEqual(start);
    });

    it("I1: a date in the past cannot return once the project was saved again, and nothing else is undone either", async () => {
      const id = await apply([op, OPS.moveRun]);
      await save({ due: "2026-11-30", description: "Nowy" });
      const edited = db.plan();
      expect(await undoChange(id, { force: true })).toMatchObject({ ok: false, message: expect.stringContaining("Nie da się cofnąć"), change: { state: "applied" } });
      expect(db.plan()).toEqual(edited);
    });
  });

  it("M4: a new series switched on after the old one was deleted blocks the undo", async () => {
    const id = await apply([OPS.projectDue]);
    db.trashBlock(uid("Praca"));
    db.all("blocks").push({ ...db.all("blocks")[0], id: uid("Nowa"), title: "Fanaberia", start_local: `${WED}T12:00:00`, recurrence: { freq: "custom", byWeekday: [3], until: "2026-11-24" } });
    db.all("project_blocks").push({ block_id: uid("Nowa"), user_id: USER, project_id: uid("Fanaberia"), origin: "series" });
    const edited = db.plan();
    expect(await undoChange(id, { force: true })).toMatchObject({ ok: false, message: expect.stringContaining("nowe stałe bloki") });
    expect(db.plan()).toEqual(edited);
  });

  it("C2: an interrupted card does not take back what the user edited since", async () => {
    const id = await store([OPS.moveOneOff, OPS.moveRun, OPS.check]);
    await dieAt(id, "habit_checks", "insert");
    await changeOccurrence({ blockId: uid("Fryzjer"), date: SAT, scope: "this", patch: { startMin: 800 } });
    later();
    const result = await refreshChange(id);
    expect(result).toMatchObject({ change: { state: "failed", canUndo: true, note: expect.stringContaining("„Fryzjer”") } });
    expect((result.change as { note: string }).note).not.toContain("tak, jak było");
    expect(db.occurrences(SAT)).toContain(`Fryzjer ${SAT} 13:20 45`);
    expect(db.all("sport_sessions")[0].start_local).toBe(`${THU}T07:00:00`);
    // What is left can still be undone, after a question
    expect(await undoChange(id)).toMatchObject({ ok: false, conflict: expect.any(String) });
    expect(await undoChange(id, { force: true })).toMatchObject({ ok: true, change: { state: "undone" } });
    expect(db.occurrences(FRI)).toContain(`Fryzjer ${FRI} 15:30 45`);
  });

  it("C2: what nobody touched is taken back as before", async () => {
    const start = db.plan();
    const id = await store([OPS.add, OPS.moveRun, OPS.check]);
    await dieAt(id, "habit_checks", "insert");
    later();
    expect(await refreshChange(id)).toMatchObject({ change: { state: "failed", canUndo: false, note: expect.stringContaining("tak, jak było") } });
    expect(db.plan()).toEqual(start);
  });

  it("I1: a workout with results blocks the undo before anything is written", async () => {
    const id = await apply([OPS.gym, OPS.moveRun]);
    Object.assign(db.all("gym_sets").at(-1)!, { reps: 8 });
    const edited = db.plan();
    expect(await undoChange(id, { force: true })).toMatchObject({ ok: false, message: expect.stringContaining("wpisane serie"), change: { state: "applied" } });
    expect(db.plan()).toEqual(edited);
  });

  it("I1: what an action would refuse is known before anything is written", async () => {
    const unchecked = await apply([OPS.moveOneOff, OPS.uncheckWithMinutes]);
    Object.assign(db.all("habit_schedules").find((v) => v.habit_id === uid("Czytanie"))!, { valid_from: TODAY });
    const due = await apply([OPS.check, OPS.taskDue]);
    Object.assign(project(), { start_on: SAT });
    const edited = db.plan();
    for (const id of [unchecked, due]) expect(await undoChange(id, { force: true })).toMatchObject({ ok: false, message: expect.stringContaining("Nie da się cofnąć") });
    expect(db.plan()).toEqual(edited);
  });

  it("I1: an undo that still fails halfway says what is left and can be repeated", async () => {
    const start = db.plan();
    const id = await apply([OPS.moveOneOff, OPS.moveRun]);
    db.failRpc((name) => (name === "undo_block_changes" ? "XX000" : undefined));
    const result = await undoChange(id);
    expect(result).toMatchObject({ ok: false, change: { state: "failed", canUndo: true, note: expect.stringContaining("W planie zostało: „Fryzjer”") } });
    db.failRpc(null);
    expect(await undoChange(id)).toMatchObject({ ok: true, change: { state: "undone" } });
    expect(db.plan()).toEqual(start);
  });

  it("I2: an operation cut between its own writes can be undone", async () => {
    const start = db.plan();
    const id = await store([OPS.moveOneOff]);
    // The block has moved, its task has not
    await dieAt(id, "tasks", "update");
    later();
    expect(await refreshChange(id)).toMatchObject({ change: { state: "failed", canUndo: true } });
    expect(await undoChange(id)).toMatchObject({ ok: false, conflict: expect.any(String), change: { state: "failed" } });
    expect(await undoChange(id, { force: true })).toMatchObject({ ok: true, change: { state: "undone" } });
    expect(db.plan()).toEqual(start);
  });

  it("I2: the choice of such a change stays answered and the change stays visible", async () => {
    const ops = [OPS.moveOneOff];
    const choice = await store([], { kind: "choice", card: { type: "choice", modules: ["calendar"], title: "?", text: "?", options: [{ label: "a", note: null, text: "a", card: cardOf(ops) }] }, ops: [ops] });
    let isDead = false;
    before = ({ table, op }) => ((isDead ||= table === "tasks" && op === "update") ? "dead" : undefined);
    db.failRpc(() => (isDead ? "dead" : undefined));
    await chooseChange(choice, 0);
    before = undefined;
    db.failRpc(null);
    later();
    expect(await refreshChange(choice)).toMatchObject({ change: { state: "applied", chosen: 0 } });
    expect(await loadConversationChanges(supabase(), USER, "c1")).toMatchObject([{ id: choice }, { state: "failed", canUndo: true }]);
  });

  it("I3: a moved block that the user made a series is not moved back", async () => {
    const id = await apply([OPS.moveOneOff]);
    await changeOccurrence({ blockId: uid("Fryzjer"), date: SAT, scope: "all", patch: { recurrence: { freq: "weekly" } } });
    const edited = db.plan();
    expect(await undoChange(id, { force: true })).toMatchObject({ ok: false, message: expect.stringContaining("ma już inne powtarzanie") });
    expect(db.plan()).toEqual(edited);
  });

  it.each([
    ["a run without its distance", "run", "runs", "insert"],
    ["a workout without its sets", "gym", "gym_sets", "insert"],
  ] as const)("I4: %s is not done and is removed", async (_name, kind, table, op) => {
    const start = db.plan();
    const id = await store([OPS[kind]]);
    await dieAt(id, table, op);
    expect(db.plan()).not.toEqual(start);
    later();
    expect(await refreshChange(id)).toMatchObject({ change: { state: "failed", canUndo: false } });
    expect(db.plan()).toEqual(start);
  });

  it("I4: a new distance with the old length is not done", async () => {
    const id = await store([OPS.distance]);
    await dieAt(id, "sport_sessions", "update");
    later();
    expect(await refreshChange(id)).toMatchObject({ change: { state: "failed", canUndo: true } });
    expect(await undoChange(id, { force: true })).toMatchObject({ ok: true });
    expect(db.all("runs")[0].distance_km).toBe(6);
  });

  const DELETE_MON = { ...OPS.deleteDay, date: MON, before: slot(MON, 19, 60) };
  const isStudyOn = (date: string) => db.occurrences(date).some((o) => o.startsWith("Nauka"));

  it("N1: two days of one series, cut after the second is gone from the plan: nothing is called back that is not", async () => {
    const start = db.plan();
    const id = await store([OPS.moveDay, DELETE_MON, OPS.check]);
    await dieAt(id, "tasks", "delete");
    expect(isStudyOn(MON)).toBe(false);
    later();
    const { change } = await refreshChange(id);
    if (change?.note?.includes("tak, jak było")) expect(db.plan()).toEqual(start);
    else expect(change).toMatchObject({ state: "failed", canUndo: true, note: expect.stringContaining("„Nauka”") });
    expect(await undoChange(id)).toMatchObject({ ok: false, conflict: expect.any(String) });
    expect(await undoChange(id, { force: true })).toMatchObject({ ok: true });
    expect(db.plan()).toEqual(start);
  });

  it("N1: two days of one series, both done before the function died", async () => {
    const start = db.plan();
    const id = await apply([OPS.moveDay, DELETE_MON]);
    const { blocks } = stored().after as { blocks: Record<string, { exceptions: { occurrence_date: string }[] }> };
    const [look] = Object.values(blocks);
    // The saved look is the one after the first operation
    look.exceptions = look.exceptions.filter((e) => e.occurrence_date !== MON);
    Object.assign(stored(), { state: "applying", applied_at: null, after: { blocks, items: [null] } });
    later();
    expect(await refreshChange(id)).toMatchObject({ change: { state: "applied" } });
    expect(await undoChange(id, { force: true })).toMatchObject({ ok: true });
    expect(db.plan()).toEqual(start);
  });

  it("N1: cut before the second wrote anything, the first is taken back alone", async () => {
    const start = db.plan();
    const id = await store([OPS.moveDay, DELETE_MON]);
    await dieAt(id, "block_exceptions", "insert", 2);
    later();
    expect(await refreshChange(id)).toMatchObject({ change: { state: "failed", canUndo: false } });
    expect(db.plan()).toEqual(start);
  });

  it("N2: undoing a cut card leaves alone what it never reached", async () => {
    const id = await store([OPS.moveOneOff, OPS.moveRun]);
    await dieAt(id, "tasks", "update");
    await moveSession({ sessionId: uid("Bieg") }, SAT, "10:00");
    later();
    const { change } = await refreshChange(id);
    expect(change).toMatchObject({ state: "failed", canUndo: true });
    expect(change?.note).not.toContain("Bieg");
    expect(await undoChange(id, { force: true })).toMatchObject({ ok: true });
    expect(db.occurrences(FRI)).toContain(`Fryzjer ${FRI} 15:30 45`);
    expect(db.all("sport_sessions")[0].start_local).toBe(`${SAT}T10:00:00`);
  });

  it("N2: the same when the look was too large to keep", async () => {
    const id = await store([OPS.moveDay, OPS.moveOneOff, OPS.moveRun]);
    let isDead = false;
    before = ({ table, op, values }) => {
      if (table === "assistant_changes" && Object.keys((values as { after?: { blocks: object } })?.after?.blocks ?? {}).length > 0) return "23514";
      return (isDead ||= table === "tasks" && op === "update" && db.all("blocks")[0].start_local === `${SAT}T12:00:00`) ? "dead" : undefined;
    };
    db.failRpc(() => (isDead ? "dead" : undefined));
    await applyChange(id);
    before = undefined;
    db.failRpc(null);
    await moveSession({ sessionId: uid("Bieg") }, SAT, "10:00");
    later();
    expect((await refreshChange(id)).change).toMatchObject({ state: "failed", note: expect.stringContaining("„Nauka”, „Fryzjer”.") });
    expect(await undoChange(id, { force: true })).toMatchObject({ ok: true });
    expect([db.occurrences(THU).includes(`Nauka ${THU} 19:00 60`), db.occurrences(FRI).includes(`Fryzjer ${FRI} 15:30 45`)]).toEqual([true, true]);
    expect(db.all("sport_sessions")[0].start_local).toBe(`${SAT}T10:00:00`);
  });

  it.each([["plan_run", "run", { date: SAT, start: "12:00", km: 21.0975 }], ["change_distance", "distance", { km: 21.0975 }]] as const)("N3: %s with a half marathon is applied", async (kind, _name, operation) => {
    const ALL = ["calendar", "sport", "habits", "projects"] as const;
    const list = await startTargets(supabase(), USER, { changeModules: [...ALL], now: new Date() })([...ALL]);
    const target = kind === "change_distance" ? list.targets.find((t) => "slot" in t && t.type === "workout" && t.slot.date === THU) : undefined;
    const planned = planChanges([{ kind, ...operation, id: target?.id, evenIfBusy: true }], list, ALL);
    if ("problems" in planned) throw new Error(planned.problems.join(" "));
    expect(await runDecision(supabase(), USER, { outcome: "done", text: "", card: planned.card, ops: planned.ops }, { conversationId: "c1", messageId: "m1", busy: list.busy, sources: ALL })).toMatchObject({ ok: true });
    expect(db.all("runs").some((r) => r.distance_km === 21.1)).toBe(true);
  });

  it("N4: an undo that worked and lost its answer is undone", async () => {
    const start = db.plan();
    const id = await apply([OPS.moveOneOff]);
    const { rpc } = db.client;
    db.client.rpc = async (name, args) => {
      const result = await rpc(name, args);
      return name === "undo_block_changes" ? { data: null, error: { code: "timeout", message: "" } } : result;
    };
    expect(await undoChange(id)).toMatchObject({ ok: true, change: { state: "undone", note: null } });
    expect(db.plan()).toEqual(start);
  });

  it("M2: the permission comes from the operations, not from the card", async () => {
    Object.assign(db.all("assistant_settings")[0], { change_modules: ["sport"] });
    const id = await store([OPS.add], { card: { ...cardOf([OPS.add]), modules: ["sport"] } });
    expect(await applyChange(id)).toMatchObject({ ok: false, message: expect.stringContaining("wyłączone") });
  });

  it("M3: a change is left alone as long as its function can still run", async () => {
    const id = await apply([OPS.add]);
    Object.assign(stored(), { state: "applying" });
    vi.setSystemTime(NOW.getTime() + 300_000);
    expect(await refreshChange(id)).toMatchObject({ change: { state: "applying" } });
  });

  it("a habit changed today, paused and undone has no history it did not have", async () => {
    await updateHabit(uid("Medytacja"), { name: "Medytacja", schedule: { type: "times_per_week", weekdays: [], timesPerWeek: 2 }, remindAt: null, showOnToday: true });
    const start = db.plan();
    const id = await apply([{ ...OPS.pause, before: { type: "times_per_week", weekdays: [], timesPerWeek: 2 } }]);
    await undoChange(id);
    expect(db.plan()).toEqual(start);
  });
});
