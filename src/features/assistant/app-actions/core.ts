// One way to carry out and undo any action of the app. An action says what it does, how, and which rows it can touch;
// undoing puts these rows back as they were. Everything runs with the rights of the signed-in user.
import { z } from "zod";

import type { IsoDate } from "@/components/controls/calendar-math";
import type { SportClock } from "@/features/sport/model";
import type { Database, Json } from "@/types/database";
import type { Db } from "../changes/change-store";
import { Refusal, type Link } from "../changes/planned-change";
import type { ChangeModule } from "../sources";

export type Env = { supabase: Db; userId: string; clock: SportClock };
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
  // After the change, and before it as a question
  title: string;
  openTitle: string;
  link: Link;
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
};

// The operation as it is stored. input: from plan()
export type AppOp = { kind: "app"; name: string; module: ChangeModule; action: string; input: Json };

// References ----------------------------------------------------------------------------------------------------------

// "#1a2b3c4d": the start of the id, short enough to repeat without a mistake
export const refOf = (id: string) => `#${id.slice(0, 8)}`;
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
