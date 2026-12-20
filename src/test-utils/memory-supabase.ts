// Supabase stub with real rows, for flows where one query depends on an earlier one. Only the filters used in tests;
// embedded tables only through `embed`.
type Row = Record<string, unknown>;
type Op = "select" | "insert" | "update" | "delete";
type Reply = { data: unknown; count?: number; error: { code: string; message: string } | null };
// before: runs ahead of every query (also to change the rows). A returned code fails the query; lost = it still took effect
export type Hook = (query: { table: string; op: Op; values?: Row | Row[] }) => string | { lost: string } | void;

// Also one step into JSON: "details->steps"
const valueOf = (row: Row, column: string): unknown => {
  const [name, key] = column.split("->");
  return key === undefined ? row[name] : (row[name] as Row | null | undefined)?.[key];
};

// The text of PostgREST or(): "a.is.null,and(b.gte.1,b.lt.5),c.not.is.null"
function parseOr(text: string): (row: Row) => boolean {
  const parts = text.match(/(?:and|or)\((?:[^()]|\([^()]*\))*\)|[^,]+/g) ?? [];
  const tests = parts.map((part) => {
    if (part.startsWith("and(")) return (part.slice(4, -1).match(/(?:and|or)\([^()]*\)|[^,]+/g) ?? []).map(parseOr).reduce((a, b) => (row: Row) => a(row) && b(row));
    const [, column, not, operator, value] = /^([^.]+)\.(not\.)?(is|eq|gte|lte|gt|lt)\.(.*)$/.exec(part)!;
    const test = (row: Row) => {
      const a = valueOf(row, column) ?? null;
      if (operator === "is") return a === null;
      if (a === null) return false;
      const order = compare(a, value);
      return { eq: order === 0, gte: order >= 0, lte: order <= 0, gt: order > 0, lt: order < 0 }[operator as "eq"];
    };
    return (row: Row) => test(row) !== Boolean(not);
  });
  return (row) => tests.some((test) => test(row));
}

const compare = (a: unknown, b: unknown) => (typeof a === "number" ? a - Number(b) : String(a).localeCompare(String(b)));

type Options = {
  before?: Hook;
  defaults?: (table: string) => Row;
  // The rows of other tables that a select adds to a row
  embed?: (table: string, columns: string, row: Row) => Row;
  // What the database deletes together with a row
  onDelete?: (table: string, row: Row) => void;
};

export function memorySupabase(tables: Record<string, Row[]>, { before, defaults = () => ({}), embed, onDelete }: Options = {}) {
  const calls: { table: string; op: Op }[] = [];
  const from = (table: string) => {
    let op: Op = "select";
    let values: Row | Row[] | undefined;
    let single = false;
    let returning = false;
    let columns = "*";
    let conflict: { keys: string[]; ignore: boolean } | null = null;
    let max = Infinity;
    const filters: ((row: Row) => boolean)[] = [];
    const orders: { column: string; ascending: boolean }[] = [];
    const write = (next: Op) => (input?: Row | Row[], options?: { defaultToNull?: boolean }) => {
      op = next;
      values = input;
      // As PostgREST: a list of rows gets every column of all of them, and a missing one is null, not its default
      if (Array.isArray(input) && options?.defaultToNull !== false) {
        const keys = [...new Set(input.flatMap(Object.keys))];
        values = input.map((row) => ({ ...Object.fromEntries(keys.map((key) => [key, null])), ...row }));
      }
      return query;
    };
    const filter = (test: (a: unknown, b: never) => boolean) => (column: string, value: never) => {
      filters.push((row) => test(valueOf(row, column), value));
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
        rows = [values!].flat().flatMap((row) => {
          const known = conflict && all.find((x) => conflict!.keys.every((key) => x[key] === row[key]));
          if (!known) return [{ ...defaults(table), ...row }];
          if (!conflict!.ignore) Object.assign(known, row);
          return [];
        });
        all.push(...rows);
      } else {
        rows = all.filter((row) => filters.every((f) => f(row)));
        if (op === "update") for (const row of rows) Object.assign(row, values);
        if (op === "delete") {
          tables[table] = all.filter((row) => !rows.includes(row));
          for (const row of rows) onDelete?.(table, row);
        }
      }
      if (result) return error(result.lost);
      for (const { column, ascending } of [...orders].reverse()) rows = [...rows].sort((a, b) => (ascending ? 1 : -1) * compare(a[column], b[column]));
      rows = rows.slice(0, max).map((row) => ({ ...row, ...embed?.(table, columns, row) }));
      return { count: rows.length, data: op !== "select" && !returning ? null : single ? (rows[0] ?? null) : rows, error: null };
    };
    const query = {
      select: (names = "*") => {
        returning = true;
        columns = names;
        return query;
      },
      insert: write("insert"),
      update: write("update"),
      delete: write("delete"),
      upsert: (input: Row | Row[], o: { onConflict: string; ignoreDuplicates?: boolean }) => {
        conflict = { keys: o.onConflict.split(","), ignore: o.ignoreDuplicates ?? false };
        return write("insert")(input);
      },
      // A list is compared as PostgREST does it: with the text {a,b}
      eq: filter((a, b) => (Array.isArray(a) ? `{${a.join(",")}}` : a) === b),
      is: filter((a, b) => (a ?? null) === b),
      // Only filter(column, "eq", value)
      filter: (column: string, _operator: "eq", value: string) => query.eq(column, value as never),
      in: filter((a, b: unknown[]) => b.includes(a)),
      // As in SQL, a comparison with null is never true
      lt: filter((a, b) => a != null && compare(a, b) < 0),
      gt: filter((a, b) => a != null && compare(a, b) > 0),
      gte: filter((a, b) => a != null && compare(a, b) >= 0),
      lte: filter((a, b) => a != null && compare(a, b) <= 0),
      or: (text: string) => {
        filters.push(parseOr(text));
        return query;
      },
      neq: filter((a, b) => a !== b),
      // Only not(column, "is", null)
      not: (column: string) => filter((a) => a != null)(column, null as never),
      // The order inside an embedded table is left to `embed`
      order: (column: string, o: { ascending?: boolean; referencedTable?: string } = {}) => {
        if (!o.referencedTable) orders.push({ column, ascending: o.ascending ?? true });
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
      single: () => query.maybeSingle(),
      then: (onOk: (reply: Reply) => unknown, onError?: (e: unknown) => unknown) => Promise.resolve().then(run).then(onOk, onError),
    };
    return query;
  };
  return { from, calls };
}
