import { describe, expect, it } from "vitest";

import { groupRows } from "./group-model";
import { byPosition, newGrouping, visibleTree, type PageRow, type SortKey } from "./page-model";
import { dropTarget, keyTarget, movedIds, planMove, type Line, type MoveContext, type MoveTarget } from "./row-move";
import { filmsDatabase, shoppingDatabase, TODAY } from "./test-data";
import type { LoadedDatabase } from "./load-page";

function context({ fields, rows }: Pick<LoadedDatabase, "fields" | "rows">, { sort = [], group, open = [] }: { sort?: SortKey[]; group?: string; open?: string[] } = {}): MoveContext {
  const tree = visibleTree(fields, rows, { query: "", filters: [], sort, expanded: new Set(open), today: TODAY });
  const grouped = groupRows(tree, fields, group ? newGrouping(group) : null);
  return { fields, rows, sort, nodes: (grouped?.tree ?? tree).nodes, grouped };
}
const shopping = (options?: Parameters<typeof context>[1]) => context(shoppingDatabase(), options);

// The rows after the move: "a(a1 a2) b c"
function result(ctx: MoveContext, ids: string[], target: MoveTarget): string {
  const move = planMove(ids, target, ctx);
  if (!move) return "no change";
  const rows = ctx.rows.map((r): PageRow => ({ ...r, position: move.positions[r.id] ?? r.position, parentId: r.id in move.parents ? move.parents[r.id] : r.parentId })).sort(byPosition);
  expect(new Set(rows.map((r) => r.position)).size).toBe(rows.length);
  return rows
    .filter((r) => !r.parentId)
    .map((r) => {
      const kids = rows.filter((k) => k.parentId === r.id).map((k) => k.id);
      return kids.length ? `${r.id}(${kids.join(" ")})` : r.id;
    })
    .join(" ");
}

describe("planMove", () => {
  it("puts a row before, after and inside another one; a parent takes its children along", () => {
    const ctx = shopping();
    expect(result(ctx, ["e"], { parentId: null, ref: "c", at: "before" })).toBe("a(a1 a2 a3 a4) b(b1 b2 b3) e c d");
    expect(result(ctx, ["a"], { parentId: null, ref: "c", at: "after" })).toBe("b(b1 b2 b3) c a(a1 a2 a3 a4) d e");
    expect(result(ctx, ["c"], { parentId: "a", ref: "a", at: "last" })).toBe("a(a1 a2 a3 a4 c) b(b1 b2 b3) d e");
    expect(result(ctx, ["c"], { parentId: "a", ref: "a", at: "first" })).toBe("a(c a1 a2 a3 a4) b(b1 b2 b3) d e");
    expect(result(ctx, ["c"], { parentId: "d", ref: "d", at: "last" })).toBe("a(a1 a2 a3 a4) b(b1 b2 b3) d(c) e");
    expect(result(ctx, ["a2"], { parentId: null, ref: "a", at: "after" })).toBe("a(a1 a3 a4) a2 b(b1 b2 b3) c d e");
    expect(result(ctx, ["a4"], { parentId: "b", ref: "b2", at: "before" })).toBe("a(a1 a2 a3) b(b1 a4 b2 b3) c d e");
  });

  it("several rows land together in the given order, also around one of them", () => {
    const ctx = shopping();
    expect(result(ctx, ["a1", "c", "e"], { parentId: null, ref: "b", at: "before" })).toBe("a(a2 a3 a4) a1 c e b(b1 b2 b3) d");
    expect(result(ctx, ["c", "e"], { parentId: null, ref: "e", at: "after" })).toBe("a(a1 a2 a3 a4) b(b1 b2 b3) d c e");
  });

  it("nothing changes in the same place, and a move saves the place of every row", () => {
    const ctx = shopping();
    expect(planMove(["c"], { parentId: null, ref: "d", at: "before" }, ctx)).toBeNull();
    // A child list stands between the two, but the order on screen is the same
    expect(planMove(["b"], { parentId: null, ref: "c", at: "before" }, ctx)).toBeNull();
    // Also of rows that do not move: the database may have given them other numbers
    expect(Object.keys(planMove(["e"], { parentId: null, ref: "d", at: "before" }, ctx)!.positions)).toHaveLength(ctx.rows.length);
  });

  it("rows sharing a position still get a definite order", () => {
    const data = shoppingDatabase();
    const ctx = context({ ...data, rows: data.rows.map((r) => ({ ...r, position: 0 })) });
    expect(result(ctx, ["e"], { parentId: null, ref: "c", at: "before" })).toMatch(/ e c d$/);
  });

  it("with sorting the order from the screen stays and the sorting goes off; children keep it", () => {
    const ctx = shopping({ sort: [{ field_id: "name", dir: "asc" }] });
    expect(ctx.nodes.map((n) => n.row.id).join(" ")).toBe("c a d b e");
    expect(result(ctx, ["e"], { parentId: null, ref: "a", at: "before" })).toBe("c e a(a1 a2 a3 a4) d b(b1 b2 b3)");
    expect(planMove(["e"], { parentId: null, ref: "a", at: "before" }, ctx)).toMatchObject({ unsort: true, toast: "„Zegarek do biegania” przeniesione. Sortowanie wyłączone" });
    expect(planMove(["a2"], { parentId: "a", ref: "a1", at: "before" }, ctx)).toMatchObject({ unsort: false, toast: "„Łazienka” przeniesione" });
  });

  it("a row takes the value of the target group, and one that already has it does not", () => {
    const ctx = shopping({ group: "st" });
    expect(planMove(["c", "e"], { parentId: null, ref: "e", at: "before" }, ctx)).toMatchObject({ values: { c: { st: "st-kupione" } }, toast: "Przeniesiono 2 wiersze do grupy „Kupione”" });
    expect(planMove(["c"], { parentId: "a", ref: "a", at: "last" }, ctx)).toMatchObject({ values: {}, toast: "„Aparat” jest teraz w „Remont mieszkania”" });
    expect(planMove(["a1"], { parentId: null, ref: "a", at: "after" }, ctx)).toMatchObject({ values: {}, toast: "„Kuchnia” jest teraz zwykłym wierszem" });
  });
});

