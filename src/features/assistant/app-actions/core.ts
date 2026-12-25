// One way to carry out and undo any action of the app. An action says what it does, how, and which rows it can touch;
// undoing puts these rows back as they were. Everything runs with the rights of the signed-in user.
import { z } from "zod";

import type { IsoDate } from "@/components/controls/calendar-math";
import type { SportClock } from "@/features/sport/model";
import type { Database, Json } from "@/types/database";
import type { Db } from "../changes/change-store";
import { refOf } from "../ref";
import type { ResolvedOp } from "../changes/operations";
import { Refusal, type CardRow, type Link } from "../changes/planned-change";
import { clean } from "../context/facts";
import type { ChangeModule, SourceKey } from "../sources";

export type Env = {
  supabase: Db;
  userId: string;
  clock: SportClock;
  // Whether what the model is told may come from another module as well, which then counts as read. Without it: no
  mayUse?: (source: SourceKey) => boolean;
  // The model is about to read text that somebody else has written
  onOutsideText?: () => void;
  // What this answer has accepted so far. It is saved only after the answer, so the database does not have it yet.
  plannedOps?: readonly ResolvedOp[];
};
export type Table = keyof Database["public"]["Tables"];
type Row = Record<string, Json>;

// The rows of one table whose column has one of these values. key: what tells its rows apart. also: more conditions.
// An undefined value is a thing that does not exist yet. Parents before children: they go back in this order.
export type Part = { table: Table; column: string; values: (string | undefined)[]; key?: string[]; also?: Record<string, string | number> };
export type Rows = Row[][];

export type Planned<R> = {
  // What the action runs with: exact ids, no words to look up any more. Plain JSON.
  input: R;
  // The row of the card: the thing, and how it was and will be (an empty text = nothing to show)
  name: string;
  before?: string;
  after?: string;
  // More rows under it, about the parts of the same thing
  details?: CardRow[];
  // After the change, and before it as a question
  title: string;
  openTitle: string;
  link: Link;
  // Something disappears on the way, so it waits for a click like a deletion
  needsClick?: boolean;
};
export type Action<I, R> = {
  // For the agent, in one line: "name { field: type, … } what it does". Optional fields with "?"
  signature: string;
  schema: z.ZodType<I>;
  // Looks everything up and throws Refusal with the reason for the agent. Writes nothing.
  plan: (input: I, env: Env) => Promise<Planned<R>>;
  // Waits for a click
  isRemoval?: boolean;
  // id: of the thing that run() has made. The first part is the thing itself: two actions on it at once are refused,
  // because each is planned from how it was before.
  scope: (input: R, id?: string) => Part[];
  run: (input: R, env: Env) => Promise<{ ok: boolean; message?: string; id?: string }>;
};
// The types of one action stay together, the registry knows only JSON
export type AnyAction = Action<unknown, Json>;
export const action = <I, R>(a: Action<I, R>): AnyAction => a as unknown as AnyAction;

export type Filter = { from?: IsoDate; to?: IsoDate; name?: string };
export type AppModule = {
  actions: Record<string, AnyAction>;
  // Things with their references (refOf), as the agent needs them to point at one. Without a filter the current ones.
  list: (env: Env, filter: Filter) => Promise<string[]>;
  // What every read of the module begins with, whatever it was filtered by
  always?: (env: Env) => Promise<string[]>;
};

// The operation as it is stored. input: from plan()
export type AppOp = { kind: "app"; name: string; module: ChangeModule; action: string; input: Json };

// Cards -----------------------------------------------------------------------------------------------------------------

// Free text on a card. The click approves all of it, so a cut one says how much is missing.
export function onCard(name: string, text: string, max = 200): string {
  const { length } = [...text.trim()];
  return `${name}: ${length === 0 ? "brak" : clean(text, max)}${length > max ? ` (skrócone, razem ${length} znaków)` : ""}`;
}
export const yesNo = (name: string, isOn: boolean) => `${name}: ${isOn ? "tak" : "nie"}`;

// References ----------------------------------------------------------------------------------------------------------

