"use client";

// With grouping everything stands in one table: the column headers are below every open group.
import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { flushSync } from "react-dom";
import { Check, ChevronRight, Minus, Plus } from "lucide-react";

import { Popover, PopoverAnchor, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import type { DatabaseStore } from "../database-store";
import type { GroupedRows, RowGroup } from "../group-model";
import {
  childrenOf,
  columnMax,
  columnSums,
  columnWidth,
  isRowSelected,
  MAX_WIDTH,
  MIN_WIDTH,
  rowTitle,
  toggleRow,
  visibleFields,
  type CellValue,
  type PageField,
  type PageRow,
  type PageTree,
  type TreeNode,
} from "../page-model";
import { ColumnEdit } from "./column-edit";
import { ColumnNew } from "./column-new";
import { StoreContext } from "./option-menu";
import { GridRow, SMALL_BUTTON, MARGIN, ROW_CHECKBOX } from "./page-grid-row";
import { POPOVER, OptionPill, TypeIcon } from "./parts";
import { useDrag } from "./use-drag";
import { useRowMove } from "./use-row-move";

// Up to this many items (top-level rows, and with grouping also headers and sums) the table is drawn whole. A larger
// one draws only WINDOW around the visible place, because with thousands of rows on screen the browser needs seconds
// for every change; empty rows of the same height replace the rest.
const RENDER_ALL = 200;
const WINDOW = 120;
const OVERSCAN = 40;
type GridItem = { kind: "row"; node: TreeNode } | { kind: "group" | "columns" | "new" | "sum"; group: RowGroup };
const HEIGHTS = { group: 58, columns: 40, new: 44, sum: 38 };
const heightOf = (p: GridItem) => (p.kind !== "row" ? HEIGHTS[p.kind] : 44 + (p.node.open ? p.node.children.length * 44 + 38 : 0));
const totalHeight = (items: GridItem[]) => items.reduce((s, p) => s + heightOf(p), 0);
const NO_ROWS: PageRow[] = [];
// Room for "+" after the last column
const ADD_WIDTH = 48;
const NEW_INPUT = "h-8 min-w-0 border-0 bg-transparent p-0 text-[14px] text-[#18181b] outline-none placeholder:text-[#6b6b73]";
const LINK = "cursor-pointer rounded-[4px] border-0 bg-transparent p-0 font-medium text-[#3f7350] outline-none hover:underline focus-visible:shadow-focus";

export function PageGrid({
  store,
  tree,
  grouped,
  expanded,
  onExpanded,
  selected,
  onSelected,
  panelRowId,
  onOpen,
  onAdd,
  onClearSearch,
}: {
  store: DatabaseStore;
  tree: PageTree;
  // null = no grouping
  grouped: GroupedRows | null;
  expanded: ReadonlySet<string>;
  onExpanded: (ids: ReadonlySet<string>) => void;
  selected: ReadonlySet<string>;
  onSelected: (ids: ReadonlySet<string>) => void;
  panelRowId: string | null;
  onOpen: (id: string) => void;
  onAdd: (name: string, values?: Record<string, CellValue>) => ReturnType<DatabaseStore["addRow"]>;
  onClearSearch: () => void;
}) {
  const { id: databaseId, fields, rows, settings } = store;
  const columns = visibleFields(fields, settings);
  const hasChildren = rows.some((r) => r.parentId !== null);
  const width = MARGIN + columns.reduce((s, f) => s + columnWidth(f, settings), 0) + ADD_WIDTH;
  const span = columns.length + 2;
  // Bars are measured against the largest value in the column, so its change refreshes every row
  const maxima = columns.map((f) => (f.type === "number" && (f.config.show ?? "num") !== "num" ? columnMax(f, rows) : "")).join("|");

  const tableRef = useRef<HTMLDivElement>(null);
  const scrollbarRef = useRef<HTMLDivElement>(null);
  // A scroll position set by us: its event does not go back to the other element, because it would break the smooth
  // motion
  const echo = useRef<{ el: HTMLElement; left: number } | null>(null);
  const syncScroll = (source: HTMLElement, other: HTMLElement | null) => {
    if (echo.current?.el === source && Math.abs(echo.current.left - source.scrollLeft) <= 1) {
      echo.current = null;
      return;
    }
    if (!other || Math.abs(other.scrollLeft - source.scrollLeft) <= 1) return;
    other.scrollLeft = source.scrollLeft;
    echo.current = { el: other, left: other.scrollLeft };
  };
  // Headers repeat in groups, so the popover knows where it was opened: "" = at the top, otherwise the group
  const [newColumnAt, setNewColumnAt] = useState<string | null>(null);
  // A new column and its popover are at the end, so the table scrolls there. Columns from an import and from undo do
  // not move it.
  const adding = useRef(false);
  const columnCount = fields.length;
  const previousCount = useRef(columnCount);
  useEffect(() => {
    const wasAdded = adding.current && columnCount > previousCount.current;
    if (wasAdded) adding.current = false;
    previousCount.current = columnCount;
    const el = tableRef.current;
    if (!el || (!wasAdded && newColumnAt === null) || el.scrollWidth <= el.clientWidth) return;
    el.scrollTo({ left: el.scrollWidth, behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  }, [columnCount, newColumnAt]);

  const [edited, setEdited] = useState<{ id: string; place: string; alignEnd: boolean } | null>(null);
  const [moving, setMoving] = useState<{ id: string; to: number } | null>(null);
  const [resizing, setResizing] = useState<string | null>(null);
  const { start, justDropped } = useDrag();
  // The page was left with the popover open
  useLayoutEffect(
    () => () => {
      setEdited(null);
      setNewColumnAt(null);
    },
    [],
  );
  // The target place is counted from the middles of the headers
  const grab = (f: PageField) => (e: ReactPointerEvent) => {
    const from = columns.indexOf(f);
    const headerRow = e.currentTarget.closest("tr");
    let to = from;
    start(e, {
      cursor: "grabbing",
      threshold: 6,
      scroll: tableRef.current,
      onMove(x) {
        const n = [...(headerRow?.querySelectorAll("th[data-column]") ?? [])].filter((th) => {
          const r = th.getBoundingClientRect();
          return r.left + r.width / 2 < x;
        }).length;
        setEdited(null);
        setMoving((p) => (p?.to === n ? p : { id: f.id, to: n }));
        to = n;
      },
      onEnd(cancelled) {
        setMoving(null);
        if (!cancelled) void store.moveField(f.id, to > from ? to - 1 : to);
      },
    });
  };
  const resize = (f: PageField) => (e: ReactPointerEvent<HTMLElement>) => {
    e.preventDefault();
    const x0 = e.clientX;
    const w0 = columnWidth(f, settings);
    start(e, {
      cursor: "col-resize",
      threshold: 1,
      onMove(x) {
        setResizing(f.id);
        setEdited(null);
        store.setWidth(f.id, w0 + x - x0);
      },
      onEnd(cancelled) {
        setResizing(null);
        if (cancelled) store.setWidth(f.id, settings.column_widths[f.id] ?? null);
      },
    });
  };
  // A style highlights the whole column, so that moving the mouse does not render the rows
  let moveStyle = "";
  if (moving) {
    const from = columns.findIndex((f) => f.id === moving.id);
    const column = (n: number) => `[data-table="${databaseId}"] tr:not([data-wide])>:nth-child(${n + 2})`;
    moveStyle = `${column(from)}{background:#f4f4f5!important}${column(from)}>*{opacity:.45}`;
    if (moving.to !== from && moving.to !== from + 1) {
      moveStyle += moving.to === columns.length ? `${column(columns.length - 1)}{box-shadow:inset -2px 0 0 #3f7350}` : `${column(moving.to)}{box-shadow:inset 2px 0 0 #3f7350}`;
    }
  }

  const bodyRef = useRef<HTMLTableSectionElement>(null);
  const sums = (nodes: TreeNode[]) => columnSums(columns, nodes, rows);
  const hasSums = sums([]).some(Boolean);
  // The column headers stand below the first open group, and every next one has its own
  const groups = grouped?.groups.filter((g) => g.shown) ?? [];
  const firstOpen = groups.findIndex((g) => g.open);
  const aboveTable = firstOpen < 0 ? groups : groups.slice(0, firstOpen + 1);
  const items: GridItem[] = grouped
    ? groups.slice(Math.max(0, firstOpen)).flatMap((group, i): GridItem[] => [
        ...(i > 0 ? [{ kind: "group" as const, group }] : []),
        ...(i > 0 && group.open ? [{ kind: "columns" as const, group }] : []),
        ...(group.open
          ? [
              ...group.nodes.map((node) => ({ kind: "row" as const, node })),
              ...(grouped.canAdd ? [{ kind: "new" as const, group }] : []),
              ...(hasSums ? [{ kind: "sum" as const, group }] : []),
            ]
          : []),
      ])
    : tree.nodes.map((node) => ({ kind: "row", node }));
  const toggleCollapsed = (g: RowGroup) => {
    const grouping = settings.grouping!;
    store.setSettings({ grouping: { ...grouping, collapsed: g.open ? [...grouping.collapsed, g.key] : grouping.collapsed.filter((k) => k !== g.key) } });
  };

  const isLarge = items.length > RENDER_ALL;
  const [windowStart, setWindowStart] = useState(0);
  const firstShown = isLarge ? Math.min(windowStart, items.length - WINDOW) : 0;
  const lastShown = isLarge ? firstShown + WINDOW : items.length;
  // A row open in the panel (⌘K, Calendar, arrows) should be visible in the table
  const [shownRowId, setShownRowId] = useState<string | null>(null);
  if (shownRowId !== panelRowId) {
    setShownRowId(panelRowId);
    const i = items.findIndex((p) => p.kind === "row" && (p.node.row.id === panelRowId || p.node.children.some((child) => child.id === panelRowId)));
    if (i >= 0 && (i < firstShown || i >= lastShown)) setWindowStart(Math.max(0, i - OVERSCAN));
  }
  useEffect(() => {
    if (panelRowId) tableRef.current?.querySelector(`[data-row="${panelRowId}"] td:nth-child(2)`)?.scrollIntoView?.({ block: "nearest", inline: "nearest" });
  }, [panelRowId]);
  // An empty row approaches the screen: the window moves to the row now at the top
  const moveWindow = useEffectEvent(() => {
    let y = -(bodyRef.current?.getBoundingClientRect().top ?? 0);
    let i = 0;
    while (i < items.length - 1 && y > 0) y -= heightOf(items[i++]);
    const nextStart = Math.max(0, i - OVERSCAN);
    if (nextStart === firstShown) return;
    // The field in a cell saves on leaving, and in a moment it may disappear
    if (document.activeElement instanceof HTMLInputElement && document.activeElement.closest("[data-row]")) document.activeElement.blur();
    setWindowStart(nextStart);
  });
  // An open column popover in a group header holds the row window in place, otherwise it would disappear with the
  // header
  const isHeld = Boolean(newColumnAt || edited?.place);
  useEffect(() => {
    if (!isLarge || isHeld || !bodyRef.current) return;
    const observer = new IntersectionObserver((entries) => entries.some((x) => x.isIntersecting) && moveWindow(), { rootMargin: "400px" });
    bodyRef.current.querySelectorAll("[data-spacer]").forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, [isLarge, firstShown, isHeld]);

  const someSelected = (nodes: TreeNode[]) => nodes.some((n) => isRowSelected(n.row, selected) || (n.open && n.children.some((child) => isRowSelected(child, selected))));

  // Rows skip a change of these functions (memo), so they read the state from here
  const latest = useRef({ rows, expanded, selected, onExpanded, onSelected, onOpen });
  useLayoutEffect(() => {
    latest.current = { rows, expanded, selected, onExpanded, onSelected, onOpen };
  });
  const [actions] = useState(() => {
    const expand = (id: string, on: boolean) => {
      const next = new Set(latest.current.expanded);
      if (on) next.add(id);
      else next.delete(id);
      latest.current.onExpanded(next);
    };
    return {
      expand,
      open: (id: string) => latest.current.onOpen(id),
      select: (row: PageRow) => latest.current.onSelected(toggleRow(row, latest.current.selected, latest.current.rows)),
      addSub(id: string) {
        flushSync(() => expand(id, true));
        tableRef.current?.querySelector<HTMLElement>(`[data-child="${id}"]`)?.focus();
      },
    };
  });

  const rowMove = useRowMove(tableRef, {
    store,
    context: { fields, rows, sort: settings.sort, nodes: (grouped?.tree ?? tree).nodes, grouped },
    selected,
    expand: (id) => !expanded.has(id) && onExpanded(new Set(expanded).add(id)),
  });
  const [rowActions] = useState(() => ({ ...actions, ...rowMove.actions }));

  // Typed names of new rows ("" = the field below the table, otherwise the group): in a large table the field
  // disappears when scrolled away
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const draftFor = (key: string) => ({ name: drafts[key] ?? "", setName: (f: (old: string) => string) => setDrafts((s) => ({ ...s, [key]: f(s[key] ?? "") })) });

  // `place` as in newColumnAt; `nodes`: rows below these headers
  const headerCells = (place: string, nodes: TreeNode[], group?: RowGroup) => {
    const all = nodes.length > 0 && nodes.every((n) => selected.has(n.row.id));
    const some = someSelected(nodes);
    return (
      <tr key={`columns-${place}`} data-place={place} data-headers="" className="group/row">
        <td className="relative p-0" style={{ width: MARGIN }}>
          {rows.length > 0 && (
            <button
              type="button"
              role="checkbox"
              aria-checked={all ? true : some ? "mixed" : false}
              aria-label={group ? `Zaznacz wiersze w grupie: ${group.label}` : "Zaznacz wszystkie widoczne wiersze"}
              onClick={() => select(nodes, all)}
              className={ROW_CHECKBOX}
            >
              {all ? <Check aria-hidden="true" className="size-3" /> : some && <Minus aria-hidden="true" className="size-3" />}
            </button>
          )}
        </td>
        {columns.map((f, i) => {
          const isOpen = edited?.id === f.id && edited.place === place;
          const direction = settings.sort[0]?.field_id === f.id ? settings.sort[0].dir : null;
          return (
            <th
              key={f.id}
              data-column=""
              scope="col"
              aria-sort={direction ? (direction === "asc" ? "ascending" : "descending") : undefined}
              className={cn("group/th relative h-10 border-b border-black/[.07] px-1 py-0 text-left font-medium whitespace-nowrap", i === 0 && "pl-0")}
              style={{ width: columnWidth(f, settings) }}
            >
              <Popover open={isOpen} onOpenChange={(o) => !o && setEdited(null)}>
                <PopoverAnchor asChild>
                  <button
                    type="button"
                    title="Kliknij, żeby edytować. Przeciągnij, żeby przesunąć."
                    aria-label={`Edytuj kolumnę: ${f.name}${direction ? (direction === "asc" ? ", sortowanie rosnąco" : ", sortowanie malejąco") : ""}`}
                    aria-haspopup="dialog"
                    aria-expanded={isOpen}
                    data-header={f.id}
                    data-focus=""
                    onPointerDown={grab(f)}
                    onClick={(e) => {
                      // The click after a column is dropped
                      if (justDropped()) return;
                      const th = e.currentTarget.getBoundingClientRect();
                      const frame = tableRef.current!.getBoundingClientRect();
                      setEdited(isOpen ? null : { id: f.id, place, alignEnd: (th.left - frame.left) / frame.width > 0.6 });
                    }}
                    className={cn(
                      i === 0 && "-ml-0.5",
                      "flex h-8 w-full cursor-pointer items-center gap-[7px] overflow-hidden rounded-[6px] border-0 bg-transparent px-2 text-left font-mono text-[11px] font-medium tracking-[.07em] text-[#6b6b73] uppercase outline-none select-none hover:bg-black/[.04] hover:text-[#18181b] focus-visible:shadow-[inset_0_0_0_2px_#3f7350] aria-expanded:bg-black/[.06] aria-expanded:text-[#18181b]",
                      moving && "cursor-grabbing",
                    )}
                  >
                    <TypeIcon type={f.type} className="text-[#6b6b73]" />
                    <span className="min-w-0 truncate">{f.name}</span>
                    {direction && (
                      <span aria-hidden="true" className="ml-auto text-[#18181b]">
                        {direction === "asc" ? "↑" : "↓"}
                      </span>
                    )}
                  </button>
                </PopoverAnchor>
                <PopoverContent
                  align={edited?.alignEnd ? "end" : "start"}
                  sideOffset={10}
                  collisionPadding={8}
                  aria-label={`Kolumna „${f.name}”`}
                  // A click on the same header closes the popover itself
                  onInteractOutside={(e) => (e.target as Element).closest?.(`[data-header="${f.id}"]`) && e.preventDefault()}
                  onCloseAutoFocus={(e) => {
                    e.preventDefault();
                    if (document.activeElement !== document.body) return;
                          const sameHeaders = [...(tableRef.current?.querySelectorAll<HTMLElement>(`[data-header="${f.id}"]`) ?? [])];
                          sameHeaders.find((el) => el.closest("tr")?.dataset.place === place)?.focus();
                  }}
                  className={cn(POPOVER, "w-[288px] p-3")}
                >
                  <ColumnEdit store={store} field={f} onClose={() => setEdited(null)} />
                </PopoverContent>
              </Popover>
              <span
                role="separator"
                aria-orientation="vertical"
                tabIndex={0}
                aria-label={`Szerokość kolumny: ${f.name}`}
                aria-valuenow={columnWidth(f, settings)}
                aria-valuemin={MIN_WIDTH}
                aria-valuemax={MAX_WIDTH}
                title="Przeciągnij, żeby zmienić szerokość. Dwuklik przywraca domyślną."
                onPointerDown={resize(f)}
                onDoubleClick={() => store.setWidth(f.id, null)}
                onKeyDown={(e) => {
                  const step = e.key === "ArrowRight" ? 16 : e.key === "ArrowLeft" ? -16 : 0;
                  if (!step) return;
                  e.preventDefault();
                  store.setWidth(f.id, columnWidth(f, settings) + step);
                }}
                className={cn(
                  // 14 px: the edge of this header and the start of the next one, so it takes no click from either
                  "absolute inset-y-0 -right-1 z-[1] w-3.5 cursor-col-resize touch-none outline-none after:absolute after:inset-y-2 after:right-1 after:w-0.5 after:rounded-[1px] group-hover/th:after:bg-black/[.12] hover:after:inset-y-0 hover:after:bg-[#3f7350]! focus-visible:after:inset-y-0 focus-visible:after:bg-[#3f7350]!",
                  resizing === f.id && "after:inset-y-0 after:bg-[#3f7350]!",
                )}
              />
            </th>
          );
        })}
        <td className="border-b border-black/[.07] py-0 pr-3 pl-1" style={{ width: ADD_WIDTH }}>
          <Popover open={newColumnAt === place} onOpenChange={(o) => setNewColumnAt(o ? place : null)}>
            <PopoverTrigger asChild>
              <button
                type="button"
                aria-label="Dodaj kolumnę"
                title="Dodaj kolumnę"
                className="grid size-8 cursor-pointer place-items-center rounded-[6px] border border-dashed border-black/10 bg-white text-[#6b6b73] outline-none hover:border-solid hover:border-[#a1a1aa] hover:text-[#18181b] focus-visible:shadow-focus aria-expanded:border-solid aria-expanded:border-[#a1a1aa] aria-expanded:text-[#18181b]"
              >
                <Plus aria-hidden="true" className="size-3.5" />
              </button>
            </PopoverTrigger>
            <PopoverContent align={width < 560 ? "start" : "end"} sideOffset={10} collisionPadding={8} aria-label="Nowa kolumna" className={cn(POPOVER, "w-[400px] p-4")}>
              <ColumnNew store={store} onAdd={() => (adding.current = true)} onClose={() => setNewColumnAt(null)} />
            </PopoverContent>
          </Popover>
        </td>
        <td className="border-b border-black/[.07]" />
      </tr>
    );
  };
  const select = (nodes: TreeNode[], deselect: boolean) => {
    const next = new Set(grouped ? selected : []);
    for (const { row } of nodes) {
      for (const child of childrenOf(row.id, rows)) next.delete(child.id);
      if (deselect) next.delete(row.id);
      else next.add(row.id);
    }
    onSelected(next);
  };
  const sumRow = (key: string, nodes: TreeNode[]) => (
    <tr key={key} data-sum="">
      <td className="p-0" />
      {sums(nodes).map((s, i) => (
        <td key={columns[i].id} className={cn("h-[38px] border-t border-black/[.07] px-3 py-0 font-mono whitespace-nowrap", i === 0 && "pl-1.5")}>
          {s && (
            <>
              <span className="mr-1.5 text-[11px] tracking-[.06em] text-[#6b6b73] uppercase">{s.label}</span>
              <span className="text-[13px] text-[#3f3f46]">{s.text}</span>
            </>
          )}
        </td>
      ))}
      <td colSpan={2} className="border-t border-black/[.07] p-0" />
    </tr>
  );

  return (
    <StoreContext value={store}>
      {moveStyle && <style>{moveStyle}</style>}
      <div className="relative">
        <div
          ref={tableRef}
          tabIndex={-1}
          onScroll={(e) => syncScroll(e.currentTarget, scrollbarRef.current)}
          // The handles and checkboxes stand on the margin in front of the database
          className="overflow-x-auto overflow-y-hidden outline-none [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          style={{ marginLeft: -MARGIN }}
        >
          {aboveTable.map((g) => (
            <GroupHeader key={g.key} group={g} onToggle={() => toggleCollapsed(g)} />
          ))}
          <table
            data-table={databaseId}
            data-selecting={someSelected((grouped?.tree ?? tree).nodes)}
            aria-label={store.title || "Baza danych"}
            // Collapsed groups only: their headers stay above the table
            hidden={groups.length > 0 && firstOpen < 0}
            className="group/table table-fixed border-separate! border-spacing-0 overflow-visible! [&_td]:align-middle! [&_th]:align-middle! text-[14px] leading-5"
            style={{ width: `max(100%, ${width}px)` }}
          >
            <thead>
              {headerCells("", grouped ? (groups[firstOpen]?.nodes ?? []) : tree.nodes, groups[firstOpen])}
            </thead>
            <tbody ref={bodyRef} className="[&>tr:first-child>td]:border-t-0 [&>tr[data-headers]+tr>td]:border-t-0">
              {firstShown > 0 && <Spacer px={totalHeight(items.slice(0, firstShown))} span={span} />}
              {/* flatMap: the row keys are on one list, so sorting moves a row instead of creating it again */}
              {items.slice(firstShown, lastShown).flatMap((p) => {
                if (p.kind === "group") {
                  return (
                    <tr key={`group-${p.group.key}`} data-wide="">
                      <td colSpan={span + 1} className="p-0 pt-3.5">
                        <GroupHeader group={p.group} onToggle={() => toggleCollapsed(p.group)} />
                      </td>
                    </tr>
                  );
                }
                if (p.kind === "columns") return headerCells(`g:${p.group.key}`, p.group.nodes, p.group);
                if (p.kind === "sum") return sumRow(`sum-${p.group.key}`, p.group.nodes);
                if (p.kind !== "row") {
                  const { key, label, value } = p.group;
                  const field = { label: `Nowy wiersz w grupie: ${label}`, onAdd: (name: string) => onAdd(name, { [grouped!.field.id]: value }) };
                  return <NewRow key={`new-in-${key}`} {...field} {...draftFor(`g:${key}`)} grouped={grouped} store={store} tree={tree} span={span} onClearSearch={onClearSearch} />;
                }
                const { row, children, open } = p.node;
                const shared = { store, fields: columns, maxima, actions: rowActions, gap: hasChildren };
                return [
                  <GridRow key={row.id} {...shared} row={row} kids={childrenOf(row.id, rows)} open={open} selected={isRowSelected(row, selected)} current={panelRowId === row.id} />,
                  ...(open
                    ? [
                        ...children.map((child) => <GridRow key={child.id} {...shared} row={child} kids={NO_ROWS} open={false} selected={isRowSelected(child, selected)} current={panelRowId === child.id} />),
                        <NewChildRow key={`new-${row.id}`} store={store} parent={row} span={span} />,
                      ]
                    : []),
                ];
              })}
              {lastShown < items.length && <Spacer px={totalHeight(items.slice(lastShown))} span={span} />}
              {rows.length > 0 && !tree.nodes.length && !groups.length && (
                <tr data-wide="">
                  <td className="p-0" />
                  <td colSpan={span} className="p-0">
                    <NoMatch onClear={onClearSearch} />
                  </td>
                </tr>
              )}
              {(!grouped?.canAdd || !groups.length) && <NewRow {...draftFor("")} grouped={grouped} store={store} tree={tree} span={span} label="Nowy wiersz" onAdd={onAdd} onClearSearch={onClearSearch} />}
              {!grouped && hasSums && tree.nodes.length > 0 && sumRow("sum", tree.nodes)}
            </tbody>
          </table>
        </div>
        {rowMove.overlay}
      </div>
      <div
        ref={scrollbarRef}
        data-scrollbar=""
        aria-hidden="true"
        tabIndex={-1}
        onScroll={(e) => syncScroll(e.currentTarget, tableRef.current)}
        className="overflow-x-auto overflow-y-hidden [&::-webkit-scrollbar]:h-3.5 [&::-webkit-scrollbar-thumb]:rounded-[7px] [&::-webkit-scrollbar-thumb]:border-4 [&::-webkit-scrollbar-thumb]:border-solid [&::-webkit-scrollbar-thumb]:border-white [&::-webkit-scrollbar-thumb]:bg-[#c4c4cc] [&::-webkit-scrollbar-thumb]:bg-clip-padding [&::-webkit-scrollbar-thumb:hover]:bg-[#8f8f98]"
      >
        <i className="block h-px" style={{ width: width - MARGIN }} />
      </div>
    </StoreContext>
  );
}

function Spacer({ px, span }: { px: number; span: number }) {
  return (
    <tr data-wide="" data-spacer="" aria-hidden="true">
      <td colSpan={span + 1} className="p-0" style={{ height: px }} />
    </tr>
  );
}

export function NoMatch({ onClear }: { onClear: () => void }) {
  return (
    <div className="flex h-24 items-center justify-center gap-1 text-[14px] text-[#52525b]">
      Żaden wiersz nie pasuje.
      <button type="button" onClick={onClear} className={LINK}>
        Wyczyść szukanie i filtry
      </button>
    </div>
  );
}

function GroupHeader({ group: g, onToggle }: { group: RowGroup; onToggle: () => void }) {
  return (
    <div className="sticky left-0 flex min-h-11 w-max max-w-full items-center gap-2 pt-2 pb-1 pl-11">
      <button type="button" aria-expanded={g.open} aria-label={`${g.open ? "Zwiń" : "Rozwiń"} grupę: ${g.label}`} onClick={onToggle} className={cn(SMALL_BUTTON, "text-[#6b6b73] aria-expanded:not-hover:bg-transparent")}>
        <ChevronRight aria-hidden="true" className={cn("size-3.5 transition-transform motion-reduce:transition-none", g.open && "rotate-90")} />
      </button>
      <GroupName group={g} />
    </div>
  );
}

export function GroupName({ group: g }: { group: RowGroup }) {
  return (
    <>
      {g.option ? <OptionPill option={g.option} /> : <span className="min-w-0 truncate text-[14px] font-medium">{g.label}</span>}
      <span className="flex-none font-mono text-[12px] text-[#6b6b73]">{g.nodes.length}</span>
    </>
  );
}

type NewRowProps = {
  store: DatabaseStore;
  tree: PageTree;
  span: number;
  label: string;
  grouped: GroupedRows | null;
  name: string;
  setName: (update: (old: string) => string) => void;
  onAdd: (name: string) => ReturnType<DatabaseStore["addRow"]>;
  onClearSearch: () => void;
};
function NewRow({ store, tree, span, label, grouped, name, setName, onAdd, onClearSearch }: NewRowProps) {
  const { fields, rows, settings } = store;
  // An added row that a filter or search does not show
  const [addedId, setAddedId] = useState<string | null>(null);
  const hiddenRow = tree.narrowed && !tree.nodes.some((n) => n.row.id === addedId) ? rows.find((r) => r.id === addedId) : undefined;
  // It went to a collapsed or hidden group, so the table did not change
  const hiddenGroup = grouped?.groups.find((g) => !(g.shown && g.open) && g.nodes.some((n) => n.row.id === addedId));
  const rowInGroup = hiddenGroup && rows.find((r) => r.id === addedId);
  const showGroup = () => {
    const without = (keys: string[]) => keys.filter((k) => k !== hiddenGroup!.key);
    const grouping = settings.grouping!;
    store.setSettings({ grouping: { ...grouping, hidden: without(grouping.hidden), collapsed: without(grouping.collapsed) } });
  };
  return (
    <tr data-wide="">
      <td className="p-0" />
      <td colSpan={span} className="h-11 border-t border-black/[.07] p-0 pl-1.5">
        <label className="sticky left-[54px] flex w-fit items-center gap-3.5 text-[#8a8a86]">
          <Plus aria-hidden="true" className="size-3.5 flex-none" />
          <input
            value={name}
            maxLength={500}
            placeholder="Nowy wiersz"
            aria-label={label}
            onChange={(e) => setName(() => e.target.value)}
            onKeyDown={(e) => {
              if (e.key !== "Enter" || e.nativeEvent.isComposing) return;
              e.preventDefault();
              const result = onAdd(name);
              setName(() => "");
              setAddedId(result.id);
              // A failed save returns the typed name
              void result.saved.then((ok) => !ok && setName((now) => now || name));
            }}
            className={cn(NEW_INPUT, "w-[320px]")}
          />
        </label>
        <span role="status" className="-mt-1.5 mb-2 block pl-[26px] text-[12px] leading-4 text-[#52525b] empty:hidden">
          {hiddenRow && (
            <>
              {`Wiersz „${rowTitle(hiddenRow, fields)}” jest w bazie, ale ukrywa go szukanie albo filtr. `}
              <button type="button" onClick={onClearSearch} className={LINK}>
                Pokaż wszystkie
              </button>
            </>
          )}
          {rowInGroup && (
            <>
              {`Wiersz „${rowTitle(rowInGroup, fields)}” jest w ${hiddenGroup.shown ? "zwiniętej" : "schowanej"} grupie „${hiddenGroup.label}”. `}
              <button type="button" onClick={showGroup} className={LINK}>
                Pokaż grupę
              </button>
            </>
          )}
        </span>
      </td>
    </tr>
  );
}

function NewChildRow({ store, parent, span }: { store: DatabaseStore; parent: PageRow; span: number }) {
  const [name, setName] = useState("");
  return (
    <tr data-wide="" data-add-child={parent.id}>
      <td className="p-0" />
      <td colSpan={span} className="h-[38px] border-t border-black/[.07] p-0 pl-9">
        <label className="flex w-fit items-center gap-2.5 text-[#8a8a86]">
          <Plus aria-hidden="true" className="size-3.5 flex-none" />
          <input
            data-child={parent.id}
            value={name}
            maxLength={500}
            placeholder="Nowy podwiersz"
            aria-label={`Nowy podwiersz w: ${rowTitle(parent, store.fields)}`}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key !== "Enter" || e.nativeEvent.isComposing) return;
              e.preventDefault();
              if (!name.trim()) return;
              const result = store.addRow({ name, parentId: parent.id });
              setName("");
              void result.saved.then((ok) => !ok && setName((now) => now || name));
            }}
            className={cn(NEW_INPUT, "w-[300px]")}
          />
        </label>
      </td>
    </tr>
  );
}
