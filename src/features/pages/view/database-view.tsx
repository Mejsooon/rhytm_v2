"use client";

// One screen may hold several databases, also in the row panel, so everything here is looked up from `root` instead of
// the whole document.
import { useDeferredValue, useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { Search } from "lucide-react";

import type { DatabaseStore } from "../database-store";
import { groupRows } from "../group-model";
import {
  activeLayout,
  addView,
  changeLayout,
  childrenOf,
  neededColumn,
  valuesFromFilters,
  visibleTree,
  type CellValue,
  type TableSettings,
  type ViewLayout,
} from "../page-model";
import { useDatabase, usePageContext, useStableRows } from "../page-context";
import { BoardView } from "./board-view";
import { BulkBar } from "./bulk-bar";
import { CalendarView } from "./calendar-view";
import { CardsView } from "./cards-view";
import { FilterButton, FilterChips } from "./filter-button";
import { ImportDialog } from "./import-dialog";
import { ListView } from "./list-view";
import { NoMatch, PageGrid } from "./page-grid";
import { TOOL } from "./parts";
import { StartBox } from "./start-box";
import { useKeepFocus } from "./use-keep-focus";
import { overlaps, useMarquee } from "./use-marquee";
import { ViewTabs } from "./view-tabs";
import { SortButton, ViewSettings } from "./view-tools";

const EMPTY: ReadonlySet<string> = new Set();

export function DatabaseView({ id }: { id: string }) {
  const { copying } = usePageContext();
  const store = useDatabase(id);
  // A block without an id and a copy without data wait for the server
  if (!id || copying(id)) return <div role="status" aria-busy="true" className="h-24 py-2 text-[14px] leading-5 text-[#6b6b73]">Kopiuję bazę danych…</div>;
  if (!store) return <div className="py-2 text-[14px] leading-5 text-[#6b6b73]">Tej bazy danych nie ma albo jest w Koszu.</div>;
  return <DatabaseContent key={id} full={store} />;
}

function DatabaseContent({ full }: { full: DatabaseStore }) {
  const ctx = usePageContext();
  // Typing a body in the panel changes the rows with every character: everything except card covers then gets the
  // previous ones
  const store = useStableRows(full);
  const { id, fields, rows, settings, today } = store;
  const [query, setQuery] = useState("");
  const [searching, setSearching] = useState(false);
  const [expanded, setExpanded] = useState(EMPTY);
  // The selection belongs to the view it was made in: changing the view clears it
  const [selection, setSelection] = useState({ view: settings.active_view_id, ids: EMPTY });
  const [openPopover, setOpenPopover] = useState<"filter" | "settings" | "import" | null>(null);
  const root = useRef<HTMLElement>(null);
  const searchInput = useRef<HTMLInputElement>(null);
  useKeepFocus(root);
  // cacheComponents keeps a left screen in <Activity>, so popovers are closed on leaving
  useLayoutEffect(() => () => setOpenPopover(null), []);

  const layout = activeLayout(settings, fields);
  // In a large database the typed letters show at once and the result a moment later
  const deferredQuery = useDeferredValue(query);
  const { filters, sort } = settings;
  const tree = useMemo(() => visibleTree(fields, rows, { query: deferredQuery, filters, sort, expanded, today }), [fields, rows, deferredQuery, filters, sort, expanded, today]);
  const { grouping } = settings;
  const grouped = useMemo(() => (layout === "table" ? groupRows(tree, fields, grouping) : null), [layout, tree, fields, grouping]);
  // Rows on screen: with grouping, without hidden and collapsed groups
  const visible = grouped?.tree ?? tree;
  const selected = selection.view === settings.active_view_id ? selection.ids : EMPTY;
  const clear = () => setSelection({ view: "", ids: EMPTY });
  const select = (ids: ReadonlySet<string>) => setSelection({ view: settings.active_view_id, ids });
  // Rows under the rectangle. `places`: every row drawn since the drag started, because a large table takes rows that
  // are far away off the screen
  const marquee = useRef<{ old: ReadonlySet<string>; places: Map<string, { top: number; bottom: number }> } | null>(null);
  useMarquee(root, {
    canStart(target) {
      if (layout !== "table") return null;
      if (root.current?.contains(target) && target.closest("tbody td")) return target.closest("td:first-child button") ? null : "item";
      return target.closest("button, [role=button], article") ? null : "empty";
    },
    onSelect(rect, { from, add }) {
      const el = root.current!;
      const { old, places } = (marquee.current ??= { old: selected, places: new Map() });
      const { top, left, right } = el.getBoundingClientRect();
      for (const tr of el.querySelectorAll<HTMLElement>("[data-row]")) {
        const r = tr.getBoundingClientRect();
        places.set(tr.dataset.row!, { top: r.top - top, bottom: r.bottom - top });
      }
      const editor = el.closest(".dx");
      const otherBlocks = from === "empty" && editor ? [...editor.querySelectorAll(".bn-block-content")].filter((b) => b.closest(".dx") === editor && !b.contains(el)) : [];
      const hits = otherBlocks.some((b) => overlaps(rect, b.getBoundingClientRect()))
        ? []
        : [...places].filter(([, r]) => overlaps(rect, { top: r.top + top, bottom: r.bottom + top, left, right })).map(([rowId]) => rowId);
      const next = new Set(add ? [...old, ...hits] : hits);
      // A parent covers its children
      for (const r of rows) if (r.parentId && next.has(r.parentId)) next.delete(r.id);
      if (next.size !== selected.size || [...next].some((x) => !selected.has(x))) select(next);
      if (hits.length && !el.contains(document.activeElement)) el.focus({ preventScroll: true });
    },
    onCancel: () => marquee.current && select(marquee.current.old),
    onEnd: () => (marquee.current = null),
    onClickEmpty: () => selected.size > 0 && clear(),
  });
  const bodies = useMemo(() => new Map(full.rows.map((r) => [r.id, r.body])), [full.rows]);

  const reportOrder = useEffectEvent((order: readonly string[]) => ctx.reportOrder(id, order));
  useEffect(() => reportOrder(visible.order), [visible.order]);

  // An open child is visible in the table also when its parent was collapsed, and one added in the panel expands its
  // parent
  const top = ctx.panel.at(-1);
  const openRowId = top?.databaseId === id ? top.rowId : null;
  const childCount = openRowId ? childrenOf(openRowId, rows).length : 0;
  const [previousOpen, setPreviousOpen] = useState<{ openRowId: string | null; childCount: number }>({ openRowId: null, childCount: 0 });
  if (previousOpen.openRowId !== openRowId || previousOpen.childCount !== childCount) {
    setPreviousOpen({ openRowId, childCount });
    const toExpand = previousOpen.openRowId !== openRowId ? rows.find((r) => r.id === openRowId)?.parentId : childCount > previousOpen.childCount ? openRowId : null;
    if (toExpand && !expanded.has(toExpand)) setExpanded(new Set(expanded).add(toExpand));
  }

  const openRow = (rowId: string) => ctx.openRow({ databaseId: id, rowId });
  // The row gets the values from the view filter
  const addRow = (draft: { name?: string; values?: Record<string, CellValue> }) => store.addRow({ ...draft, values: { ...valuesFromFilters(filters, fields), ...draft.values } });
  const newRow = (values: Record<string, CellValue> = {}) => ctx.openRow({ databaseId: id, rowId: addRow({ values }).id, focusName: true });

  const hideSearch = () => {
    setQuery("");
    setSearching(false);
  };
  // Another view starts without a search
  const openView = (patch: Partial<TableSettings>) => {
    hideSearch();
    store.setSettings(patch);
  };
  const addNeededColumn = (layout: ViewLayout) => {
    const missing = neededColumn(layout, fields);
    if (missing) void store.addField(missing, `Dodano kolumnę „${missing.name}”, bo ten widok jej potrzebuje`);
  };
  const clearSearchAndFilters = () => {
    setQuery("");
    store.setSettings({ filters: [] });
  };
  const shared = { store, tree, panelRowId: openRowId, onOpen: openRow };

  return (
    <section
      ref={root}
      tabIndex={-1}
      aria-label={`Baza danych: ${store.title || "bez nazwy"}`}
      // Links and selected text must not start a drag in the editor
      onDragStart={(e) => e.preventDefault()}
      onKeyDown={(e) => {
        if (e.key !== "Escape" || e.defaultPrevented || !selected.size) return;
        e.preventDefault();
        clear();
      }}
      // With a block selected the editor hides the cursor and breaks long words; database fields need their own. The
      // editor styles for p, a, td and table are outside the Tailwind layers, hence `!` on table classes and <div>
      // instead of <p>.
      className="min-w-0 text-[14px] leading-5 wrap-normal text-[#18181b] caret-[#18181b] outline-none"
    >
      {!settings.hide_title && <Title store={store} />}
      <div className="flex min-h-[42px] flex-wrap items-center gap-x-2 gap-y-1 py-1.5">
        <ViewTabs
          store={store}
          onOpen={openView}
          onAdd={(layout) => {
            openView(addView(settings, layout));
            addNeededColumn(layout);
          }}
          onSettings={() => setOpenPopover("settings")}
        />
        <div className="ml-auto flex items-center gap-0.5">
          <FilterButton store={store} open={openPopover === "filter"} onOpenChange={(o) => setOpenPopover(o ? "filter" : null)} />
          <SortButton store={store} />
          {searching && (
            <input
              ref={searchInput}
              value={query}
              placeholder="Szukaj"
              aria-label="Szukaj w bazie"
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key !== "Escape") return;
                e.preventDefault();
                e.stopPropagation();
                hideSearch();
              }}
              className="h-[30px] w-[170px] min-w-0 border-0 border-b border-[#3f7350] bg-transparent px-2 text-[14px] text-[#18181b] outline-none placeholder:text-[#6b6b73]"
            />
          )}
          <button
            type="button"
            aria-label="Szukaj"
            title="Szukaj"
            aria-expanded={searching}
            onClick={() => {
              if (searching) return hideSearch();
              flushSync(() => setSearching(true));
              searchInput.current?.focus();
            }}
            className={TOOL}
          >
            <Search aria-hidden="true" className="size-4" />
          </button>
          <ViewSettings
            store={store}
            tree={tree}
            grouped={grouped}
            open={openPopover === "settings"}
            onOpenChange={(o) => setOpenPopover(o ? "settings" : null)}
            onLayout={(layout) => {
              store.setSettings(changeLayout(settings, layout));
              addNeededColumn(layout);
            }}
            onImport={() => setOpenPopover("import")}
          />
          <button type="button" onClick={() => newRow()} className="ml-1.5 h-[30px] flex-none cursor-pointer rounded-[6px] border-0 bg-[#18181b] px-3 text-[14px] leading-5 text-white outline-none hover:bg-[#333338] focus-visible:shadow-focus">
            Nowy
          </button>
        </div>
      </div>
      <FilterChips store={store} onOpen={() => setOpenPopover("filter")} />
      {store.fresh && rows.length === 0 && <StartBox store={store} />}

      {layout === "table" ? (
        <PageGrid
          {...shared}
          grouped={grouped}
          expanded={expanded}
          onExpanded={setExpanded}
          selected={selected}
          onSelected={select}
          onAdd={(name, values) => addRow({ name, values })}
          onClearSearch={clearSearchAndFilters}
        />
      ) : layout === "calendar" ? (
        <CalendarView {...shared} onNew={newRow} />
      ) : rows.length > 0 && !tree.nodes.length ? (
        <NoMatch onClear={clearSearchAndFilters} />
      ) : layout === "board" ? (
        <BoardView {...shared} onNew={newRow} />
      ) : layout === "cards" ? (
        <CardsView {...shared} bodies={bodies} onNew={() => newRow()} />
      ) : (
        <ListView {...shared} onNew={() => newRow()} />
      )}
      {layout === "table" && rows.length > 0 && tree.narrowed && (
        <div role="status" className="truncate pt-2 font-mono text-[11.5px] leading-5 text-[#6b6b73]">
          {`widoczne ${tree.nodes.length} z ${tree.total}`}
        </div>
      )}
      {layout === "table" && <BulkBar store={store} ids={selected} tree={visible} base={root} panel={ctx.panel.length > 0} onClear={clear} />}
      <ImportDialog store={store} open={openPopover === "import"} onOpenChange={(o) => setOpenPopover(o ? "import" : null)} />
    </section>
  );
}

// Saves on Enter and on leaving the field, Esc keeps the previous title
function Title({ store }: { store: DatabaseStore }) {
  const [draft, setDraft] = useState<string | null>(null);
  const save = () => {
    if (draft === null) return;
    setDraft(null);
    if (draft.trim() !== store.title) void store.setDatabase({ title: draft.trim() });
  };
  return (
    <input
      value={draft ?? store.title}
      maxLength={200}
      aria-label="Nazwa bazy danych"
      placeholder={store.fresh ? "Nowa baza danych" : "Baza danych"}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={save}
      onKeyDown={(e) => {
        if (e.nativeEvent.isComposing) return;
        if (e.key === "Enter") {
          e.preventDefault();
          save();
        } else if (e.key === "Escape" && draft !== null) {
          e.preventDefault();
          e.stopPropagation();
          setDraft(null);
        }
      }}
      className="block h-9 w-full truncate border-0 bg-transparent p-0 font-[family-name:var(--font-dm-sans)] text-[21px] leading-9 font-semibold tracking-[-.015em] text-[#18181b] outline-none placeholder:text-[#737373]"
    />
  );
}
