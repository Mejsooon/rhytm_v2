// Supabase stub with real rows, for flows where one query depends on an earlier one. Only the filters used in tests;
// embedded tables are not supported.
type Row = Record<string, unknown>;
type Op = "select" | "insert" | "update" | "delete";
type Reply = { data: unknown; error: { code: string; message: string } | null };
// before: runs ahead of every query (also to change the rows). A returned code fails the query; lost = it still took effect
export type Hook = (query: { table: string; op: Op; values?: Row | Row[] }) => string | { lost: string } | void;

const compare = (a: unknown, b: unknown) => (typeof a === "number" ? a - Number(b) : String(a).localeCompare(String(b)));

export function memorySupabase(tables: Record<string, Row[]>, { before, defaults = () => ({}) }: { before?: Hook; defaults?: (table: string) => Row } = {}) {
  const calls: { table: string; op: Op }[] = [];
  const from = (table: string) => {
    let op: Op = "select";
    let values: Row | Row[] | undefined;
    let single = false;
    let returning = false;
    let max = Infinity;
    const filters: ((row: Row) => boolean)[] = [];
    const orders: { column: string; ascending: boolean }[] = [];
    const write = (next: Op) => (input?: Row | Row[]) => {
      op = next;
      values = input;
      return query;
    };
    const filter = (test: (a: unknown, b: never) => boolean) => (column: string, value: never) => {
      filters.push((row) => test(row[column], value));
      return query;
    };
    const run = (): Reply => {
      calls.push({ table, op });
      const result = before?.({ table, op, values });
      const error = (code: string): Reply => ({ data: null, error: { code, message: code } });
      if (typeof result === "string") return error(result);
      const all = (tables[table] ??= []);
      let rows: Row[];
      if (op === "insert") {
        rows = [values!].flat().map((row) => ({ ...defaults(table), ...row }));
        all.push(...rows);
      } else {
        rows = all.filter((row) => filters.every((f) => f(row)));
        if (op === "update") for (const row of rows) Object.assign(row, values);
        if (op === "delete") tables[table] = all.filter((row) => !rows.includes(row));
      }
      if (result) return error(result.lost);
      for (const { column, ascending } of [...orders].reverse()) rows = [...rows].sort((a, b) => (ascending ? 1 : -1) * compare(a[column], b[column]));
      rows = rows.slice(0, max).map((row) => ({ ...row }));
      return { data: op !== "select" && !returning ? null : single ? (rows[0] ?? null) : rows, error: null };
    };
    const query = {
      select: () => {
        returning = true;
        return query;
      },
      insert: write("insert"),
      update: write("update"),
      delete: write("delete"),
      // A list is compared as PostgREST does it: with the text {a,b}
      eq: filter((a, b) => (Array.isArray(a) ? `{${a.join(",")}}` : a) === b),
      is: filter((a, b) => (a ?? null) === b),
      // Only filter(column, "eq", value)
      filter: (column: string, _operator: "eq", value: string) => query.eq(column, value as never),
      in: filter((a, b: unknown[]) => b.includes(a)),
      lt: filter((a, b) => compare(a, b) < 0),
      gt: filter((a, b) => compare(a, b) > 0),
      gte: filter((a, b) => compare(a, b) >= 0),
      neq: filter((a, b) => a !== b),
      // Only not(column, "is", null)
      not: (column: string) => filter((a) => a != null)(column, null as never),
      order: (column: string, o: { ascending: boolean }) => {
        orders.push({ column, ...o });
        return query;
      },
      limit: (n: number) => {
        max = n;
        return query;
      },
      // The first page only
      range: (_first: number, last: number) => {
        max = last + 1;
        return query;
      },
      maybeSingle: () => {
        single = true;
        return query;
      },
      then: (onOk: (reply: Reply) => unknown, onError?: (e: unknown) => unknown) => Promise.resolve().then(run).then(onOk, onError),
    };
    return query;
  };
  return { from, calls };
}
