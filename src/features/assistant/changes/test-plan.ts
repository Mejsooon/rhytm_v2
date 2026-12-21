// A whole account in memory for the tests of execution: the real actions of the app run on it. The database functions
// are short ports of the SQL (the numbers of the steps follow undo_block_changes); pgTAP tests the originals.
import { addDays } from "@/features/calendar/view-range";
import { memorySupabase, type Hook } from "@/test-utils/memory-supabase";
import { expandOccurrences, type BlockRow } from "@/features/calendar/occurrences";
import type { Snapshot } from "./block-undo";

type Row = Record<string, unknown>;
type Tables = Record<string, Row[]>;

export const USER = "a0000000-0000-4000-8000-000000000001";
// A readable name as a valid id
export const uid = (name: string) => `${[...name].map((c) => c.charCodeAt(0).toString(16).padStart(2, "0")).join("").padEnd(32, "0").slice(0, 12)}-4000-8000-`.replace(/^(.{8})(.{4})/, "$1-$2") + [...name].reduce((a, c) => (a * 31 + c.charCodeAt(0)) % 0xffffffffffff, 7).toString(16).padStart(12, "0");
// Tuesday 17.11.2026, 16:00 in Warsaw
export const NOW = new Date("2026-11-17T15:00:00Z");
export const [TODAY, WED, THU, FRI, SAT, MON] = ["2026-11-17", "2026-11-18", "2026-11-19", "2026-11-20", "2026-11-21", "2026-11-23"];

const block = (name: string, start: string, duration_min: number, recurrence: object | null = null): Row => ({
  id: uid(name), user_id: USER, title: name, category_id: null, note: null, start_local: `${start}:00`, duration_min, timezone: "Europe/Warsaw", recurrence, remind: false, created_at: "2026-11-01T10:00:00+00:00", updated_at: "2026-11-01T10:00:00+00:00",
});
// Postgres tells two inserts of one millisecond apart
let inserts = 0;
const nextInsertTime = () => new Date().toISOString().replace("Z", `${String(inserts++).padStart(6, "0")}Z`);

export const task = (id: string, on: string, date: string, o: Row = {}): Row => ({ id: uid(id), user_id: USER, title: id, block_id: uid(on), occurrence_date: date, due_date: date, done: false, done_at: null, position: 0, project_task_id: null, created_at: null, ...o });
export const decision = (on: string, date: string, status: string | null, o: Row = {}): Row => ({ block_id: uid(on), user_id: USER, occurrence_date: date, status, reason: null, moves: 0, moved_at: null, decided_at: status && "2026-11-16T20:00:00+00:00", ...o });
export const exception = (on: string, date: string, start: string | null, o: Row = {}): Row => ({
  block_id: uid(on), user_id: USER, occurrence_date: date, kind: start ? "modified" : "cancelled", new_start_local: start && `${start}:00`, new_duration_min: start && 60, new_title: start && on, trip_id: null, ...o,
});
const habit = (name: string, o: Row = {}): Row => ({ id: uid(name), user_id: USER, name, remind_at: null, show_on_today: true, icon: "book", color: "lupek", goal_qty: null, goal_unit: null, counts_reading: false, pinned: false, created_at: "2026-01-01", ...o });
const version = (name: string, valid_from = "2026-01-01", schedule_type = "daily"): Row => ({ habit_id: uid(name), user_id: USER, valid_from, schedule_type, weekdays: [], times_per_week: null });
const session = (name: string, date: string, start: string, o: Row = {}): Row => ({
  id: uid(name), user_id: USER, type: "run", title: "Spokojny", start_local: `${date}T${start}:00`, end_local: null, show_in_calendar: true, skipped_at: null, skip_reason: null, completed: false, draft: false, note: null, template_id: null, template_date: null, created_at: "2026-11-01", started_at: null, ...o,
});
const projectTask = (id: string, o: Row = {}): Row => ({ id: uid(id), user_id: USER, project_id: uid("Fanaberia"), milestone_id: null, title: id, status: "todo", priority: "mid", due_on: null, done_on: null, note: "", updated_at: "2026-11-01T10:00:00+00:00", deleted_at: null, created_at: "2026-11-01", ...o });

