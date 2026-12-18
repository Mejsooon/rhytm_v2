// Supabase query stub for action tests: every method returns the same object, and `await` gives { data, error }
import { vi } from "vitest";

// `single` is the result for .single()/.maybeSingle() (`data` when missing)
export function fakeTable(
  result: {
    data?: unknown;
    error?: unknown;
    single?: unknown;
    count?: number;
    pages?: unknown[][];
  } = {},
) {
  const response = { data: null, error: null, ...result };
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- test stub
  const query: any = {};
  for (const method of [
    "select",
    "insert",
    "update",
    "upsert",
    "delete",
    "eq",
    "neq",
    "is",
    "not",
    "in",
    "gt",
    "gte",
    "lte",
    "lt",
    "ilike",
    "or",
    "order",
    "limit",
  ]) {
    query[method] = vi.fn(() => query);
  }
  // range(from, to): with `pages`, successive calls get successive pages of the result
  let pageIndex = -1;
  query.range = vi.fn(() => {
    pageIndex++;
    return query;
  });
  let isSingle = false;
  for (const method of ["single", "maybeSingle"]) {
    query[method] = vi.fn(() => {
      isSingle = true;
      return query;
    });
  }
  query.then = (
    onOk: (v: unknown) => unknown,
    onError?: (e: unknown) => unknown,
  ) => {
    const resolved =
      isSingle && result.single !== undefined
        ? { ...response, data: result.single }
        : response;
    isSingle = false;
    if (result.pages && pageIndex >= 0) {
      return Promise.resolve({
        ...response,
        data: result.pages[pageIndex] ?? [],
      }).then(onOk, onError);
    }
    return Promise.resolve(resolved).then(onOk, onError);
  };
  return query;
}
