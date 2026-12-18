// Moving rows of a table, without the screen: which rows move, where the pointer or a key puts them and what that
// changes in the data.
import type { CellValue } from "./fields";
import type { GroupedRows } from "./group-model";
import { byPosition, childrenOf, isRowSelected, rowsLabel, rowTitle, visibleTree, type PageField, type PageRow, type SortKey, type TreeNode } from "./page-model";

export type MoveTarget = {
  // null = a top-level row
  parentId: string | null;
  // A neighbor in the target place; for "first" and "last" the parent itself
  ref: string;
  at: "before" | "after" | "first" | "last";
};
export type RowMove = {
  ids: string[];
  // Of every row: the database may have given a new row another number than this screen did
  positions: Record<string, number>;
  parents: Record<string, string | null>;
  values: Record<string, Record<string, CellValue>>;
  // The view loses its sorting, because the new order would not be visible
  unsort: boolean;
  toast: string;
};
export type MoveContext = {
  fields: PageField[];
  rows: PageRow[];
  sort: SortKey[];
  // Rows on screen, with grouping only those of open groups
  nodes: TreeNode[];
  grouped: GroupedRows | null;
};

// A selected row takes the whole visible selection, in the order on screen. Children go with their parent.
export function movedIds(row: PageRow, selected: ReadonlySet<string>, nodes: TreeNode[]): string[] {
  if (!isRowSelected(row, selected)) return [row.id];
  return nodes.flatMap((n) => (selected.has(n.row.id) ? [n.row.id] : n.open ? n.children.filter((child) => selected.has(child.id)).map((child) => child.id) : []));
}

const parentOf = (row: PageRow, rows: PageRow[]) => rows.find((r) => r.id === row.parentId) ?? row;
const groupOf = (row: PageRow, { grouped, rows }: MoveContext) => grouped?.keyOf(parentOf(row, rows));
// A first letter, a range or a domain does not say what value to write, so rows stay in their group
const givesValue = (grouped: GroupedRows) => grouped.canAdd && grouped.field.type !== "url";
const staysInGroup = (ids: string[], key: string | undefined, ctx: MoveContext) =>
  ctx.grouped !== null && !givesValue(ctx.grouped) && ctx.rows.some((r) => ids.includes(r.id) && groupOf(r, ctx) !== key);

// The order among top-level rows and among the children of each parent
const orderKey = (list: PageRow[], parents: Record<string, string | null>) => {
  const byParent = new Map<string | null, string[]>();
  for (const { id, parentId } of list) {
    const parent = id in parents ? parents[id] : parentId;
    byParent.set(parent, [...(byParent.get(parent) ?? []), id]);
  }
  return JSON.stringify([...byParent].sort(([a], [b]) => ((a ?? "") < (b ?? "") ? -1 : 1)));
};

// null = nothing changes
export function planMove(ids: string[], { parentId, ref, at }: MoveTarget, ctx: MoveContext): RowMove | null {
  const { fields, rows, grouped } = ctx;
  const ordered = [...rows].sort(byPosition);
  const unsort = parentId === null && ctx.sort.some((k) => fields.some((f) => f.id === k.field_id));
  // Without the sorting the order from the screen stays
  const sorted = unsort ? visibleTree(fields, rows, { query: "", filters: [], sort: ctx.sort, expanded: new Set(), today: "" }).nodes.map((n) => n.row) : [];
  const before = unsort ? ordered.map((r) => (r.parentId === null ? sorted.shift()! : r)) : ordered;

  const indexes = at === "first" || at === "last" ? before.flatMap((r, i) => (r.parentId === parentId ? [i] : [])) : [];
  const refIndex = before.findIndex((r) => r.id === ref);
  const place = at === "before" ? refIndex : at === "first" && indexes.length ? indexes[0] : at === "last" && indexes.length ? indexes.at(-1)! + 1 : refIndex + 1;
  const moved = ids.flatMap((id) => rows.find((r) => r.id === id) ?? []);
  const stays = (r: PageRow) => !ids.includes(r.id);
  const after = [...before.slice(0, place).filter(stays), ...moved, ...before.slice(place).filter(stays)];

  const parents = Object.fromEntries(moved.filter((r) => r.parentId !== parentId).map((r) => [r.id, parentId]));
  const refRow = rows.find((r) => r.id === ref)!;
  const group = parentId === null && grouped && givesValue(grouped) ? grouped.groups.find((g) => g.key === groupOf(refRow, ctx)) : undefined;
  const values = group ? Object.fromEntries(moved.filter((r) => grouped!.keyOf(r) !== group.key).map((r) => [r.id, { [grouped!.field.id]: group.value }])) : {};
  const toGroup = Object.keys(values).length > 0;
  if (!toGroup && orderKey(before, {}) === orderKey(after, parents)) return null;

  // The same numbers are dealt out again, so a row added in another tab keeps its place
  const positions: Record<string, number> = {};
  let last = -Infinity;
  after.forEach((r, i) => {
    last = Math.max(ordered[i].position, last + 1);
    positions[r.id] = last;
  });

  const levelChanges = Object.keys(parents).length > 0;
  const parentName = parentId === null ? "" : `„${rowTitle(rows.find((r) => r.id === parentId)!, fields)}”`;
  const name = moved.length === 1 ? `„${rowTitle(moved[0], fields)}”` : "";
  const groupText = toGroup ? ` do grupy „${group!.label}”` : "";
  const text = !name
    ? `Przeniesiono ${rowsLabel(moved.length)}${parentName ? ` do ${parentName}` : groupText}`
    : levelChanges
      ? `${name} jest teraz ${parentName ? `w ${parentName}` : "zwykłym wierszem"}`
      : `${name} przeniesione${groupText}`;
  return { ids: moved.map((r) => r.id), positions, parents, values, unsort, toast: unsort ? `${text}. Sortowanie wyłączone` : text };
}