// "Nauka" is a daily series with links, tasks, a moved, a cancelled and a done day; the first days of "Joga" are cancelled
function account(): Tables {
  return {
    profiles: [{ user_id: USER, timezone: "Europe/Warsaw", week_start: "mon", clock: "24", currency: "PLN", plan: "pro", assistant_enabled: true, modules: ["projekty"], block_status_since: "2026-01-01", weight_kg: 80 }],
    assistant_settings: [{ user_id: USER, consented_at: "2026-11-01", consent_version: 99, read_modules: ["calendar", "sport", "habits", "projects"], change_modules: ["calendar", "sport", "habits", "projects"] }],
    assistant_messages: [],
    assistant_changes: [],
    blocks: [
      block("Fryzjer", `${FRI}T15:30`, 45),
      block("Obiad", `${TODAY}T18:00`, 60),
      block("Nauka", "2026-11-02T19:00", 60, { freq: "daily", until: "2026-12-20" }),
      block("Joga", `${TODAY}T20:30`, 60, { freq: "daily" }),
      block("Angielski", `${MON}T12:00`, 60, { freq: "weekly" }),
      block("Praca", "2026-11-02T10:00", 120, { freq: "custom", byWeekday: [1, 3], until: "2026-11-30" }),
    ],
    block_exceptions: [exception("Nauka", "2026-11-25", "2026-11-26T07:00"), exception("Nauka", "2026-11-28", null), exception("Joga", TODAY, null), exception("Joga", WED, null), exception("Nauka", "2026-12-10", null, { trip_id: uid("trip") })],
    tasks: [task("Rozdział 1", "Nauka", THU), task("Rozdział 2", "Nauka", THU), task("Rozdział 3", "Nauka", "2026-11-25", { due_date: "2026-11-26" }), task("Grzebień", "Fryzjer", FRI), task("Słówka", "Angielski", MON), task("Umowa", "Praca", "2026-11-25", { project_task_id: uid("Umowa") })],
    block_statuses: [decision("Nauka", "2026-11-16", "done"), decision("Praca", "2026-11-16", null, { moves: 1, moved_at: "2026-11-15T10:00:00+00:00" }), decision("Nauka", THU, null, { moves: 1, moved_at: "2026-11-15T10:00:00+00:00" }), decision("Fryzjer", FRI, null, { moves: 2, moved_at: "2026-11-15T10:00:00+00:00" })],
    habit_blocks: [{ habit_id: uid("Czytanie"), user_id: USER, block_id: uid("Nauka"), valid_from: "2026-11-02", valid_to: null }, { habit_id: uid("Medytacja"), user_id: USER, block_id: uid("Angielski"), valid_from: TODAY, valid_to: null }],
    learn_course_blocks: [{ block_id: uid("Nauka"), user_id: USER, course_id: uid("course") }],
    project_blocks: [{ block_id: uid("Praca"), user_id: USER, project_id: uid("Fanaberia"), origin: "series" }],
    trash_items: [],
    categories: [],
    trips: [],
    sport_sessions: [session("Bieg", THU, "07:00", { end_local: `${THU}T07:40:00` }), session("Długi", SAT, "09:00")],
    runs: [{ session_id: uid("Bieg"), user_id: USER, kind: "easy", distance_km: 6, duration_s: null }, { session_id: uid("Długi"), user_id: USER, kind: "long", distance_km: null, duration_s: null }],
    activities: [],
    gym_sets: [],
    exercises: [{ id: uid("press"), user_id: USER, name: "Press", rest_s: 90 }],
    workout_templates: [{ id: uid("Klatka"), user_id: USER, name: "Klatka", weekdays: [5], start_time: "17:00:00", plan_since: "2026-11-01", last_used_at: null }],
    workout_template_items: [{ id: uid("item"), template_id: uid("Klatka"), user_id: USER, exercise_id: uid("press"), position: 0, sets_count: 2, rest_s: 90, reps_text: "8" }],
    template_skips: [],
    habits: [habit("Medytacja"), habit("Czytanie", { goal_qty: 30, goal_unit: "min" })],
    habit_schedules: [version("Medytacja"), version("Czytanie")],
    habit_checks: [{ habit_id: uid("Czytanie"), user_id: USER, date: "2026-11-16", minutes: 45 }],
    sleep_logs: [TODAY, "2026-11-14", "2026-11-13", "2026-11-12", "2026-11-11"].map((date) => ({ user_id: USER, date, slept_at: "23:00:00", woke_at: "07:00:00", feeling: null, tags: [], note: null, wakeups: null })),
    habit_progress: [{ habit_id: uid("Czytanie"), user_id: USER, date: TODAY, qty: 10 }],
    project_settings: [{ user_id: USER }],
    project_areas: [{ id: uid("area"), user_id: USER, name: "Klient", position: 0 }],
    projects: [{ id: uid("Fanaberia"), user_id: USER, title: "Fanaberia", area_id: uid("area"), status: "wip", start_on: "2026-11-01", due_on: "2026-11-30", finished_on: null, resumed_on: "2026-11-01", repo: "", description: "Opis", plan_hours: 4, plan_history: [], block_plan: { days: [1, 3], startMin: 600 }, color: 0, created_at: "2026-11-01", updated_at: "2026-11-01T10:00:00+00:00", deleted_at: null }],
    project_milestones: [{ id: uid("stone"), project_id: uid("Fanaberia"), name: "Start", start_on: "2026-11-01", end_on: "2026-11-30", position: 0 }],
    project_tasks: [projectTask("Makieta", { due_on: FRI }), projectTask("Umowa", { status: "doing" })],
    project_log: [],
  };
}

