// State of one database, for the web and the phone app. Every change shows at once, saves run in order, and one toast at
// a time offers undo. The screen shows what the database confirmed (`base`) with the queued changes (`changes`) on top:
// a failed save removes only its own change, and new server data does not lose unsaved ones.
import type * as pageActions from "./actions";
import type * as docActions from "./doc-actions";
import { refTracker, stamp, type DocBlock } from "./doc-model";
import type { LoadedDatabase } from "./load-page";
import type { RowMove } from "./row-move";
import { SAVE_ERROR, TOO_MANY_OPTIONS, TOO_MANY_ROWS } from "./messages";
import {
  applySettings,
  byPosition,
  childrenLabel,
  childrenOf,
  endSeason,
  fieldFromDraft,
  mapViews,
  MAX_OPTIONS,
  MAX_WIDTH,
  MIN_WIDTH,
  movedOrder,
  newRowValues,
  nextEpisode,
  optionColor,
  planColumnChange,
  readSettings,
  rowsLabel,
  rowTitle,
  settingsAfterChange,
  storedSettings,
  titleField,
  topRows,
  typeLabel,
  type CellValue,
  type ColumnDraft,
  type FieldOption,
  type ImportPlan,
  type PageField,
  type PageRow,
  type StoredSettings,
  type TableSettings,
} from "./page-model";

export type DatabaseServer = Pick<
  typeof pageActions,
  | "addColumn"
  | "addOption"
  | "copyRows"
  | "deleteColumn"
  | "deletePageRows"
  | "importRows"
  | "insertRow"
  | "movePageRows"
  | "purgePageRows"
  | "reorderFields"
  | "restoreColumn"
  | "restorePageRows"
  | "saveColumn"
  | "saveRowBody"
  | "saveTableSettings"
  | "setRowValues"
> &
  Pick<typeof docActions, "fillDatabase" | "setDatabase" | "setRowIcon">;
export type DatabaseHost = {
  // A call without an answer from the server has to throw
  server: DatabaseServer;
  // limit: opens the plan limit dialog, false when the failure was not about a limit
  notices: { show(id: string, message: string, onUndo?: () => void): void; dismiss(id: string): void; error(message: string): void; limit?(result: { ok: boolean } | null): boolean };
  // Fetches data from the server
  refresh(): void;
  whenOnline(): Promise<unknown>;
  // A body that lost to another device gives way to the saved one. Otherwise it stays as a draft until a reload.
  dropsLostBodies?: boolean;
};

type State = Pick<LoadedDatabase, "title" | "fresh"> & { fields: PageField[]; rows: PageRow[]; settings: TableSettings };

export type DatabaseStart = { title: string; settings: StoredSettings; fields: PageField[]; rows: { id: string; parentId: string | null; position: number; values: Record<string, CellValue> }[]; toast: string };

// What the server takes: the values of a row in the order of the columns
export function fillInput({ title, settings, fields, rows }: Omit<DatabaseStart, "toast">) {
  const columns = fields.map((f) => f.id);
  return { title, settings, fields, columns, rows: rows.map(({ id, parentId, position, values }) => ({ id, parentId, position, cells: columns.map((c) => values[c] ?? null) })) };
}

// Functions returning Promise<boolean>: true = saved, false = not (the message was already shown). There is no need to
// wait for them.
export type DatabaseStore = State & {
  id: string;
  // `fields` are in order and include hidden ones; `rows` are live rows and children in order
  today: string;

  setDatabase(patch: Partial<Pick<State, "title" | "fresh">>): Promise<boolean>;
  // Only for a database without rows
  start(input: DatabaseStart): Promise<boolean>;
  // One cell, no toast; null clears it. Pass text from a field through parseCell first.
  setCell(rowId: string, fieldId: string, value: CellValue): Promise<boolean>;
  setCells(ids: string[], fieldId: string, value: CellValue, toast: string): Promise<boolean>;
  createOption(fieldId: string, label: string, rowIds: string[]): Promise<boolean>;
  setIcon(rowId: string, icon: string): Promise<boolean>;
  // A new row or child at the end. The name may be empty; `values` win over the defaults. The id works at once. saved =
  // false after a failed save: the row is gone, so the field can give the typed name back
  addRow(row?: { name?: string; parentId?: string | null; values?: Record<string, CellValue> }): { id: string; saved: Promise<boolean> };
  deleteRows(ids: string[]): Promise<boolean>;
  duplicate(ids: string[]): Promise<boolean>;
  // Takes a ready plan (planMove)
  moveRows(move: RowMove): Promise<boolean>;
  // Check draftErrors first. `message`: another notice, then without undo.
  addField(draft: ColumnDraft, message?: string): Promise<boolean>;
  // Saves the column popover together with a change of type and values; check draftErrors first
  saveField(id: string, draft: ColumnDraft): Promise<boolean>;
  // The name column cannot be deleted
  deleteField(id: string): Promise<boolean>;
  // Moves a column to place `to` among the visible ones (0 = first)
  moveField(id: string, to: number): Promise<boolean>;
  // Width in px (72–640); null = default
  setWidth(id: string, px: number | null): void;
  // Filters, sorting, hidden columns, layout and views (see applySettings, addView… in page-model). With `undoToast` it
  // shows a toast with undo. Without it the save comes a moment after the last change, so it can be called on every
  // character.
  setSettings(patch: Partial<TableSettings>, undoToast?: string): void;
  // The whole body of a row; saved 600 ms after the last change
  setBody(rowId: string, doc: DocBlock[]): void;
  // Saves the body now: when the panel closes or the row changes. Hiding the tab and leaving the page call it on their
  // own.
  flushBody(): void;
  // Takes a plan computed once, on click (importPlan)
  importRows(plan: ImportPlan): Promise<boolean>;
  episode(rowId: string, which: "next" | "season"): Promise<boolean>;
};
type Actions = Omit<DatabaseStore, keyof State | "today" | "id">;

