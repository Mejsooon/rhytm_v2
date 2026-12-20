import { TODAY, uid, USER } from "../changes/test-plan";
import type { Account } from "./test-actions";

type Row = Record<string, unknown>;
type Change = { project?: Row; milestones?: Row[]; tasks?: Row[]; delete_tasks?: string[]; close_open?: boolean; blocks?: Row[]; log?: string[] };
type Undo = { tasks_created: string[]; log_ids: string[]; blocks_created: string[] };

// "tasks": the save of tasks fails
export const faults = { save: "" };

// The database functions: what planDb() does not know of save_project, the rest goes to its own port
export function withProjects(account: Account) {
  const known = account.client.rpc;
  const drop = (table: string, test: (row: Row) => boolean) => void (account.tables[table] = account.all(table).filter((x) => !test(x)));
  const dropBlock = (id: unknown) => {
    for (const table of ["tasks", "block_exceptions", "block_statuses", "habit_blocks", "learn_course_blocks", "project_blocks"]) drop(table, (x) => x.block_id === id);
    drop("blocks", (x) => x.id === id);
  };
  async function save({ p_id, p_expected, p_change: c }: { p_id: string | null; p_expected: string | null; p_change: Change }) {
    if (faults.save === "tasks" && c.tasks) return { data: null, error: { code: "XX000", message: "broken" } };
    const id = p_id ?? crypto.randomUUID();
    const blocksOf = (origins: unknown) => account.all("project_blocks").filter((x) => x.project_id === id && (origins as string[]).includes(x.origin as string)).map((x) => account.all("blocks").find((b) => b.id === x.block_id)!);
    if (!p_id) account.all("projects").push({ start_on: null, due_on: null, finished_on: null, resumed_on: null, repo: "", block_plan: null, created_at: "2026-11-17", updated_at: "2026-11-17T15:00:00Z", deleted_at: null, ...c.project, id, user_id: USER });
    const old = account.all("projects").find((x) => x.id === id)!.title;
    if (c.milestones) {
      drop("project_milestones", (m) => m.project_id === id && !c.milestones!.some((x) => x.id === m.id));
      for (const t of account.all("project_tasks")) if (t.project_id === id && t.milestone_id && !c.milestones.some((m) => m.id === t.milestone_id)) t.milestone_id = null;
      for (const m of c.milestones) {
        const present = account.all("project_milestones").find((x) => x.id === m.id);
        if (present) Object.assign(present, m);
        else account.all("project_milestones").push({ ...m, id: crypto.randomUUID(), user_id: USER, project_id: id });
      }
    }
    const closed = c.close_open ? account.all("project_tasks").filter((t) => t.project_id === id && t.status !== "done" && !t.deleted_at).map((t) => ({ id: t.id, status: "done" })) : [];
    for (const o of c.blocks ?? []) {
      if (o.op !== "end") continue;
      for (const b of blocksOf(o.origins)) {
        const isForeign = account.all("tasks").some((t) => t.block_id === b.id && !t.project_task_id);
        if (b.recurrence === null && String(b.start_local) > String(o.now) && !(o.keep_foreign && isForeign)) dropBlock(b.id);
      }
    }
    const from = (c.blocks ?? []).find((o) => o.op === "series" && o.from)?.from;
    const [carried, links] = ["tasks", "habit_blocks"].map((table) => account.all(table).filter((x) => from && x.block_id === from).map((x) => ({ ...x })));
    const own = (c.blocks ?? []).filter((o) => ["end", "series", "until"].includes(o.op as string));
    const reply = await known("save_project", { p_id: id, p_expected, p_change: { ...(p_id && c.project && { project: c.project }), tasks: [...(c.tasks ?? []), ...closed], delete_tasks: c.delete_tasks, blocks: own } });
    if (reply.error) return reply;
    const undo = reply.data as Undo;
    // New fixed blocks take over the tasks of the days that they share with the old ones, and the habits
    const series = (c.blocks ?? []).find((o) => o.op === "series");
    if (from && series) {
      const block_id = undo.blocks_created[0];
      const days = (series.days as number[]).map((d) => d % 7);
      for (const t of carried) if (days.includes(new Date(`${t.occurrence_date}`).getUTCDay()) && !account.all("tasks").some((x) => x.id === t.id)) account.all("tasks").push({ ...t, block_id });
      drop("habit_blocks", (x) => x.block_id === from);
      account.all("habit_blocks").push(...links.map((x) => ({ ...x, block_id })));
    }
    if (p_id && c.project?.title && c.project.title !== old) for (const b of blocksOf(["series", "project", "calendar"])) if (b.title === old) b.title = c.project.title;
    for (const o of c.blocks ?? []) {
      const day = String(o.start_local).slice(0, 10);
      if (o.op === "add") {
        const block = crypto.randomUUID();
        const task = account.all("project_tasks").find((t) => t.id === o.task_id)!;
        account.all("blocks").push({ id: block, user_id: USER, title: "Fanaberia", category_id: null, note: null, start_local: `${o.start_local}:00`, duration_min: o.duration_min, timezone: o.timezone, recurrence: null, remind: true, created_at: "2026-11-17" });
        account.all("project_blocks").push({ block_id: block, user_id: USER, project_id: id, origin: "project" });
        account.all("tasks").push({ id: crypto.randomUUID(), user_id: USER, title: task.title, block_id: block, occurrence_date: day, due_date: day, done: task.status === "done", done_at: null, position: 0, project_task_id: task.id, created_at: null });
        undo.blocks_created.push(block);
      } else if (o.op === "move") {
        Object.assign(account.all("blocks").find((b) => b.id === o.block)!, { start_local: `${o.start_local}:00`, duration_min: o.duration_min });
        for (const t of account.all("tasks")) if (t.block_id === o.block) Object.assign(t, { occurrence_date: day, due_date: day });
      } else if (o.op === "delete") dropBlock(o.block);
      else if (o.op === "detach") drop("tasks", (t) => t.id === o.task_row);
    }
    for (const text of c.log ?? []) {
      const entry = crypto.randomUUID();
      account.all("project_log").push({ id: entry, user_id: USER, project_id: id, day: TODAY, text, created_at: "2026-11-17T15:00:00Z" });
      undo.log_ids.push(entry);
    }
    return { data: undo, error: null };
  }
  account.client.rpc = (async (name: string, args: never) => {
    if (name === "save_project") return save(args);
    if (name === "undo_project") {
      const { id } = (args as { p_undo: { id: string } }).p_undo;
      for (const table of ["project_milestones", "project_tasks", "project_log"]) drop(table, (x) => x.project_id === id);
      drop("projects", (x) => x.id === id);
      return { data: null, error: null };
    }
    if (name === "delete_project_area") {
      const { p_id, p_to } = args as { p_id: string; p_to: string };
      for (const p of account.all("projects")) if (p.area_id === p_id) Object.assign(p, { area_id: p_to, updated_at: "2026-11-17T15:30:00Z" });
      drop("project_areas", (a) => a.id === p_id);
      return { data: {}, error: null };
    }
    return known(name, args);
  }) as typeof known;
  return account;
}