export { refOf };
export const refSchema = z.string().regex(/^#?[0-9a-f]{8}$/, "Numer ma postać #1a2b3c4d i jest w wyniku read.");
export const hasRef = (id: string | null | undefined, ref: string) => Boolean(id?.startsWith(ref.replace("#", "")));

// The one row with this reference. what: for the sentence when there is none.
export async function byRef<T extends Table>(env: Env, table: T, ref: string, what: string): Promise<Database["public"]["Tables"][T]["Row"]> {
  const start = ref.replace("#", "");
  const { data, error } = await env.supabase
    .from(table as "habits")
    .select("*")
    .gte("id", `${start}-0000-0000-0000-000000000000`)
    .lte("id", `${start}-ffff-ffff-ffff-ffffffffffff`);
  if (error) throw new Error(`Assistant action: ${table} ${error.code}`);
  // Row level security already leaves only the own ones
  const live = data.filter((row) => (row as { deleted_at?: unknown }).deleted_at == null);
  if (live.length !== 1) throw new Refusal(`Nie ma takiej rzeczy: ${what} ${ref}. Numery są w wyniku read.`);
  return live[0] as unknown as Database["public"]["Tables"][T]["Row"];
}

// Rows ----------------------------------------------------------------------------------------------------------------

const MAX_ROWS = 1000;
// The ids go in the address, which has a length limit
const IN_ONE_READ = 100;
const keyOf = (part: Part, row: Row) => (part.key ?? ["id"]).map((column) => String(row[column])).join(" ");
// Set by the database with every write, so it says nothing about a difference
const VOLATILE = ["updated_at"];

// The rows that the parts cover, in a fixed order
export async function readRows({ supabase }: Pick<Env, "supabase">, parts: Part[]): Promise<Rows> {
  return Promise.all(
    parts.map(async (part) => {
      const values = part.values.filter((v) => v !== undefined);
      if (values.length === 0) return [];
      const data: unknown[] = [];
      for (let i = 0; i < values.length; i += IN_ONE_READ) {
        let query = supabase.from(part.table as "habits").select("*").in(part.column as "id", values.slice(i, i + IN_ONE_READ));
        for (const [column, value] of Object.entries(part.also ?? {})) query = query.eq(column as "id", value as string);
        const { data: some, error } = await query.limit(MAX_ROWS);
        if (error) throw new Error(`Assistant action: ${part.table} ${error.code}`);
        // Not all of them could be put back
        if (some.length === MAX_ROWS) throw new Error(`Assistant action: too many rows of ${part.table}`);
        data.push(...some);
      }
      return (data as Row[]).map((row) => Object.fromEntries(Object.entries(row).filter(([column]) => !VOLATILE.includes(column)))).sort((a, b) => keyOf(part, a).localeCompare(keyOf(part, b)));
    }),
  );
}

// Puts the rows back: the new ones go, children first, then the old ones return, parents first
export async function restoreRows(env: Pick<Env, "supabase">, parts: Part[], before: Rows, now: Rows): Promise<{ ok: boolean }> {
  const { supabase } = env;
  for (const [i, part] of [...parts.entries()].reverse()) {
    const kept = new Set((before[i] ?? []).map((row) => keyOf(part, row)));
    for (const row of (now[i] ?? []).filter((x) => !kept.has(keyOf(part, x)))) {
      let query = supabase.from(part.table as "habits").delete();
      for (const column of part.key ?? ["id"]) query = query.eq(column as "id", row[column] as string);
      const { error } = await query;
      if (error) return { ok: false };
    }
  }
  for (const [i, part] of parts.entries()) {
    const key = part.key ?? ["id"];
    if (!before[i]?.length) continue;
    // Read again: triggers have already changed some of them together with the rows above
    const [present] = await readRows(env, [part]);
    const current = new Map(present.map((row) => [keyOf(part, row), row]));
    // An existing row gets only what differs: an insert would also meet the limits of the plan and needs more rights
    const gone = (before[i] ?? []).filter((row) => !current.has(keyOf(part, row)));
    const patches = new Map<string, Row[]>();
    for (const row of before[i] ?? []) {
      const is = current.get(keyOf(part, row));
      const patch = is && Object.entries(row).filter(([column, value]) => JSON.stringify(is[column]) !== JSON.stringify(value));
      if (patch && patch.length > 0) patches.set(JSON.stringify(patch), [...(patches.get(JSON.stringify(patch)) ?? []), row]);
    }
    if (gone.length > 0) {
      const { error } = await supabase.from(part.table as "habits").upsert(gone as never, { onConflict: key.join(","), ignoreDuplicates: true });
      if (error) return { ok: false };
    }
    for (const [json, rows] of patches) {
      const patch = Object.fromEntries(JSON.parse(json) as [string, Json][]) as never;
      for (const group of key.length === 1 ? chunks(rows) : rows.map((row) => [row])) {
        let query = supabase.from(part.table as "habits").update(patch);
        for (const column of key) query = query.in(column as "id", [...new Set(group.map((row) => row[column] as string))]);
        const { error } = await query;
        if (error) return { ok: false };
      }
    }
  }
  return { ok: true };
}
const chunks = (rows: Row[]) => Array.from({ length: Math.ceil(rows.length / IN_ONE_READ) }, (_, i) => rows.slice(i * IN_ONE_READ, (i + 1) * IN_ONE_READ));

// What the undoing must not touch --------------------------------------------------------------------------------------

// The rows that were added later stay where they are. after: right after the change.
export function withoutLater(parts: Part[], before: Rows, after: Rows, now: Rows): Rows {
  return parts.map((part, i) => {
    const known = new Set([...(before[i] ?? []), ...(after[i] ?? [])].map((row) => keyOf(part, row)));
    return (now[i] ?? []).filter((row) => known.has(keyOf(part, row)));
  });
}

// Who points at a row: deleting it would take these rows along, or cut them off. Of the foreign keys in the migrations.
const REFERENCES: Partial<Record<Table, [table: Table, column: string, key?: string[]][]>> = {
  habits: [["habit_checks", "habit_id", ["habit_id", "date"]], ["habit_progress", "habit_id", ["habit_id", "date"]], ["habit_notes", "habit_id"], ["habit_blocks", "habit_id", ["habit_id", "valid_from"]]],
  blocks: [["tasks", "block_id"], ["block_statuses", "block_id", ["block_id", "occurrence_date"]], ["block_exceptions", "block_id", ["block_id", "occurrence_date"]], ["habit_blocks", "block_id", ["habit_id", "valid_from"]], ["project_blocks", "block_id", ["block_id"]], ["learn_course_blocks", "block_id", ["block_id"]]],
  categories: [["blocks", "category_id"]],
  projects: [["project_tasks", "project_id"], ["project_milestones", "project_id"], ["project_log", "project_id"], ["project_blocks", "project_id", ["block_id"]]],
  project_milestones: [["project_tasks", "milestone_id"]],
  project_tasks: [["tasks", "project_task_id"]],
  project_areas: [["projects", "area_id"]],
  sport_sessions: [["gym_sets", "session_id"]],
  workout_templates: [["sport_sessions", "template_id"], ["workout_template_items", "template_id"]],
  money_categories: [["money_transactions", "category_id"], ["money_limits", "category_id", ["category_id", "month"]]],
  money_accounts: [["money_transactions", "account_id"], ["money_transactions", "to_account_id"], ["money_subscriptions", "account_id", ["row_id"]]],
  learn_courses: [["learn_terms", "course_id"], ["learn_lesson_log", "course_id"], ["learn_course_blocks", "course_id", ["block_id"]]],
  learn_genres: [["learn_books", "genre_id"]],
  food_recipes: [["food_entries", "recipe_id"], ["food_recipe_items", "recipe_id"]],
  food_products: [["food_entries", "product_id"], ["food_recipe_items", "product_id"]],
  trips: [["trip_points", "trip_id"], ["trip_items", "trip_id"], ["trip_bookings", "trip_id"], ["money_transactions", "trip_id"]],
  trip_bookings: [["money_transactions", "booking_id"]],
};
const at = (table: string, key: string[] | undefined, row: Row) => `${table} ${(key ?? ["id"]).map((column) => String(row[column])).join(" ")}`;

// Has anything been added to what the undoing would delete? It is nowhere else, so it would be lost for good.
export async function hasLaterChildren(env: Pick<Env, "supabase">, list: { parts: Part[]; before: Rows; now: Rows }[]): Promise<boolean> {
  const known = new Set<string>();
  const deleted = new Map<Table, Set<string>>();
  for (const { parts, before, now } of list) {
    for (const [i, part] of parts.entries()) {
      const kept = new Set((before[i] ?? []).map((row) => at(part.table, part.key, row)));
      for (const name of kept) known.add(name);
      for (const row of now[i] ?? []) {
        const name = at(part.table, part.key, row);
        known.add(name);
        if (!kept.has(name) && typeof row.id === "string") deleted.set(part.table, (deleted.get(part.table) ?? new Set()).add(row.id));
      }
    }
  }
  const children = [...deleted].flatMap(([table, ids]) => (REFERENCES[table] ?? []).map(([child, column, key]): Part => ({ table: child, column, values: [...ids], key })));
  const rows = await readRows(env, children);
  // The days skipped by a trip are kept by the database
  return rows.some((found, i) => found.some((row) => !(children[i].table === "block_exceptions" && row.trip_id) && !known.has(at(children[i].table, children[i].key, row))));
}
