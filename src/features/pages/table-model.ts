import type { DocBlock } from "./doc-model";

// A table row; these fields are enough for Subscriptions and CSV
export type TableRow = {
  id: string;
  values: Record<string, unknown>;
  position: number;
  deletedAt: string | null;
  // page_rows.updated_at; missing in rows created on the client
  updatedAt?: string | null;
};

export type PageRow = TableRow & {
  // null = a top-level row
  parentId: string | null;
  // save_row_body rejects a save with an old version
  body: DocBlock[];
  bodyVersion: number;
  icon: string;
};

export type SortKey = { field_id: string; dir: "asc" | "desc" };

export type FilterCond = {
  field_id: string;
  op:
    | "checked"
    | "unchecked"
    | "in"
    | "gte"
    | "lte"
    | "contains"
    | "not_contains"
    | "equals"
    | "before"
    | "after"
    | "empty"
    | "not_empty"
    // A date from today to today + N days (value: the number of days)
    | "within_days"
    | "this_year"
    // An option outside the value list
    | "not_in"
    // Text other than value (ignoring case); empty ones are rejected
    | "not_equals";
  value?: unknown;
};

// RowGroup (group-model) describes the group keys
export type Grouping = {
  field_id: string;
  dir: "asc" | "desc";
  // An order set by hand; empty = by `dir`
  order: string[];
  hidden: string[];
  collapsed: string[];
  hide_empty: boolean;
};

export type ViewLayout = "table" | "board" | "cards" | "list" | "calendar";

// Every view has its own layout, filter, sorting and hidden columns
export type TableView = {
  id: string;
  name: string;
  // Empty = the layout icon
  icon: string;
  layout: ViewLayout;
  filters: FilterCond[];
  sort: SortKey[];
  hidden_field_ids: string[];
  // The column of the board and calendar; null = the first suitable one
  group_by: string | null;
  date_field: string | null;
  // The database name above the tabs is hidden in this view; the name itself stays stored
  hide_title: boolean;
  // Only in the table layout; the board groups by `group_by`
  grouping: Grouping | null;
};
export type ViewState = Omit<TableView, "id" | "name" | "icon">;

// Database settings on screen: the state of the open view spread on top, next to all the views. Change them through
// applySettings (page-model), because only it keeps the two in step.
export type TableSettings = ViewState & {
  views: TableView[];
  active_view_id: string;
  // Column widths in px; a missing entry = the default
  column_widths: Record<string, number>;
};
// As stored in the database (content.settings). Without `version` it is a record from before 16.12.2026, read by
// readSettings.
export type StoredSettings = Pick<TableSettings, "views" | "active_view_id" | "column_widths"> & { version: 2 };

// The settings templates build: the old format with one view
export type StoredTableSettings = {
  sort: SortKey[];
  filters: FilterCond[];
  hidden_field_ids: string[];
  column_summaries: Record<string, unknown>;
  pinned_cards: unknown[];
  column_widths: Record<string, number>;
};

// Text for comparisons: lower case without Polish diacritics ("ł" does not decompose in NFD)
export function foldText(t: string): string {
  return t.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/ł/g, "l");
}
