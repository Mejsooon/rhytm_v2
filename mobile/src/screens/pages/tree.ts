import { useMemo } from "react";

import type { DatabaseStore } from "@/features/pages/database-engine";
import { type GroupedRows, groupRows, type RowGroup } from "@/features/pages/group-model";
import { activeLayout, childrenOf, type PageRow, type PageTree, type TreeNode, visibleTree } from "@/features/pages/page-model";

import type { Look } from "./provider";

export const rowIds = (nodes: TreeNode[]) => nodes.flatMap(({ row, children }) => [row.id, ...children.map(({ id }) => id)]);

// Rows of the open view. `order`: for the arrows on the page of a row, also those in folded rows and groups.
export function treeOf({ fields, rows, settings, today }: DatabaseStore, { query, expanded }: Pick<Look, "query" | "expanded">) {
  const layout = activeLayout(settings, fields);
  const { filters, sort, grouping } = settings;
  const tree = visibleTree(fields, rows, { query: query ?? "", filters, sort, expanded, today });
  const grouped = layout === "table" || layout === "list" ? groupRows(tree, fields, grouping) : null;
  const nodes = grouped ? grouped.groups.flatMap((group) => (group.shown ? group.nodes : [])) : tree.nodes;
  return { layout, tree, grouped, visible: grouped?.tree ?? tree, order: rowIds(nodes) };
}
export type DatabaseTree = ReturnType<typeof treeOf>;

export function useTree(store: DatabaseStore, { query, expanded }: Look): DatabaseTree {
  return useMemo(() => treeOf(store, { query, expanded }), [store, query, expanded]);
}

export type Line =
  | { kind: "group"; key: string; group: RowGroup }
  | { kind: "row"; key: string; row: PageRow; isChild: boolean; fold: { isOpen: boolean } | null }
  | { kind: "add"; key: string; group: RowGroup }
  | { kind: "sum"; key: string; nodes: TreeNode[] };

// A table and a list from top to bottom. `isPicking`: without what is folded or added by a tap.
export function linesOf(tree: PageTree, grouped: GroupedRows | null, expanded: ReadonlySet<string>, isPicking: boolean): Line[] {
  const rowsOf = (nodes: TreeNode[]) =>
    nodes.flatMap(({ row, children, open }): Line[] => [
      // Open because of a search or a filter: nothing to fold
      { kind: "row", key: row.id, row, isChild: false, fold: !isPicking && childrenOf(row.id, tree.rows).length > 0 && (!open || expanded.has(row.id)) ? { isOpen: open } : null },
      ...(open ? children.map((child): Line => ({ kind: "row", key: child.id, row: child, isChild: true, fold: null })) : []),
    ]);
  if (!grouped) return [...rowsOf(tree.nodes), { kind: "sum", key: "sum", nodes: tree.nodes }];
  return grouped.groups
    .filter(({ shown }) => shown)
    .flatMap((group): Line[] => [
      { kind: "group", key: `group ${group.key}`, group },
      ...(group.open ? [...rowsOf(group.nodes), ...(grouped.canAdd && !isPicking ? [{ kind: "add", key: `add ${group.key}`, group } as const] : []), { kind: "sum", key: `sum ${group.key}`, nodes: group.nodes } as const] : []),
    ]);
}
