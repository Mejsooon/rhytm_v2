// Splits the visible top-level rows into groups. Children stay with their parent.
import type { CellValue, FieldOption, PageField } from "./fields";
import { cellValue, formatNumber, linkDomain, topRows, type PageRow, type PageTree, type TreeNode } from "./page-model";
import type { Grouping } from "./table-model";

export type RowGroup = {
  // Option id, "tak"/"nie", a rating, the start and step of a range ("0:5000"), "2026-11", a first letter or a domain;
  // "" = no value
  key: string;
  label: string;
  option: FieldOption | null;
  nodes: TreeNode[];
  // Top-level rows of the group, also those outside the filter and search
  total: number;
  // The group stands in the table; one hidden with the eye, or an empty one when empty groups are hidden, is only in
  // the settings
  shown: boolean;
  open: boolean;
  // The value of a new row in this group
  value: CellValue;
};
export type GroupedRows = {
  field: PageField;
  // All groups in order, hidden ones included
  groups: RowGroup[];
  // A new row can be added straight to the group; a letter or a range gives no value
  canAdd: boolean;
  // The group a top-level row has by its own value
  keyOf: (row: PageRow) => string;
  // Only rows of open groups: the panel arrows and selection follow them
  tree: PageTree;
};

const MONTHS = ["styczeń", "luty", "marzec", "kwiecień", "maj", "czerwiec", "lipiec", "sierpień", "wrzesień", "październik", "listopad", "grudzień"];

// The smallest round range (1, 2, 5, 10…) that gives about 5 groups at most
function bucketSize(numbers: number[]): number {
  const max = numbers.reduce((m, n) => Math.max(m, Math.abs(n)), 1);
  const magnitude = 10 ** Math.floor(Math.log10(max / 5));
  return [1, 2, 5].map((x) => x * magnitude).find((x) => max / x <= 5) ?? magnitude * 10;
}

export function groupRows(tree: PageTree, fields: PageField[], grouping: Grouping | null): GroupedRows | null {
  const field = fields.find((f) => f.id === grouping?.field_id);
  if (!grouping || !field) return null;
  const { type, config } = field;
  const options = type === "select" || type === "status" ? (config.options ?? []) : null;
  const values = new Map(topRows(tree.rows).map((r) => [r.id, cellValue(r, field, tree.rows)]));
  const numbers = type === "number" ? [...values.values()].filter((v) => typeof v === "number") : [];
  const step = bucketSize(numbers);

  const keyOf = (v: CellValue): string => {
    if (type === "checkbox") return v === true ? "tak" : "nie";
    if (v === null || v === "") return "";
    // In floating point 0.6 / 0.2 is 2.9999999999999996 and 3 × 0.2 is 0.6000000000000001. The step is in the key: a
    // hidden "0–1 000" must not hide "0–20 000" after a large amount is added
    if (type === "number") return `${Math.round(Math.floor(Number(v) / step + 1e-9) * step * 1e6) / 1e6}:${step}`;
    if (type === "date") return String(v).slice(0, 7);
    if (type === "url") return linkDomain(String(v)).toLowerCase();
    if (type === "text") return ([...String(v).trim()][0] ?? "").toLocaleUpperCase("pl");
    return String(v);
  };
  const byKey = new Map<string, TreeNode[]>();
  for (const n of tree.nodes) {
    const k = keyOf(values.get(n.row.id) ?? null);
    const bucket = byKey.get(k);
    if (bucket) bucket.push(n);
    else byKey.set(k, [n]);
  }

  // Groups count all rows, so a filter and search do not change their list
  const counts = new Map<string, number>();
  for (const v of values.values()) counts.set(keyOf(v), (counts.get(keyOf(v)) ?? 0) + 1);
  const defaultKeys =
    options?.map((o) => o.id) ??
    (type === "checkbox"
      ? ["tak", "nie"]
      : type === "rating"
        ? ["1", "2", "3", "4", "5"]
        : [...counts.keys()].filter(Boolean).sort((a, b) => (type === "number" ? parseFloat(a) - parseFloat(b) : a.localeCompare(b, "pl"))));
  if (grouping.dir === "desc") defaultKeys.reverse();
  // Without a value: last in both directions
  if (counts.has("")) defaultKeys.push("");
  const positions = new Map(grouping.order.map((k, i) => [k, i]));
  // A group that did not exist when the order was set goes last, but before the one without a value
  const newPosition = positions.size - (grouping.order.at(-1) === "" ? 1.5 : 0);
  const keys = defaultKeys.sort((a, b) => (positions.get(a) ?? newPosition) - (positions.get(b) ?? newPosition));

  const labelOf = (k: string): string => {
    if (!k) return `${field.name}: brak`;
    if (options) return options.find((o) => o.id === k)!.label;
    if (type === "checkbox") return k === "tak" ? "Zaznaczone" : "Niezaznaczone";
    if (type === "rating") return "★".repeat(Number(k));
    if (type === "date") return `${MONTHS[Number(k.slice(5)) - 1]} ${k.slice(0, 4)}`;
    if (type !== "number") return k;
    const format = config.number_format ?? "plain";
    const from = parseFloat(k);
    // Percentages usually end at 100: the last group is then "100%" alone instead of "100–120%"
    return format === "percent" && from === 100 && numbers.every((n) => n <= 100) ? "100%" : `${formatNumber(from)}–${formatNumber(from + step, format)}`;
  };
  const groups = keys.map((key): RowGroup => {
    const nodes = byKey.get(key) ?? [];
    return {
      key,
      label: labelOf(key),
      option: (key && options?.find((o) => o.id === key)) || null,
      nodes,
      total: counts.get(key) ?? 0,
      shown: !grouping.hidden.includes(key) && (!grouping.hide_empty || nodes.length > 0),
      open: !grouping.collapsed.includes(key),
      value: type === "checkbox" ? key === "tak" : !key ? null : type === "rating" ? Number(key) : type === "date" ? `${key}-01` : key,
    };
  });
  const nodes = groups.flatMap((g) => (g.shown && g.open ? g.nodes : []));
  return {
    field,
    groups,
    keyOf: (row) => keyOf(cellValue(row, field, tree.rows)),
    canAdd: type !== "text" && type !== "number",
    tree: { ...tree, nodes, order: nodes.flatMap((n) => [n.row.id, ...(n.open ? n.children.map((k) => k.id) : [])]) },
  };
}

// An empty group hidden by the setting shows up alone, and the other empty ones stay hidden. Groups emptied only by a
// filter are left out: their rows should return once it is cleared.
export function toggleGroup(grouping: Grouping, groups: RowGroup[], key: string): Grouping {
  const g = groups.find((x) => x.key === key);
  if (!g) return grouping;
  if (g.shown) return { ...grouping, hidden: [...grouping.hidden, key] };
  if (!grouping.hide_empty || g.nodes.length > 0) return { ...grouping, hidden: grouping.hidden.filter((k) => k !== key) };
  const emptyKeys = groups.filter((x) => x.total === 0 && x.key !== key).map((x) => x.key);
  return { ...grouping, hide_empty: false, hidden: [...new Set([...grouping.hidden.filter((k) => k !== key), ...emptyKeys])] };
}