export function planDb({ before }: { before?: Hook } = {}) {
  const t = account();
  let stamp = 0;
  const localNow = () => new Date(Date.now() + 3_600_000).toISOString().slice(0, 19);
  const now = () => new Date(Date.now() + ++stamp).toISOString();
  const all = <T = Row>(table: string) => (t[table] ??= []) as T[];
  const remove = (table: string, test: (row: Row) => boolean) => {
    const gone = all(table).filter(test);
    t[table] = all(table).filter((row) => !gone.includes(row));
    for (const row of gone) cascade(table, row);
  };
  const cascade = (table: string, row: Row) => {
    if (table === "blocks") for (const child of ["tasks", "block_exceptions", "block_statuses", "habit_blocks", "learn_course_blocks", "project_blocks"]) remove(child, (x) => x.block_id === row.id);
    if (table === "sport_sessions") for (const child of ["runs", "gym_sets"]) remove(child, (x) => x.session_id === row.id);
    if (table === "assistant_conversations") for (const child of ["assistant_messages", "assistant_returns"]) remove(child, (x) => x.conversation_id === row.id);
  };
  const day = (local: unknown) => String(local).slice(0, 10);
  const dayIn = (from: string) => (x: Row) => String(x.occurrence_date) >= from;

  const snapshot = (id: unknown): Snapshot | null => {
    const found = all<BlockRow>("blocks").find((b) => b.id === id);
    const of = (table: string) => all(table).filter((x) => x.block_id === id);
    // No fixed order, as in Postgres
    const rows = (table: string) => of(table).reverse() as never[];
    return found ? structuredClone({ block: found, exceptions: rows("block_exceptions"), tasks: rows("tasks"), statuses: rows("block_statuses"), habit_blocks: rows("habit_blocks"), course_link: (of("learn_course_blocks")[0] ?? null) as never, project_link: (of("project_blocks")[0] ?? null) as never }) : null;
  };

  function restoreBlocks(items: Snapshot[]) {
    for (const item of items) {
      const id = item.block.id;
      const current = all("blocks").find((b) => b.id === id);
      const movedTo = current && day(current.start_local);
      if (current) Object.assign(current, item.block);
      else all("blocks").push({ ...item.block });
      const links: [string, object | null][] = [["learn_course_blocks", item.course_link], ["project_blocks", item.project_link]];
      for (const [table, link] of links) if (link && !all(table).some((x) => x.block_id === id)) all(table).push({ ...link });
      remove("block_exceptions", (e) => e.block_id === id);
      all("block_exceptions").push(...item.exceptions.map((e) => ({ ...e })));
      const home = day(item.block.start_local);
      if (item.block.recurrence === null && movedTo && movedTo !== home) {
        for (const x of all("tasks")) if (x.block_id === id && x.occurrence_date === movedTo) Object.assign(x, { occurrence_date: home, due_date: home });
        const s = all("block_statuses").find((x) => x.block_id === id && x.occurrence_date === movedTo);
        if (s && !all("block_statuses").some((x) => x.block_id === id && x.occurrence_date === home) && !item.statuses.some((x) => x.occurrence_date === movedTo)) s.occurrence_date = home;
      }
      for (const x of item.tasks) {
        const known = all("tasks").find((y) => y.id === x.id);
        if (!known) all("tasks").push({ ...x });
        else if (known.block_id === x.block_id) Object.assign(known, { occurrence_date: x.occurrence_date, due_date: x.due_date });
      }
      for (const s of item.statuses) if (!all("block_statuses").some((x) => x.block_id === s.block_id && x.occurrence_date === s.occurrence_date)) all("block_statuses").push({ ...s });
      const overlaps = (a: Row, b: Row) => String(a.valid_from) <= String(b.valid_to ?? "9999") && String(a.valid_to ?? "9999") >= String(b.valid_from);
      const free = item.habit_blocks.filter((h) => !all("habit_blocks").some((x) => x.habit_id === h.habit_id && overlaps(x, h)));
      all("habit_blocks").push(...free.map((h) => ({ ...h })));
    }
  }

  function undoBlockChanges({ p_restore: items, p_remove }: { p_restore: Snapshot[]; p_remove: string[] }) {
    const ids = items.map((i) => i.block.id as unknown);
    const tasks = items.flatMap((i) => i.tasks);
    const statuses = items.flatMap((i) => i.statuses);
    // 1. Habit links
    remove("habit_blocks", (h) => p_remove.includes(h.block_id as string) || (ids.includes(h.block_id) && items.some((i) => i.habit_blocks.some((x) => x.habit_id === h.habit_id && x.valid_from === h.valid_from))));
    restoreBlocks(items);
    // 2. Tasks from other blocks, then the ones added later
    for (const o of tasks) for (const x of all("tasks")) if (x.id === o.id && x.block_id !== o.block_id) Object.assign(x, { block_id: o.block_id, occurrence_date: o.occurrence_date, due_date: o.due_date });
    for (const x of all("tasks")) {
      if (!ids.includes(x.block_id) || tasks.some((o) => o.id === x.id)) continue;
      const moved = all("block_exceptions").find((e) => e.block_id === x.block_id && e.occurrence_date === x.occurrence_date)?.new_start_local;
      x.due_date = moved ? day(moved) : x.occurrence_date;
    }
    // 3. Decisions
    const match = (s: Row) => statuses.find((o) => o.block_id === s.block_id && o.occurrence_date === s.occurrence_date);
    for (const s of all("block_statuses")) {
      const o = match(s);
      if (!o) continue;
      Object.assign(s, { moves: o.moves, moved_at: o.moved_at });
      const known = [o.decided_at, o.moved_at].filter((x) => x !== null).sort().at(-1) ?? "";
      if (!(s.decided_at && String(s.decided_at) > known)) Object.assign(s, { status: o.status, reason: o.reason, decided_at: o.decided_at });
    }
    remove("block_statuses", (s) => ids.includes(s.block_id) && !match(s) && (s.status === null || statuses.some((o) => o.occurrence_date === s.occurrence_date && o.decided_at === s.decided_at)));
    for (const s of all("block_statuses")) if (ids.includes(s.block_id) && !match(s)) Object.assign(s, { moves: 0, moved_at: null });
    // 4. Course and project
    for (const i of items) {
      const links: [string, object | null][] = [["learn_course_blocks", i.course_link], ["project_blocks", i.project_link]];
      for (const [table, link] of links) {
        if (link) Object.assign(all(table).find((x) => x.block_id === i.block.id)!, link);
        else remove(table, (x) => x.block_id === i.block.id);
      }
    }
    remove("blocks", (b) => p_remove.includes(b.id as string));
    remove("trash_items", (x) => [...ids, ...p_remove].includes(x.id));
  }

  function splitSeries({ p_block_id: id, p_from: from, p_patch: patch, p_delete }: { p_block_id: string; p_from: string; p_patch: Row; p_delete: boolean }) {
    const old = all("blocks").find((b) => b.id === id)!;
    if (from <= day(old.start_local)) throw new Error("split from the first day");
    const later = (x: Row) => x.block_id === id && dayIn(from)(x);
    const end = () => Object.assign(old, { recurrence: { ...(old.recurrence as object), until: addDays(from, -1) }, updated_at: now() });
    if (p_delete) {
      for (const table of ["tasks", "block_exceptions"]) remove(table, later);
      end();
      return null;
    }
    const start = patch.start_time ? `${patch.start_time}:00` : String(old.start_local).slice(11);
    const made = crypto.randomUUID();
    all("blocks").push({ ...structuredClone(old), id: made, start_local: `${from}T${start}`, duration_min: patch.duration_min ?? old.duration_min, created_at: now(), updated_at: now() });
    for (const table of ["learn_course_blocks", "project_blocks"]) all(table).push(...all(table).filter((x) => x.block_id === id).map((x) => ({ ...x, block_id: made })));
    for (const h of all("habit_blocks").filter((x) => x.block_id === id)) {
      if (String(h.valid_from) >= from) h.block_id = made;
      else if (!h.valid_to || String(h.valid_to) >= from) {
        all("habit_blocks").push({ ...h, block_id: made, valid_from: from });
        h.valid_to = addDays(from, -1);
      }
    }
    for (const x of all("tasks").filter(later)) Object.assign(x, { block_id: made, due_date: x.occurrence_date });
    remove("block_exceptions", (e) => later(e) && e.kind === "modified");
    for (const e of all("block_exceptions").filter(later)) e.block_id = made;
    end();
    return made;
  }

  function trashBlock(id: string) {
    const payload = snapshot(id);
    if (!payload) return { code: "P0002" };
    all("trash_items").push({ id, user_id: USER, kind: "block", title: payload.block.title, payload });
    remove("blocks", (b) => b.id === id);
    return null;
  }

  // end_future_blocks for one series of a project
  function endSeries(b: Row, until: string | null): Snapshot | null {
    const copy = snapshot(b.id);
    const first = day(b.start_local);
    const { date, minute } = { date: day(localNow()), minute: localNow().slice(11) };
    const cut = [String(b.start_local).slice(11) <= minute ? date : addDays(date, -1), until ?? ""].sort().at(-1)!;
    const held = all("block_statuses").filter((s) => s.block_id === b.id && s.status !== null).map((s) => String(s.occurrence_date));
    const keep = [cut, ...held].sort().at(-1)!;
    if (keep < first) {
      remove("blocks", (x) => x.id === b.id);
      return copy;
    }
    const rec = b.recurrence as { until?: string };
    const end = rec.until && rec.until < keep ? rec.until : keep;
    const cancel = expandOccurrences([b as BlockRow], [], addDays(cut, 1), end).map((o) => o.key.slice(-10)).filter((d) => !held.includes(d) && !all("block_exceptions").some((e) => e.block_id === b.id && e.occurrence_date === d && e.kind === "cancelled" && !e.trip_id));
    if (rec.until && rec.until <= keep && cancel.length === 0) return null;
    remove("tasks", (x) => x.block_id === b.id && (String(x.occurrence_date) > keep || cancel.includes(x.occurrence_date as string)));
    remove("block_exceptions", (x) => x.block_id === b.id && (String(x.occurrence_date) > keep || cancel.includes(x.occurrence_date as string)));
    all("block_exceptions").push(...cancel.map((d) => ({ block_id: b.id, user_id: USER, occurrence_date: d, kind: "cancelled", new_start_local: null, new_duration_min: null, new_title: null, trip_id: null })));
    b.recurrence = { ...rec, until: end };
    return copy;
  }

  // The operations that the assistant can cause: tasks, the project row, the fixed blocks, deleting a task
  function saveProject({ p_id, p_expected, p_change: c }: { p_id: string; p_expected: string | null; p_change: { project?: Row; tasks?: Row[]; delete_tasks?: string[]; blocks?: Row[] } }) {
    const p = all("projects").find((x) => x.id === p_id)!;
    const old = structuredClone(p);
    if (c.project) {
      if (p.updated_at !== p_expected) throw { code: "P0001", message: "project_changed" };
      Object.assign(p, c.project, { updated_at: now() });
    }
    const touched = [...(c.tasks ?? []).map((x) => x.id), ...(c.delete_tasks ?? [])];
    const tasks_before = structuredClone(all("project_tasks").filter((x) => touched.includes(x.id)));
    const tasks_created: unknown[] = [];
    for (const x of c.tasks ?? []) {
      const known = all("project_tasks").find((y) => y.id === x.id);
      const changes: Row = { ...x, ...(x.status !== undefined && { done_on: x.status === "done" ? TODAY : null }), updated_at: now() };
      if (known) Object.assign(known, changes);
      else {
        all("project_tasks").push(projectTask("x", { project_id: p_id, ...changes }));
        tasks_created.push(x.id);
      }
      // tasks_to_project and project_tasks_to_blocks keep both lists the same
      if (known) for (const y of all("tasks").filter((y) => y.project_task_id === known.id)) Object.assign(y, { done: known.status === "done", title: known.title });
    }
    for (const x of all("project_tasks")) if (c.delete_tasks?.includes(x.id as string)) Object.assign(x, { deleted_at: now(), updated_at: now() });
    const blocks_before: (Snapshot | null)[] = [];
    const blocks_created: string[] = [];
    for (const o of c.blocks ?? []) {
      if (o.op === "end") for (const { block_id } of all("project_blocks").filter((x) => x.origin === "series")) blocks_before.push(endSeries(all("blocks").find((x) => x.id === block_id)!, null));
      else if (o.op === "series") {
        const id = crypto.randomUUID();
        all("blocks").push({ ...block("x", "2026-01-01T00:00", o.duration_min as number, { freq: "custom", byWeekday: o.days, ...(o.until ? { until: o.until } : {}) }), id, title: p.title, start_local: `${String(o.start_local).slice(0, 16)}:00` });
        all("project_blocks").push({ block_id: id, user_id: USER, project_id: p_id, origin: "series" });
        blocks_created.push(id);
      } else if (o.op === "until") {
        const b = all("blocks").find((x) => x.id === o.block)!;
        const rest = { ...(b.recurrence as { until?: string }) };
        if (o.until && String(o.until) < (rest.until ?? "9999")) blocks_before.push(endSeries(b, o.until as string));
        else {
          blocks_before.push(snapshot(b.id));
          delete rest.until;
          b.recurrence = o.until ? { ...rest, until: o.until } : rest;
        }
      } else throw new Error(`save_project: ${o.op}`);
    }
    const after = all("project_tasks").filter((x) => touched.includes(x.id));
    return {
      id: p_id, created: false, saved_at: p.updated_at, before: c.project ? old : null, milestones: null, tasks_before, tasks_after: Object.fromEntries(after.map((x) => [x.id, x.updated_at])), tasks_created, log_ids: [], blocks_before: blocks_before.filter((x) => x !== null), blocks_created, habits_before: [], titles_before: {},
    };
  }

  function undoProject(u: ReturnType<typeof saveProject>) {
    const p = all("projects").find((x) => x.id === u.id)!;
    if (p.updated_at !== u.saved_at) throw { code: "P0001", message: "project_changed" };
    if (u.before) Object.assign(p, u.before);
    remove("blocks", (b) => u.blocks_created.includes(b.id as string));
    restoreBlocks(u.blocks_before);
  }

  function saveMealPlan({ p_recipes, p_entries }: { p_recipes: Row[]; p_entries: Row[] }) {
    const live = (table: string) => all(table).filter((x) => !x.deleted_at);
    const known = (id: unknown) => all("food_recipes").find((x) => x.id === id);
    const isTaken = ({ id, name }: Row) => live("food_recipes").some((x) => x.id !== id && String(x.name).toLowerCase() === String(name).toLowerCase());
    if (p_recipes.some(isTaken)) throw { code: "23505", message: "name" };
    if (p_recipes.some((r) => !known(r.id) && (r.items as Row[]).some((i) => !live("food_products").some((p) => p.id === i.product_id)))) throw { code: "P0002", message: "food_product_missing" };
    if (p_entries.some((e) => !p_recipes.some((r) => r.id === e.recipe_id) && !live("food_recipes").some((r) => r.id === e.recipe_id))) throw { code: "P0002", message: "food_recipe_missing" };
    for (const { items, ...r } of p_recipes) {
      const old = known(r.id);
      if (old) old.deleted_at = null;
      else {
        all("food_recipes").push({ ...r, user_id: USER, servings: 1, steps: [], favorite: false, created_at: now(), updated_at: now(), deleted_at: null });
        all("food_recipe_items").push(...(items as Row[]).map((i, position) => ({ ...i, id: crypto.randomUUID(), user_id: USER, recipe_id: r.id, in_measure: false, position })));
      }
    }
    for (const e of p_entries) if (!all("food_entries").some((x) => x.id === e.id)) all("food_entries").push({ ...e, user_id: USER, position: 0, product_id: null, measure_qty: null, status: "plan", eaten_at: null, snap_name: null, snap_kcal: null, snap_protein: null, snap_fat: null, snap_carbs: null, created_at: now() });
  }

  function undoMealPlan({ p_entries, p_recipes }: { p_entries: string[]; p_recipes: string[] }) {
    remove("food_entries", (e) => p_entries.includes(e.id as string) && e.status !== "eaten");
    for (const r of all("food_recipes")) if (p_recipes.includes(r.id as string) && !r.deleted_at && !all("food_entries").some((e) => e.recipe_id === r.id && e.status !== "eaten")) r.deleted_at = now();
  }

  const functions: Record<string, (args: never) => unknown> = {
    block_snapshot: ({ p_block }: { p_block: string }) => snapshot(p_block),
    undo_block_changes: undoBlockChanges,
    set_block_project: ({ p_block, p_project, p_origin }: { p_block: string; p_project: string; p_origin: string }) => {
      remove("project_blocks", (x) => x.block_id === p_block);
      all("project_blocks").push({ block_id: p_block, user_id: USER, project_id: p_project, origin: p_origin });
    },
    split_block_series: splitSeries,
    trash_block: ({ p_id }: { p_id: string }) => {
      const error = trashBlock(p_id);
      if (error) throw error;
      return null;
    },
    save_project: saveProject,
    save_meal_plan: saveMealPlan,
    undo_meal_plan: undoMealPlan,
    undo_project: ({ p_undo }: { p_undo: ReturnType<typeof saveProject> }) => undoProject(p_undo),
  };

  const db = memorySupabase(t, {
    before: (query) => {
      const { table, op, values } = query;
      const result = before?.(query);
      if (result) return result;
      const rows = values ? [values].flat() : [];
      for (const row of rows) {
        // Written rows are copies, and the size of jsonb is checked
        for (const key of Object.keys(row)) row[key] = structuredClone(row[key]);
        // numeric(6,2)
        if (table === "runs" && row.distance_km) row.distance_km = Math.round(Number(row.distance_km) * 100) / 100;
        if (table === "gym_sets" && row.weight_kg) row.weight_kg = Math.round(Number(row.weight_kg) * 100) / 100;
        if (table === "assistant_changes" && ["undo", "after"].some((key) => JSON.stringify(row[key] ?? null).length > 500_000)) return "23514";
        if (table === "sport_sessions" && op === "insert" && row.template_date && all(table).some((x) => x.template_id === row.template_id && x.template_date === row.template_date)) return "23505";
      }
    },
    defaults: (table) => ({
      ...((["blocks", "tasks", "sport_sessions", "project_tasks", "gym_sets", "exercises", "activity_kinds", "habits", "habit_notes", "projects", "project_areas", "project_milestones", "trips", "categories"].includes(table) || /^(?:money_|workout_|trip_|learn_(?!course_blocks|settings))/.test(table)) && { id: crypto.randomUUID() }),
      ...(table === "block_exceptions" && { new_start_local: null, new_duration_min: null, new_title: null, trip_id: null }),
      ...(table === "blocks" && { created_at: now(), updated_at: now() }),
      ...(table === "sport_sessions" && session("x", TODAY, "00:00", { id: crypto.randomUUID() })),
      ...(table === "assistant_changes" && { state: "open", undo: null, after: null, applied_at: null, created_at: nextInsertTime() }),
      ...(table === "assistant_returns" && { id: crypto.randomUUID(), state: "waiting", habit_id: null, created_at: nextInsertTime() }),
      ...(table === "assistant_memories" && { id: crypto.randomUUID(), created_at: nextInsertTime() }),
      ...(table === "habit_checks" && { minutes: null }),
      ...(table.startsWith("food_") && { user_id: USER }),
      ...((table.startsWith("learn_") || table === "money_transactions") && { deleted_at: null, done_at: null }),
      ...(table === "food_products" && { id: crypto.randomUUID(), deleted_at: null, created_at: now() }),
    }),
    embed: (table, columns, row): Row => {
      if (table === "workout_templates" && columns.includes("workout_template_items")) return { workout_template_items: all("workout_template_items").filter((x) => x.template_id === row.id) };
      if (table === "projects" && columns.includes("project_milestones")) return { project_milestones: all("project_milestones").filter((m) => m.project_id === row.id) };
      if (table === "block_statuses" && columns.includes("blocks(title)")) return { blocks: all("blocks").find((b) => b.id === row.block_id) };
      return ["project_blocks", "learn_course_blocks"].includes(table) && columns.includes("blocks(*)") ? { blocks: all("blocks").find((b) => b.id === row.block_id) } : {};
    },
    onDelete: cascade,
  });
  let failRpc: ((name: string) => string | void) | null = null;
  const client = {
    from: db.from,
    auth: { getUser: async () => ({ data: { user: { id: USER } } }) },
    rpc: async (name: string, args: object) => {
      const code = failRpc?.(name);
      if (code) return { data: null, error: { code, message: code } };
      try {
        return { data: structuredClone((functions[name] as ((x: unknown) => unknown) | undefined)?.(structuredClone(args)) ?? null), error: null };
      } catch (error) {
        if (!(error as { code?: string }).code) throw error;
        return { data: null, error };
      }
    },
  };

  const PLAN = ["blocks", "block_exceptions", "tasks", "block_statuses", "habit_blocks", "learn_course_blocks", "project_blocks", "trash_items", "sport_sessions", "runs", "gym_sets", "template_skips", "habits", "habit_schedules", "habit_checks", "habit_progress", "sleep_logs", "projects", "project_tasks"];
  return {
    client,
    tables: t,
    all,
    snapshot,
    trashBlock,
    failRpc: (f: typeof failRpc) => void (failRpc = f),
    // The whole plan in a fixed order, without versions. A task in the Trash counts as gone.
    plan: () =>
      Object.fromEntries(
        PLAN.map((table) => [
          table,
          all(table)
            .filter((row) => !row.deleted_at)
            .map((row) => JSON.stringify(Object.fromEntries(Object.entries(row).filter(([key]) => key !== "updated_at" && key !== "done_on").sort())))
            .sort(),
        ]),
      ),
    occurrences: (from: string, to = from) =>
      expandOccurrences(all<BlockRow>("blocks"), all("block_exceptions") as never, from, to).map((o) => `${o.title} ${o.date} ${Math.floor(o.startMin / 60)}:${String(o.startMin % 60).padStart(2, "0")} ${o.durationMin}`),
  };
}
