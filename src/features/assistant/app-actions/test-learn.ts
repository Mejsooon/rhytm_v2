// The account in memory with some learn, and what the database functions of that module do, for tests and the trial
import { addDays } from "@/features/calendar/view-range";
import { exception, FRI, MON, task, THU, TODAY, uid, USER } from "../changes/test-plan";

import { type Account } from "./test-actions";

// One account at a time
let db: Account;
export type Row = Record<string, unknown>;
export const LEARN = ["learn_courses", "learn_lesson_log", "learn_course_blocks", "learn_terms", "learn_books", "learn_genres", "learn_settings", "blocks", "block_exceptions", "block_statuses", "tasks", "habit_blocks", "project_blocks"];
export const [PYTHON, GIT, EXAM, DUNE, SAPIENS, FANTASY] = ["Python", "Git", "Egzamin", "Diuna", "Sapiens", "Fantastyka"].map(uid);
export const COURSE_BLOCK = uid("Python-blok");
export const byId = (table: string, id: string) => db.all(table).find((x) => x.id === id)!;
export const last = (table: string) => db.all(table).at(-1)!;
export const course = (name: string, o: Row = {}): Row => ({
  id: uid(name), user_id: USER, title: name, platform: "Udemy", lessons: ["Start", "Pętle", "", "Pliki"], done: 0, lesson_min: 30, due: null, status: "plan", finished_on: null, block_plan: null, created_at: "2026-11-01", updated_at: "2026-11-01T10:00:00+00:00", deleted_at: null, ...o,
});
export const book = (name: string, o: Row = {}): Row => ({ id: uid(name), user_id: USER, title: name, author: "Autor", status: "want", pages: 300, page: 0, progress_pct: null, rating: 0, finished_on: null, genre_id: null, note: "", source_row_id: null, created_at: "2026-10-01", deleted_at: null, ...o });
// done_at, deleted_at: the account in memory gives them to every new row of Learning
export const log = (no: number): Row => ({ done_at: null, deleted_at: null, id: uid(`log${no}`), user_id: USER, course_id: PYTHON, lesson_no: no, date: "2026-11-10", minutes: 30 });

// A short port of save_learn_course; a series that has begun ends yesterday, another one is gone
export type Save = { p_id: string | null; p_expected: string; p_course: Row; p_log: { op: string; from: number; to: number; above: number; date: string; minutes: number; map: Record<string, number | null> } | null; p_blocks: Row | null };
let stamp = 0;
export function saveCourse({ p_id, p_expected, p_course, p_log, p_blocks }: Save) {
  const id = p_id ?? crypto.randomUUID();
  if (!p_id) db.all("learn_courses").push({ ...course("x"), id });
  const row = byId("learn_courses", id);
  if (p_id && row.updated_at !== p_expected) throw new Error("course_changed");
  const before = p_id ? structuredClone(row) : null;
  const logs = () => db.all("learn_lesson_log").filter((l) => l.course_id === id);
  const result = { id, created: !p_id, before, log: structuredClone(logs()), log_ids: [] as string[], blocks_before: [], block_created: null as string | null, titles_before: {}, saved_at: "" };
  const links = db.all("learn_course_blocks").filter((x) => x.course_id === id).map((x) => x.block_id);
  if (p_blocks?.op === "end" || p_blocks?.op === "replace") {
    for (const b of db.all("blocks").filter((x) => links.includes(x.id))) {
      if (String(b.start_local) >= TODAY) for (const table of ["tasks", "block_exceptions", "learn_course_blocks", "blocks"]) db.tables[table] = db.all(table).filter((x) => (table === "blocks" ? x.id : x.block_id) !== b.id);
      else {
        b.recurrence = { ...(b.recurrence as object), until: addDays(TODAY, -1) };
        for (const table of ["tasks", "block_exceptions"]) db.tables[table] = db.all(table).filter((x) => x.block_id !== b.id || String(x.occurrence_date) < TODAY);
      }
    }
  }
  for (const b of db.all("blocks")) if (links.includes(b.id) && b.title === row.title && p_course.title) b.title = p_course.title;
  Object.assign(row, Object.fromEntries(Object.entries(p_course).filter(([, x]) => x !== undefined)), { updated_at: `2026-11-17T15:00:00.${String(++stamp).padStart(6, "0")}+00:00` });
  if (p_log?.op === "add") {
    for (let no = p_log.from; no <= p_log.to; no++) {
      if (logs().some((l) => l.lesson_no === no)) continue;
      const added = { ...log(no), id: crypto.randomUUID(), course_id: id, date: p_log.date, minutes: p_log.minutes };
      db.all("learn_lesson_log").push(added);
      result.log_ids.push(added.id);
    }
  } else if (p_log?.op === "cut") db.tables.learn_lesson_log = db.all("learn_lesson_log").filter((l) => l.course_id !== id || Number(l.lesson_no) <= p_log.above);
  else if (p_log?.op === "map") for (const l of logs()) if (String(l.lesson_no) in p_log.map) l.lesson_no = p_log.map[String(l.lesson_no)];
  if (p_blocks?.op === "start" || p_blocks?.op === "replace") {
    result.block_created = crypto.randomUUID();
    const { title, start_local, duration_min, timezone, days } = p_blocks;
    db.all("blocks").push({ ...db.all("blocks")[0], id: result.block_created, title, start_local, duration_min, timezone, recurrence: { freq: "custom", byWeekday: days }, remind: true });
    db.all("learn_course_blocks").push({ block_id: result.block_created, user_id: USER, course_id: id });
  }
  return { ...result, saved_at: row.updated_at };
}

export function seedLearnAccount(target: Account): void {
  db = target;
  const { rpc } = db.client;
  db.client.rpc = async (name, args) => {
    if (name !== "save_learn_course") return rpc(name, args);
    // Undefined fields drop out, as in JSON
    return { data: structuredClone(saveCourse(JSON.parse(JSON.stringify(args)))), error: null };
  };
  Object.assign(db.tables, {
    learn_courses: [
      course("Python", { status: "active", done: 3 }),
      course("Git", { lessons: ["Commit", "Branch"], block_plan: { days: [5], startMin: 1080, durationMin: 45 } }),
    ],
    learn_lesson_log: [log(1), log(2), log(3)],
    learn_terms: [{ id: EXAM, user_id: USER, course_id: PYTHON, name: "Egzamin", date: FRI, start_min: 600, done_at: null, deleted_at: null }],
    learn_books: [book("Diuna"), book("Sapiens", { status: "now", page: 120 })],
    learn_genres: [{ id: FANTASY, user_id: USER, name: "Fantastyka", color: "#c9b3e6", position: 0, deleted_at: null }],
    learn_settings: [{ user_id: USER, book_goal: 12, category_id: null }],
    learn_course_blocks: [{ block_id: COURSE_BLOCK, user_id: USER, course_id: PYTHON }],
  });
  db.all("blocks").push({ ...db.all("blocks")[0], id: COURSE_BLOCK, title: "Python", start_local: "2026-11-02T19:00:00", duration_min: 60, recurrence: { freq: "custom", byWeekday: [1, 4] } });
  db.all("tasks").push({ ...task("Zadania z pętli", "x", THU), block_id: COURSE_BLOCK });
  db.all("block_exceptions").push({ ...exception("x", MON, null), block_id: COURSE_BLOCK });
}