it("a child made a plain row keeps its values when the group is a letter, a range or a domain", () => {
  for (const group of ["name", "desc", "price"]) {
    expect(planMove(["a2"], { parentId: null, ref: "a", at: "after" }, shopping({ group, open: ["a"] }))).toMatchObject({ parents: { a2: null }, values: {} });
  }
});

it("a selected row takes the whole selection without children of selected rows", () => {
  const ctx = shopping({ open: ["a"] });
  const row = (id: string) => ctx.rows.find((r) => r.id === id)!;
  const selected = new Set(["e", "a3", "b", "b2"]);
  expect(movedIds(row("e"), selected, ctx.nodes)).toEqual(["a3", "b", "e"]);
  expect(movedIds(row("b1"), selected, ctx.nodes)).toEqual(["a3", "b", "e"]);
  expect(movedIds(row("c"), selected, ctx.nodes)).toEqual(["c"]);
});

describe("dropTarget", () => {
  // Lines 40 px high in the order on screen; "+a" = the new child field of row a
  const lines = (...names: string[]) => names.map((n, i): Line => ({ rowId: n.replace("+", ""), kind: n.startsWith("+") ? "add" : "row", top: i * 40, bottom: i * 40 + 40 }));
  const ctx = shopping({ open: ["a"] });
  const screen = lines("a", "a1", "a2", "a3", "a4", "+a", "b", "c", "d", "e");
  const at = (ids: string[], line: number, share: number, c = ctx, l = screen) => dropTarget(ids, l, line * 40 + share * 40, c);

  it("top, middle and bottom of a row: before, inside, after", () => {
    expect(at(["e"], 7, 0.1)).toEqual({ target: { parentId: null, ref: "c", at: "before" }, line: { y: 280, child: false } });
    expect(at(["e"], 7, 0.5)).toEqual({ target: { parentId: "c", ref: "c", at: "last" }, line: null });
    expect(at(["e"], 7, 0.9)).toEqual({ target: { parentId: null, ref: "c", at: "after" }, line: { y: 320, child: false } });
  });

  it("inside an open block a row becomes a child, and below it a plain row", () => {
    expect(at(["e"], 0, 0.9)).toEqual({ target: { parentId: "a", ref: "a", at: "first" }, line: { y: 40, child: true } });
    expect(at(["e"], 2, 0.9)).toEqual({ target: { parentId: "a", ref: "a2", at: "after" }, line: { y: 120, child: true } });
    expect(at(["e"], 5, 0.2)).toEqual({ target: { parentId: "a", ref: "a", at: "last" }, line: { y: 200, child: true } });
    expect(at(["a1"], 5, 0.8)).toEqual({ target: { parentId: null, ref: "a", at: "after" }, line: { y: 240, child: false } });
  });

  it("a row with children stands only between top-level rows", () => {
    expect(at(["b"], 2, 0.2)).toEqual({ target: { parentId: null, ref: "a", at: "after" }, line: { y: 240, child: false } });
    expect(at(["b"], 7, 0.4)).toEqual({ target: { parentId: null, ref: "c", at: "before" }, line: { y: 280, child: false } });
    expect(at(["a"], 3, 0.5)).toBe("stay");
  });

  it("outside the table the nearest line counts", () => {
    expect(dropTarget(["c"], screen, 999, ctx)).toMatchObject({ target: { ref: "e", at: "after" } });
    expect(dropTarget(["c"], screen, -50, ctx)).toMatchObject({ target: { ref: "a", at: "before" } });
  });

  it("text, number and link groups keep their rows, other groups take them", () => {
    const films = (group: string) => context(filmsDatabase(), { group });
    const [first, second] = lines("r0", "r2");
    expect(dropTarget(["r0"], [first, second], 45, films("name"))).toBeNull();
    expect(dropTarget(["r0"], [first, second], 45, films("st"))).toMatchObject({ target: { ref: "r2", at: "before" } });
    // Inside a row of another group the value does not change
    expect(dropTarget(["r0"], [first, second], 60, films("name"))).toMatchObject({ target: { parentId: "r2" } });
  });
});

it("Alt and arrows move one place, down a level and up a level", () => {
  const ctx = shopping({ open: ["a"] });
  const press = (key: string, id: string, ids = [id]) => {
    const target = keyTarget(key, ctx.rows.find((r) => r.id === id)!, ids, ctx);
    return target && result(ctx, ids, target);
  };
  expect(press("ArrowUp", "d")).toBe("a(a1 a2 a3 a4) b(b1 b2 b3) d c e");
  expect(press("ArrowDown", "a2")).toBe("a(a1 a3 a2 a4) b(b1 b2 b3) c d e");
  expect(press("ArrowRight", "c")).toBe("a(a1 a2 a3 a4) b(b1 b2 b3 c) d e");
  expect(press("ArrowLeft", "a2")).toBe("a(a1 a3 a4) a2 b(b1 b2 b3) c d e");
  expect(press("ArrowUp", "e", ["c", "e"])).toBe("a(a1 a2 a3 a4) c e b(b1 b2 b3) d");
  expect(press("ArrowUp", "a")).toBe("no change");
  expect(press("ArrowRight", "b")).toBeNull();
  expect(press("ArrowRight", "a")).toBeNull();
});