// A table line under the pointer: a row, or the new child field below the children of `rowId`
export type Line = { rowId: string; kind: "row" | "add"; top: number; bottom: number };
export type Drop = {
  target: MoveTarget;
  // Where to draw the line between rows; null = the row `target.ref` is highlighted instead
  line: { y: number; child: boolean } | null;
};

// "stay" = the place the row is already in; null = the rows cannot go there
export function dropTarget(ids: string[], lines: Line[], y: number, ctx: MoveContext): Drop | "stay" | null {
  const { rows, nodes } = ctx;
  if (!lines.length) return null;
  const distance = (l: Line) => (y < l.top ? l.top - y : y >= l.bottom ? y - l.bottom + 1 : 0);
  const line = lines.reduce((best, l) => (distance(l) < distance(best) ? l : best));
  const row = rows.find((r) => r.id === line.rowId);
  if (!row) return null;
  const parent = parentOf(row, rows);
  const single = ids.length === 1;
  if (single && ids[0] === parent.id) return "stay";

  const share = (y - line.top) / (line.bottom - line.top);
  const upper = share < 0.5;
  const hasChildren = ids.some((id) => childrenOf(id, rows).length > 0);
  const blockBottom = () => lines.findLast((l) => parentOf(rows.find((r) => r.id === l.rowId)!, rows) === parent)!.bottom;
  const beside = (at: "before" | "after"): Drop => ({ target: { parentId: null, ref: parent.id, at }, line: { y: at === "before" ? line.top : blockBottom(), child: false } });
  const inside = (ref: string, at: MoveTarget["at"], lineY: number | null): Drop => ({ target: { parentId: parent.id, ref, at }, line: lineY === null ? null : { y: lineY, child: true } });

  let drop: Drop;
  if (ids.includes(parent.id)) drop = beside(line.kind === "row" && row === parent && upper ? "before" : "after");
  else if (line.kind === "add") drop = upper && !hasChildren ? inside(parent.id, "last", line.top) : beside("after");
  // A row with children stands only next to another one
  else if (row !== parent) drop = hasChildren ? beside("after") : inside(row.id, upper ? "before" : "after", upper ? line.top : line.bottom);
  else if (!hasChildren && share > 0.3 && share < 0.7) drop = inside(row.id, "last", null);
  else if (upper) drop = beside("before");
  else if (!hasChildren && nodes.some((n) => n.row === row && n.open)) drop = inside(row.id, "first", line.bottom);
  else drop = beside("after");

  if (single && drop.target.ref === ids[0]) return "stay";
  if (drop.target.parentId === null && staysInGroup(ids, groupOf(parent, ctx), ctx)) return null;
  return drop;
}

// Alt and arrows on the handle of `row`
export function keyTarget(key: string, row: PageRow, ids: string[], ctx: MoveContext): MoveTarget | null {
  const { rows, nodes, grouped } = ctx;
  // The direction counts from the focused row, or from its selected parent
  const active = ids.includes(row.id) ? row : parentOf(row, rows);
  const parent = active.parentId === null ? null : parentOf(active, rows);
  const group = groupOf(active, ctx);
  if (staysInGroup(ids, group, ctx)) return null;
  const siblings = parent ? (nodes.find((n) => n.row === parent)?.children ?? []) : nodes.map((n) => n.row).filter((r) => !grouped || grouped.keyOf(r) === group);
  const places = ids.map((id) => siblings.findIndex((r) => r.id === id)).filter((i) => i >= 0);
  const first = Math.min(...places);
  const last = Math.max(...places);
  const parentId = parent?.id ?? null;
  const hasChildren = ids.some((id) => childrenOf(id, rows).length > 0);
  if (parent && hasChildren && key !== "ArrowLeft") return null;
  if (key === "ArrowUp") return { parentId, ref: siblings[Math.max(0, first - 1)].id, at: "before" };
  if (key === "ArrowDown") return { parentId, ref: siblings[Math.min(siblings.length - 1, last + 1)].id, at: "after" };
  if (key === "ArrowLeft" && parent) return { parentId: null, ref: parent.id, at: "after" };
  if (key === "ArrowRight" && !parent && first > 0 && !hasChildren) return { parentId: siblings[first - 1].id, ref: siblings[first - 1].id, at: "last" };
  return null;
}