type Result = { ok: true } | { ok: false; message: string; code?: string };
type Change = (s: State) => State;
// What a save changes: undo disappears once a later change touches the same thing
type Kind = "title" | "cells" | "rows" | "fields" | "settings" | "body";

const BODY_DELAY = 600;
const SETTINGS_DELAY = 400;
// Server data may have left the database just before our save and arrived after it, so changes confirmed a moment ago
// are applied once more
const FRESH_MS = 5000;

// One notice at a time. The id is different every time, because sonner loses a notice shown under one that is just
// closing.
let toastNumber = 0;
let activeToast: { id: string; conflicts: Kind[]; ids?: string[]; dismiss: () => void } | null = null;
// A later change touched what undo would revert. Without row ids on either side the kind alone decides.
function expireUndo(kind: Kind, ids?: string[]) {
  if (!activeToast?.conflicts.includes(kind)) return;
  if (activeToast.ids && ids && !ids.some((id) => activeToast!.ids!.includes(id))) return;
  activeToast.dismiss();
  activeToast = null;
}

const inOrder = (fields: PageField[]) => [...fields].sort((a, b) => a.position - b.position);
const withValues = (r: PageRow, values: Record<string, CellValue | undefined>): PageRow => {
  const next = { ...r.values };
  for (const [k, v] of Object.entries(values)) {
    if (v === null || v === undefined) delete next[k];
    else next[k] = v;
  }
  return { ...r, values: next };
};
// Changes are sometimes applied twice (to data that already has them), so each one has to tolerate that
const setValues =
  (values: Record<string, Record<string, CellValue | undefined>>): Change =>
  (s) => ({ ...s, rows: s.rows.map((r) => (values[r.id] ? withValues(r, values[r.id]) : r)) });
// New rows at the given places; the old ones from there on shift the same way as in insert_page_rows
const insert =
  (added: PageRow[], shift = false): Change =>
  (s) => {
    const present = new Set(s.rows.map((r) => r.id));
    const missing = added.filter((r) => !present.has(r.id));
    if (!missing.length) return s;
    const slots = shift ? added.map((r) => r.position).sort((a, b) => a - b).map((p, i) => p - i) : [];
    const shifted = slots.length ? s.rows.map((r) => ({ ...r, position: r.position + slots.filter((m) => m <= r.position).length })) : s.rows;
    return { ...s, rows: [...shifted, ...missing].sort(byPosition) };
  };
const removeRows =
  (ids: Iterable<string>): Change =>
  (s) => {
    const removedIds = new Set(ids);
    return { ...s, rows: s.rows.filter((r) => !removedIds.has(r.id) && !(r.parentId && removedIds.has(r.parentId))) };
  };
type Places = Pick<RowMove, "positions" | "parents" | "values">;
const placeRows =
  ({ positions, parents, values }: Places): Change =>
  (s) => ({
    ...s,
    rows: setValues(values)(s)
      .rows.map((r) => (r.id in positions || r.id in parents ? { ...r, position: positions[r.id] ?? r.position, parentId: r.id in parents ? parents[r.id] : r.parentId } : r))
      .sort(byPosition),
  });
// Same as delete_field: the column leaves the table, the rows and the current settings
const withoutColumn =
  (id: string): Change =>
  (s) => ({
    ...s,
    fields: s.fields.filter((f) => f.id !== id),
    rows: s.rows.map((r) => (id in r.values ? withValues(r, { [id]: null }) : r)),
    settings: mapViews(s.settings, (v) => ({
      ...v,
      sort: v.sort.filter((k) => k.field_id !== id),
      filters: v.filters.filter((c) => c.field_id !== id),
      hidden_field_ids: v.hidden_field_ids.filter((x) => x !== id),
      group_by: v.group_by === id ? null : v.group_by,
      date_field: v.date_field === id ? null : v.date_field,
      grouping: v.grouping?.field_id === id ? null : v.grouping,
    })),
  });
const withColumn =
  (id: string, before: State): Change =>
  (s) => {
    const previous = new Map(before.rows.map((r) => [r.id, r.values[id] as CellValue | undefined]));
    return {
      ...s,
      fields: inOrder([...s.fields.filter((f) => f.id !== id), ...before.fields.filter((f) => f.id === id)]),
      rows: s.rows.map((r) => (previous.has(r.id) ? withValues(r, { [id]: previous.get(r.id) }) : r)),
      settings: before.settings,
    };
  };

function fromData(data: LoadedDatabase): State {
  const fields = inOrder(data.fields);
  return { title: data.title, fresh: data.fresh, fields, rows: [...data.rows].sort(byPosition), settings: readSettings(data.settings, fields) };
}

// The import without its assigned ids: the same file added again gets the same fingerprint
function importFingerprint(plan: ImportPlan): string {
  const assigned = [...plan.rows, ...plan.newFields, ...plan.newFields.flatMap((f) => f.config.options ?? []), ...Object.values(plan.newOptions).flat()];
  const numbers = new Map(assigned.map((x, i) => [x.id, i]));
  return JSON.stringify(plan).replace(/[0-9a-f-]{36}/g, (id) => (numbers.has(id) ? `#${numbers.get(id)}` : id));
}

// State and saves only, without React. `ready`: a database still being created
// saves changes once it exists (false = it was not created).
export function createDatabaseEngine(data: LoadedDatabase, today: string, { server, notices, refresh, whenOnline, dropsLostBodies }: DatabaseHost, ready: Promise<boolean> = Promise.resolve(true)) {
  const blockId = data.id;

  let source = data;
  let base = fromData(data);
  let changes: Change[] = [];
  let confirmed: { at: number; change: Change }[] = [];
  let state: State = base;
  const listeners = new Set<() => void>();

  let queue: Promise<unknown> = ready;
  let queuedCount = 0;
  let bodyLimitShown = false;
  // Something was saved that other screens do not know about: they refresh after leaving. `urgent` = at once (page
  // name, mismatch with the database).
  let dirty = false;
  let urgent = false;
  let offline = false;
  let waitingForNetwork = false;

  // Bodies not sent yet, and the version that lost to another tab: later saves must lose too until a refresh
  const drafts = new Map<string, DocBlock[]>();
  let sending: { id: string; blocks: DocBlock[] }[] = [];
  const trackers = new Map<string, ReturnType<typeof refTracker>>();
  const staleVersions = new Map<string, number>();
  // Sent without a response, so possibly saved. A body is sent again before the next one (the database recognizes the
  // same content), and a row or import added again gets the same ids. Fresh server data shows what really happened, so
  // added rows and imports are then forgotten.
  const uncertainBodies = new Map<string, { blocks: DocBlock[]; version: number }>();
  const uncertainRows = new Map<string, string>();
  let uncertainImport: { fingerprint: string; plan: ImportPlan } | null = null;
  let bodyTimer: ReturnType<typeof setTimeout> | undefined;
  let settingsDraft: StoredSettings | null = null;
  let settingsTimer: ReturnType<typeof setTimeout> | undefined;

  function recompute() {
    let s = changes.reduce((a, change) => change(a), base);
    if (settingsDraft) s = applyStored(settingsDraft)(s);
    if (drafts.size) s = { ...s, rows: s.rows.map((r) => (drafts.has(r.id) ? { ...r, body: drafts.get(r.id)! } : r)) };
    state = s;
    listeners.forEach((f) => f());
  }

  function confirm(change: Change) {
    base = change(base);
    confirmed = [...confirmed.filter((p) => p.at > Date.now() - FRESH_MS), { at: Date.now(), change }];
    dirty = true;
  }
  function refreshData() {
    dirty = urgent = false;
    if (!offline) refresh();
    else if (!waitingForNetwork) {
      waitingForNetwork = true;
      void whenOnline().then(() => {
        waitingForNetwork = false;
        refresh();
      });
    }
  }

  function run<W extends Result>(o: {
    kind: Kind;
    // Rows affected by the change and its undo; missing = all
    ids?: string[];
    change: Change;
    action: () => Promise<W>;
    message?: string;
    // Undo gets the save result and the state just before it. Conflicts: later changes that make undo disappear.
    undo?: (result: W & { ok: true }, before: State) => void;
    conflicts?: Kind[];
    // Replaces `change` after a successful save
    onSaved?: (result: W & { ok: true }) => Change;
    onFailed?: (result: { message: string; code?: string }, uncertain: boolean) => void;
    urgent?: boolean;
  }): Promise<boolean> {
    if (settingsDraft) saveSettings();
    const id = `database-${++toastNumber}`;
    const notice = o.message === undefined ? null : { id, conflicts: o.conflicts ?? [], ids: o.ids, dismiss: () => notices.dismiss(id) };
    if (notice) {
      activeToast?.dismiss();
      activeToast = notice;
    } else expireUndo(o.kind, o.ids);

    changes = [...changes, o.change];
    recompute();
    queuedCount += 1;
    const saved = queue.then(async () => {
      const result = await o.action().catch(() => null);
      queuedCount -= 1;
      offline = result === null;
      const before = base;
      changes = changes.filter((change) => change !== o.change);
      if (result?.ok) {
        const succeeded = result as W & { ok: true };
        confirm(o.onSaved?.(succeeded) ?? o.change);
        if (o.kind === "body") bodyLimitShown = false;
        urgent ||= o.urgent === true;
        // When the next action has already started, it shows its own notice
        if (notice && activeToast === notice) {
          const { undo } = o;
          const onClick = () => {
            if (activeToast !== notice) return;
            activeToast = null;
            undo?.(succeeded, before);
          };
          notices.show(id, o.message!, undo && onClick);
        }
      } else {
        const error = (result ?? { message: SAVE_ERROR }) as { message: string; code?: string };
        if (activeToast === notice) activeToast = null;
        // Without a server response, or with the general error (the server may not have got the database response), it
        // is unknown whether this was saved
        const uncertain = error.message === SAVE_ERROR;
        urgent ||= uncertain || error.code === "stale";
        o.onFailed?.(error, uncertain);
        // A row body retries on every edit, so its dialog opens once and must not interrupt typing again
        if ((o.kind === "body" && bodyLimitShown) || !notices.limit?.(result)) notices.error(error.message);
        else if (o.kind === "body") bodyLimitShown = true;
      }
      recompute();
      if (queuedCount === 0 && urgent) refreshData();
      return result?.ok === true;
    });
    queue = saved;
    return saved;
  }

  function saveSettings() {
    clearTimeout(settingsTimer);
    const draft = settingsDraft;
    settingsDraft = null;
    if (draft) void run({ kind: "settings", change: applyStored(draft), action: () => server.saveTableSettings(blockId, draft) });
  }
  function applyStored({ views, active_view_id, column_widths }: StoredSettings): Change {
    return (s) => ({ ...s, settings: applySettings(s.settings, { views, active_view_id, column_widths }) });
  }

  // Undo reverts only the cells nobody has changed since
  function writeCells(values: Record<string, Record<string, CellValue>>, message?: string): Promise<boolean> {
    return run({
      kind: "cells",
      ids: Object.keys(values),
      change: setValues(values),
      action: () => server.setRowValues(blockId, values),
      message,
      conflicts: ["fields"],
      undo: (_, before) => {
        const previous: Record<string, Record<string, CellValue>> = {};
        for (const r of before.rows) {
          const now = state.rows.find((x) => x.id === r.id);
          const changed = Object.entries(values[r.id] ?? {}).filter(([f, v]) => now && (now.values[f] ?? null) === v);
          if (changed.length) previous[r.id] = Object.fromEntries(changed.map(([f]) => [f, (r.values[f] ?? null) as CellValue]));
        }
        if (Object.keys(previous).length) void writeCells(previous);
      },
    });
  }

  function flushBody() {
    clearTimeout(bodyTimer);
    if (settingsDraft) saveSettings();
    for (const [id, blocks] of [...drafts]) {
      drafts.delete(id);
      if (!state.rows.some((r) => r.id === id)) continue;
      const batch = { id, blocks };
      sending = [...sending, batch];
      let version = 0;
      const withBody = (patch: Partial<PageRow>, when: (r: PageRow) => boolean): Change => (s) => ({ ...s, rows: s.rows.map((r) => (r.id === id && when(r) ? { ...r, ...patch } : r)) });
      const { removed, restored } = trackers.get(id)!(blocks);
      const savedBody = (body: DocBlock[], bodyVersion: number) => withBody({ body, bodyVersion }, (r) => r.bodyVersion <= bodyVersion);
      void run({
        kind: "body",
        ids: [id],
        change: withBody({ body: blocks }, () => true),
        action: async () => {
          const uncertain = uncertainBodies.get(id);
          if (uncertain) {
            version = uncertain.version;
            const p = await server.saveRowBody(id, uncertain.blocks, version, [], []);
            uncertainBodies.delete(id);
            if (p.ok) confirm(savedBody(uncertain.blocks, p.version));
            else if (p.code) return p;
          }
          // The version is read only now: an earlier save in the queue may have raised it
          version = staleVersions.get(id) ?? base.rows.find((r) => r.id === id)?.bodyVersion ?? 0;
          uncertainBodies.set(id, { blocks, version });
          const result = await server.saveRowBody(id, blocks, version, removed, restored);
          // An error without a code does not tell either whether the database managed to save
          if (result.ok || result.code) uncertainBodies.delete(id);
          return result;
        },
        onSaved: (result) => {
          sending = sending.filter((x) => x !== batch);
          return savedBody(blocks, result.version);
        },
        onFailed: ({ code }) => {
          sending = sending.filter((x) => x !== batch);
          if (code === "conflict" && dropsLostBodies) {
            drafts.delete(id);
            trackers.delete(id);
            urgent = true;
            return;
          }
          if (code === "conflict") staleVersions.set(id, version);
          // The text stays on screen and is saved again with the next change or on leaving
          if (!drafts.has(id) && !sending.some((x) => x.id === id)) drafts.set(id, blocks);
        },
      });
    }
  }

  const actions: Actions = {
    setDatabase: (patch) => run({ kind: "title", change: (s) => ({ ...s, ...patch }), action: () => server.setDatabase(blockId, patch) }),
    start({ title, settings, fields, rows, toast: message }) {
      const newRows = rows.map((r): PageRow => ({ ...r, deletedAt: null, body: [], bodyVersion: 0, icon: "" }));
      return run({
        kind: "fields",
        change: () => ({ title, fresh: false, fields: inOrder(fields), rows: [...newRows].sort(byPosition), settings: readSettings(settings, fields) }),
        action: () => server.fillDatabase(blockId, fillInput({ title, settings, fields, rows })),
        message,
      });
    },

    setCell(rowId, fieldId, value) {
      const r = state.rows.find((x) => x.id === rowId);
      if (!r || (r.values[fieldId] ?? null) === value) return Promise.resolve(true);
      return writeCells({ [rowId]: { [fieldId]: value } });
    },
    setCells(ids, fieldId, value, message) {
      if (ids.length > 500) return tooMany();
      return ids.length ? writeCells(Object.fromEntries(ids.map((id) => [id, { [fieldId]: value }])), message) : Promise.resolve(true);
    },
    createOption(fieldId, label, rowIds) {
      const field = state.fields.find((f) => f.id === fieldId);
      const trimmed = label.trim().slice(0, 60);
      const options = field?.config.options ?? [];
      if (!field || !trimmed) return Promise.resolve(false);
      if (options.length >= MAX_OPTIONS) {
        notices.error(TOO_MANY_OPTIONS);
        return Promise.resolve(false);
      }
      const isStatus = field.type === "status";
      const added: FieldOption = { id: crypto.randomUUID(), label: trimmed, color: optionColor(isStatus ? "status" : "select", options.length) };
      const withOption = (option: FieldOption): Change => (s) =>
        setValues(Object.fromEntries(rowIds.map((id) => [id, { [fieldId]: option.id }])))({
          ...s,
          fields: s.fields.map((f) => (f.id === fieldId && !f.config.options?.some((o) => o.id === option.id) ? { ...f, config: { ...f.config, options: [...(f.config.options ?? []), option] } } : f)),
        });
      return run({
        kind: "fields",
        change: withOption(added),
        action: () => server.addOption(fieldId, added, rowIds),
        // An option with this name may already exist from another tab: the rows then have that one
        onSaved: (result) => withOption(result.option),
        message: `Dodano ${isStatus ? "status" : "opcję"} „${trimmed}” do kolumny „${field.name}”`,
      });
    },

    setIcon(rowId, icon) {
      const before = state.rows.find((r) => r.id === rowId);
      if (!before || before.icon === icon) return Promise.resolve(true);
      const withIcon = (i: string): Change => (s) => ({ ...s, rows: s.rows.map((r) => (r.id === rowId ? { ...r, icon: i } : r)) });
      return run({
        kind: "cells",
        ids: [rowId],
        change: withIcon(icon),
        action: () => server.setRowIcon(rowId, icon),
        ...(!icon && {
          message: `Usunięto ikonę: ${rowTitle(before, state.fields)}`,
          undo: () => void run({ kind: "cells", ids: [rowId], change: withIcon(before.icon), action: () => server.setRowIcon(rowId, before.icon) }),
        }),
      });
    },

    addRow({ name = "", parentId = null, values: given = {} } = {}) {
      const titleColumn = titleField(state.fields);
      const trimmed = name.trim();
      // A retry after a lost response keeps the id; a row without a name is new every time
      const key = trimmed && `${parentId ?? ""}|${trimmed.toLowerCase()}`;
      const id = (key && uncertainRows.get(key)) || crypto.randomUUID();
      uncertainRows.delete(key);
      const values = { ...newRowValues(state.fields, today), ...given, ...(titleColumn && trimmed && { [titleColumn.id]: trimmed }) };
      const position = state.rows.reduce((m, r) => Math.max(m, r.position), -1) + 1;
      const saved = run({
        kind: "rows",
        change: insert([{ id, parentId, values, position, deletedAt: null, body: [], bodyVersion: 0, icon: "" }]),
        ids: parentId ? [id, parentId] : [id],
        action: () => server.insertRow(blockId, { id, parentId, values }),
        onFailed: (_, uncertain) => void (uncertain && key && uncertainRows.set(key, id)),
      });
      if (state.fresh) void actions.setDatabase({ fresh: false });
      return { id, saved };
    },
    deleteRows(ids) {
      if (ids.length > 500) return tooMany();
      flushBody();
      // A child selected together with its parent goes with the parent
      const topLevel = state.rows.filter((r) => ids.includes(r.id) && !(r.parentId && ids.includes(r.parentId)));
      if (!topLevel.length) return Promise.resolve(true);
      const topIds = topLevel.map((r) => r.id);
      const childCount = topLevel.reduce((n, r) => n + childrenOf(r.id, state.rows).length, 0);
      const singleText = topLevel.length === 1 ? `Usunięto „${rowTitle(topLevel[0], state.fields)}”${childCount ? ` i ${childrenLabel(childCount)}` : ""}, jest w Koszu` : null;
      return run({
        kind: "rows",
        change: removeRows(topIds),
        action: () => server.deletePageRows(topIds),
        message: singleText ?? `Usunięto ${rowsLabel(topLevel.length + childCount)}, znajdziesz w Koszu`,
        undo: (_, before) => {
          const deleted = before.rows.filter((r) => topIds.includes(r.id) || (r.parentId && topIds.includes(r.parentId)));
          void run({ kind: "rows", change: insert(deleted), action: () => server.restorePageRows(topIds) });
        },
      });
    },
    duplicate(ids) {
      if (ids.length > 500) return tooMany();
      flushBody();
      const { rows, fields } = state;
      const titleColumn = titleField(fields);
      const sources = rows.filter((r) => ids.includes(r.id) && !(r.parentId && ids.includes(r.parentId)));
      if (!titleColumn || !sources.length) return Promise.resolve(true);
      const pairs: { source: PageRow; copy: PageRow; title?: string }[] = [];
      for (const source of sources) {
        const addCopy = (r: PageRow, parentId: string | null, title?: string) => {
          const id = crypto.randomUUID();
          const values = title === undefined ? r.values : { ...r.values, [titleColumn.id]: title };
          pairs.push({ source: r, title, copy: { ...r, id, parentId, values, position: source.position + 1 + pairs.length, bodyVersion: 0 } });
          return id;
        };
        const id = addCopy(source, source.parentId, source.values[titleColumn.id] ? `${rowTitle(source, fields)} (kopia)` : undefined);
        for (const child of childrenOf(source.id, rows)) addCopy(child, id);
      }
      const copied = pairs.map((pair) => pair.copy);
      return run({
        kind: "rows",
        ids: copied.map((r) => r.id),
        conflicts: ["cells", "body", "rows"],
        change: insert(copied, true),
        action: () => server.copyRows(blockId, pairs.map(({ source, copy, title }) => ({ from: source.id, id: copy.id, parentId: copy.parentId, position: copy.position, title }))),
        // Databases from the body got new ids in the copy
        onSaved: ({ bodies }) => (s) => ({ ...insert(copied, true)(s), rows: insert(copied, true)(s).rows.map((r) => (bodies[r.id] ? { ...r, body: bodies[r.id] } : r)) }),
        message: `Zduplikowano ${rowsLabel(copied.length)}`,
        undo: () => {
          const copyIds = copied.map((r) => r.id);
          void run({ kind: "rows", change: removeRows(copyIds), action: () => server.purgePageRows(blockId, copyIds) });
        },
      });
    },

    moveRows({ ids, positions, parents, values, unsort, toast: message }) {
      if (ids.length > 500) return tooMany();
      const { rows, settings } = state;
      const target = Object.values(parents).find((id) => id !== null);
      const oldSettings = unsort ? storedSettings(settings) : null;
      const newSettings = unsort ? storedSettings(applySettings(settings, { sort: [] })) : null;
      const save = (places: Places, stored: StoredSettings | null, extra: { message?: string; conflicts?: Kind[]; undo?: () => void } = {}) =>
        run({
          kind: "rows",
          ids: target ? [...ids, target] : ids,
          change: (s) => (stored ? applyStored(stored) : (x: State) => x)(placeRows(places)(s)),
          action: () => server.movePageRows(blockId, { ...places, settings: stored }),
          ...extra,
        });
      return save({ positions, parents, values }, newSettings, {
        message,
        conflicts: ["rows", "fields", ...(unsort ? (["settings"] as const) : [])],
        undo: () => {
          const old = new Map(rows.map((r) => [r.id, r]));
          // A cell changed since then stays
          const unchanged = Object.entries(values).filter(([id, v]) => {
            const now = state.rows.find((r) => r.id === id);
            return now && Object.entries(v).every(([f, x]) => (now.values[f] ?? null) === x);
          });
          void save(
            {
              positions: Object.fromEntries(Object.keys(positions).map((id) => [id, old.get(id)!.position])),
              parents: Object.fromEntries(Object.keys(parents).map((id) => [id, old.get(id)!.parentId])),
              values: Object.fromEntries(unchanged.map(([id, v]) => [id, Object.fromEntries(Object.keys(v).map((f) => [f, (old.get(id)!.values[f] ?? null) as CellValue]))])),
            },
            oldSettings,
          );
        },
      });
    },

    addField(draft, message) {
      const field = fieldFromDraft(draft, crypto.randomUUID(), state.fields.reduce((m, f) => Math.max(m, f.position), -1) + 1);
      const firstOption = field.type === "status" ? field.config.options?.[0]?.id : undefined;
      const note = field.config.show_in_calendar ? " · daty widać w Kalendarzu" : "";
      return run({
        kind: "fields",
        change: (s) =>
          s.fields.some((f) => f.id === field.id) ? s : { ...s, fields: inOrder([...s.fields, field]), rows: firstOption ? s.rows.map((r) => withValues(r, { [field.id]: firstOption })) : s.rows },
        action: () => server.addColumn(blockId, field.id, draft, field.position),
        message: message ?? `Dodano kolumnę „${field.name}” (${typeLabel(field.type).toLowerCase()})${note}`,
        // Values typed into it would disappear together with the column
        conflicts: ["fields", "cells"],
        ...(!message && { undo: () => void run({ kind: "fields", change: withoutColumn(field.id), action: () => server.deleteColumn(blockId, field.id) }) }),
      });
    },
    saveField(id, draft) {
      const oldField = state.fields.find((f) => f.id === id);
      if (!oldField) return Promise.resolve(false);
      const inCalendar = [oldField, planColumnChange(oldField, draft, []).field].map((f) => f.type === "date" && f.config.show_in_calendar === true);
      const note = inCalendar[0] === inCalendar[1] ? "" : inCalendar[1] ? " · daty widać w Kalendarzu" : " · daty zniknęły z Kalendarza";
      return run({
        kind: "fields",
        change: (s) => {
          const f = s.fields.find((x) => x.id === id);
          if (!f) return s;
          const plan = planColumnChange(f, draft, s.rows);
          return {
            ...s,
            fields: s.fields.map((x) => (x.id === id ? plan.field : x)),
            rows: s.rows.map((r) => (r.id in plan.values ? withValues(r, { [id]: plan.values[r.id] }) : r)),
            settings: settingsAfterChange(s.settings, f, plan.field) ?? s.settings,
          };
        },
        action: () => server.saveColumn(blockId, id, draft),
        message: `Zapisano kolumnę „${draft.name.trim()}”${note}`,
        conflicts: ["cells", "fields", "settings", "rows"],
        undo: ({ undo }, before) => void run({ kind: "fields", change: withColumn(id, before), action: () => server.restoreColumn(blockId, undo) }),
      });
    },
    deleteField(id) {
      const field = state.fields.find((f) => f.id === id);
      if (!field || field.isTitle) return Promise.resolve(false);
      return run({
        kind: "fields",
        change: withoutColumn(id),
        action: () => server.deleteColumn(blockId, id),
        message: `Usunięto kolumnę „${field.name}”`,
        conflicts: ["fields", "settings"],
        undo: ({ undo }, before) => void run({ kind: "fields", change: withColumn(id, before), action: () => server.restoreColumn(blockId, undo) }),
      });
    },
    moveField(id, to) {
      const order = movedOrder(state.fields, state.settings, id, to);
      if (order.every((x, i) => x === state.fields[i].id)) return Promise.resolve(true);
      return run({
        kind: "fields",
        change: (s) => ({ ...s, fields: inOrder(s.fields.map((f) => (order.includes(f.id) ? { ...f, position: order.indexOf(f.id) } : f))) }),
        action: () => server.reorderFields(blockId, order),
      });
    },
    setWidth(id, px) {
      const rest = { ...state.settings.column_widths };
      delete rest[id];
      actions.setSettings({ column_widths: px === null ? rest : { ...rest, [id]: Math.round(Math.max(MIN_WIDTH, Math.min(MAX_WIDTH, px))) } });
    },
    setSettings(patch, undoToast) {
      const previous = storedSettings(state.settings);
      const next = storedSettings(applySettings(state.settings, patch));
      if (undoToast === undefined) {
        expireUndo("settings");
        settingsDraft = next;
        recompute();
        clearTimeout(settingsTimer);
        settingsTimer = setTimeout(saveSettings, SETTINGS_DELAY);
        return;
      }
      if (settingsDraft) saveSettings();
      void run({
        kind: "settings",
        change: applyStored(next),
        action: () => server.saveTableSettings(blockId, next),
        message: undoToast,
        conflicts: ["fields", "settings"],
        undo: () => void run({ kind: "settings", change: applyStored(previous), action: () => server.saveTableSettings(blockId, previous) }),
      });
    },

    setBody(rowId, blocks) {
      const row = state.rows.find((r) => r.id === rowId);
      if (!row) return;
      expireUndo("body", [rowId]);
      if (!trackers.has(rowId)) trackers.set(rowId, refTracker(row.body));
      // On every change, not only on save: a database inserted and undone in between must also go to the trash
      trackers.get(rowId)!(blocks);
      drafts.set(rowId, blocks);
      recompute();
      clearTimeout(bodyTimer);
      bodyTimer = setTimeout(flushBody, BODY_DELAY);
    },
    flushBody,

    importRows(freshPlan) {
      if (freshPlan.error || !freshPlan.rows.length) return Promise.resolve(false);
      const fingerprint = importFingerprint(freshPlan);
      const plan = uncertainImport?.fingerprint === fingerprint ? uncertainImport.plan : freshPlan;
      uncertainImport = null;
      const newRows = plan.rows.map((r): PageRow => ({ ...r, deletedAt: null, body: [], bodyVersion: 0, icon: "" }));
      const ids = newRows.map((r) => r.id);
      const newOptions = Object.fromEntries(Object.entries(plan.newOptions).map(([k, o]) => [k, o.map((x) => x.id)]));
      const newColumns = plan.newFields.map((f) => f.id);
      const columns = [...state.fields.map((f) => f.id), ...newColumns].filter((id) => plan.rows.some((r) => id in r.values));
      const withOptions = (f: PageField, options = plan.newOptions[f.id]): PageField => {
        const existing = f.config.options ?? [];
        return options ? { ...f, config: { ...f.config, options: [...existing, ...options.filter((o) => !existing.some((x) => x.id === o.id))] } } : f;
      };
      return run({
        kind: "rows",
        change: (s) => insert(newRows)({ ...s, fields: inOrder([...s.fields.map((f) => withOptions(f)), ...plan.newFields.filter((n) => !s.fields.some((f) => f.id === n.id))]) }),
        action: () =>
          server.importRows(blockId, {
            fields: plan.newFields.map(({ id, name, type, config, position }) => ({ id, name, type, config, position })),
            options: plan.newOptions,
            columns,
            rows: plan.rows.map(({ id, parentId, position, values }) => ({ id, parentId, position, cells: columns.map((c) => values[c] ?? null) })),
          }),
        onFailed: (_, uncertain) => void (uncertain && (uncertainImport = { fingerprint, plan })),
        message: `Dodano ${rowsLabel(newRows.length)} z pliku`,
        // New columns and options affect every row
        ids: newColumns.length || Object.keys(newOptions).length ? undefined : ids,
        conflicts: ["fields", "cells", "body", "rows"],
        undo: () =>
          void run({
            kind: "fields",
            change: (s) => {
              const rest = newColumns.reduce((a, id) => withoutColumn(id)(a), removeRows(ids)(s));
              return { ...rest, fields: rest.fields.map((f) => (newOptions[f.id] ? { ...f, config: { ...f.config, options: f.config.options?.filter((o) => !newOptions[f.id].includes(o.id)) } } : f)) };
            },
            action: () => server.purgePageRows(blockId, ids, newColumns, newOptions),
          }),
      });
    },

    episode(rowId, which) {
      const r = topRows(state.rows).find((x) => x.id === rowId);
      const step = r && (which === "next" ? nextEpisode(r, state.fields) : endSeason(r, state.fields));
      return step ? writeCells({ [rowId]: step.values }, step.toast) : Promise.resolve(false);
    },
  };
  function tooMany(): Promise<boolean> {
    notices.error(TOO_MANY_ROWS);
    return Promise.resolve(false);
  }

  // One object per state: useSyncExternalStore compares it with ===
  let snapshot: { state: State; store: DatabaseStore } | null = null;
  return {
    id: blockId,
    actions,
    get(): DatabaseStore {
      if (snapshot?.state !== state) snapshot = { state, store: { ...state, ...actions, id: blockId, today } };
      return snapshot.store;
    },
    subscribe(f: () => void) {
      listeners.add(f);
      return () => void listeners.delete(f);
    },
    // New server data replaces the base, while queued changes and unsent bodies stay on top
    adopt(next: LoadedDatabase, day = today) {
      if (next === source) return;
      today = day;
      source = next;
      uncertainRows.clear();
      uncertainImport = null;
      const oldRows = new Map(base.rows.map((r) => [r.id, r]));
      const freshBase = fromData(next);
      // A body changed in another tab under our unsaved text: the save must be rejected instead of overwriting it
      for (const r of freshBase.rows) {
        const uncertain = uncertainBodies.get(r.id);
        const ours = [...sending.filter((x) => x.id === r.id), ...(uncertain ? [uncertain] : [])];
        const previousRow = oldRows.get(r.id);
        if (!previousRow || (!ours.length && !drafts.has(r.id)) || staleVersions.has(r.id) || r.bodyVersion <= previousRow.bodyVersion) continue;
        if (!ours.some((x) => stamp(x.blocks) === stamp(r.body))) staleVersions.set(r.id, previousRow.bodyVersion);
      }
      confirmed = confirmed.filter((p) => p.at > Date.now() - FRESH_MS);
      base = confirmed.reduce((s, p) => p.change(s), freshBase);
      recompute();
    },
    unsaved: () => queuedCount > 0 || drafts.size > 0 || settingsDraft !== null,
    idle: () => queue,
    // Leaving the page: the last characters get saved, then other screens fetch new data. Returns whether there was
    // anything to save.
    async leave(): Promise<boolean> {
      flushBody();
      await queue;
      const changed = dirty;
      dirty = urgent = false;
      return changed;
    },
  };
}
export type DatabaseEngine = ReturnType<typeof createDatabaseEngine>;
