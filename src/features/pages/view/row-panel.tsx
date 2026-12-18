"use client";

// It neither dims nor blocks the page next to it. It shows the top of the page-context stack: a row of a database from
// another row's body opens in the same panel, with a way back.
import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import dynamic from "next/dynamic";
import { ChevronDown, ChevronLeft, ChevronRight, ChevronUp, ExternalLink, Maximize2, Plus, SmilePlus, Trash2, X } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { cn } from "@/lib/utils";
import type { DatabaseStore } from "../database-store";
import { docRefs, hasContent, stamp, withOrphans, type DocBlock } from "../doc-model";
import { IconPicker } from "../icon-picker";
import {
  cellText,
  cellValue,
  childrenOf,
  editText,
  formatNumber,
  isSummed,
  linkHref,
  NUMBER_FORMAT_META,
  optionTone,
  parseCell,
  rowTitle,
  titleField,
  type PageField,
  type PageRow,
} from "../page-model";
import { useDatabase, usePageContext } from "../page-context";
import { PageIcon } from "../page-icon";
import { Meter, TypeIcon } from "./parts";
import { useBlockAnchor, useEditorHost } from "./use-editor-host";

const DocEditor = dynamic(() => import("../editor/doc-editor").then((m) => m.DocEditor), { ssr: false, loading: () => <div className="min-h-14" aria-busy="true" /> });

const LBL = "block font-mono text-[11px] leading-5 tracking-[.07em] text-[#6b6b73] uppercase";
const CHIP =
  "inline-flex h-[30px] max-w-full cursor-pointer items-center gap-1.5 rounded-[6px] border border-black/10 bg-white px-2.5 text-sm font-normal text-[#3f3f46] shadow-[0_1px_2px_rgba(0,0,0,.05)] outline-none hover:bg-[#f6f6f6] hover:text-[#3f3f46] focus-visible:ring-2 focus-visible:ring-[#3f7350]";
const HIDE_MS = 180;
const ICON_BUTTON = "h-8 w-[30px] rounded-[6px] hover:bg-black/[.04] aria-disabled:cursor-default aria-disabled:opacity-35 [&_svg:not([class*='size-'])]:size-3.5";
const INPUT =
  "min-w-0 rounded-[6px] bg-transparent text-[#18181b] outline-none placeholder:text-[#6b6b73] hover:bg-black/[.03] focus:bg-white focus:shadow-[0_0_0_1px_#3f7350]";
const CHILD_ROW = "flex min-h-9 items-center gap-2 rounded-[6px] px-2 text-left text-sm text-[#18181b]";

// `off` keeps focus on the button when the end of the list is reached
function IconButton({ label, off = false, onClick, children }: { label: string; off?: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <Button type="button" variant="ghost" size="icon-sm" aria-label={label} title={label} aria-disabled={off || undefined} onClick={onClick} className={ICON_BUTTON}>
      {children}
    </Button>
  );
}

// Saves on Enter or on leaving the field; Esc undoes typing
function FieldInput({ store, row, field, placeholder, focus = false, className }: { store: DatabaseStore; row: PageRow; field: PageField; placeholder?: string; focus?: boolean; className?: string }) {
  const [draft, setDraft] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (focus) input.current?.focus({ preventScroll: true });
  }, [focus]);
  function save() {
    if (draft === null) return;
    setDraft(null);
    const result = parseCell(field, draft);
    if (result.ok) void store.setCell(row.id, field.id, result.value);
    else toast.error(result.message, { id: "pages-field" });
  }
  return (
    <input
      ref={input}
      aria-label={field.isTitle ? "Nazwa wiersza" : field.name}
      placeholder={placeholder}
      value={draft ?? editText(cellValue(row, field, store.rows), field)}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={save}
      onKeyDown={(e) => {
        if (e.key === "Enter" && !e.nativeEvent.isComposing) {
          e.preventDefault();
          save();
        }
        // preventDefault: this Esc does not close the panel any more
        if (e.key === "Escape" && draft !== null) {
          e.preventDefault();
          setDraft(null);
        }
      }}
      className={cn(INPUT, className)}
    />
  );
}

function FieldValue({ store, row, field: f }: { store: DatabaseStore; row: PageRow; field: PageField }) {
  const value = cellValue(row, f, store.rows);
  const meterView = <Meter value={value} field={f} rows={store.rows} className={cn(f.config.show === "bar" && "ml-2 w-[120px]")} />;

  if (f.type === "status" || f.type === "select") {
    return (
      <ToggleGroup
        type="single"
        role="radiogroup"
        aria-label={f.name}
        spacing={1.5}
        value={typeof value === "string" ? value : ""}
        onValueChange={(v) => void store.setCell(row.id, f.id, v || null)}
        className="max-w-full flex-wrap py-[5px]"
      >
        {(f.config.options ?? []).map((o) => (
          <ToggleGroupItem
            key={o.id}
            value={o.id}
            className={cn(CHIP, "min-w-0 shrink data-[state=on]:border-[#18181b] data-[state=on]:bg-[#18181b] data-[state=on]:text-white data-[state=on]:hover:bg-[#18181b] data-[state=on]:hover:text-white")}
          >
            <i aria-hidden="true" className="size-2 flex-none rounded-[2px]" style={{ background: optionTone(o.color).dot }} />
            <span className="truncate">{o.label}</span>
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
    );
  }
  if (f.type === "checkbox") {
    return (
      <Checkbox
        checked={value === true}
        aria-label={f.name}
        onCheckedChange={(v) => void store.setCell(row.id, f.id, v === true)}
        className="cursor-pointer shadow-none"
      />
    );
  }
  if (f.type === "rating") {
    return (
      <span role="radiogroup" aria-label={f.name} className="inline-flex [&_button:hover~button_i]:bg-[#e8e8e6] [&:hover_i]:bg-[#eec58a]">
        {[1, 2, 3, 4, 5].map((n) => (
          <button
            key={n}
            type="button"
            role="radio"
            aria-checked={value === n}
            aria-label={`${n} na 5`}
            onClick={() => void store.setCell(row.id, f.id, value === n ? null : n)}
            className="grid h-8 w-4 cursor-pointer place-items-center rounded-[4px] outline-none focus-visible:ring-2 focus-visible:ring-[#3f7350]"
          >
            <i aria-hidden="true" className={cn("block size-2.5 rounded-[2px] transition-colors", n <= Number(value ?? 0) ? "bg-[#d0882a]" : "bg-[#e8e8e6]")} />
          </button>
        ))}
      </span>
    );
  }
  if (isSummed(row, f, store.rows)) {
    const n = childrenOf(row.id, store.rows).length;
    return (
      <>
        <b className="font-mono text-[13px] font-medium">{cellText(value, f)}</b>
        <span className="text-xs text-[#52525b]">{`suma ${n} ${n === 1 ? "podwiersza" : "podwierszy"}`}</span>
        {meterView}
      </>
    );
  }
  const href = f.type === "url" && typeof value === "string" ? linkHref(value) : null;
  const isNarrow = f.type === "number" || f.type === "date";
  return (
    <>
      <FieldInput
        store={store}
        row={row}
        field={f}
        placeholder={f.type === "date" ? "dd.mm.rrrr" : f.type === "url" ? "adres strony" : "puste"}
        className={cn("-ml-2 h-8 px-2 text-sm", isNarrow ? "field-sizing-content -mr-2 max-w-full min-w-14 flex-none font-mono text-[13px]" : "flex-1")}
      />
      {f.type === "number" && <span className="text-[13px] text-[#6b6b73]">{NUMBER_FORMAT_META[f.config.number_format ?? "plain"].unit.trim()}</span>}
      {meterView}
      {href && (
        <Button asChild variant="ghost" size="icon-sm" className={ICON_BUTTON}>
          <a href={href} target="_blank" rel="noopener noreferrer" aria-label="Otwórz link" title="Otwórz link">
            <ExternalLink aria-hidden="true" />
          </a>
        </Button>
      )}
    </>
  );
}

function RowIcon({ store, row }: { store: DatabaseStore; row: PageRow }) {
  const [open, setOpen] = useState(false);
  useLayoutEffect(() => () => setOpen(false), []);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        {row.icon ? (
          <button
            type="button"
            aria-label="Zmień ikonę"
            title="Zmień ikonę"
            className="-ml-2 mb-1.5 grid size-[52px] cursor-pointer place-items-center self-start rounded-[8px] outline-none hover:bg-black/[.05] focus-visible:ring-2 focus-visible:ring-[#3f7350]"
          >
            <PageIcon icon={row.icon} size={36} />
          </button>
        ) : (
          <button
            type="button"
            className="-ml-2 mb-1.5 flex h-8 cursor-pointer items-center gap-2 self-start rounded-[6px] px-2 text-[13px] text-[#6b6b73] outline-none hover:bg-black/[.04] hover:text-[#18181b] focus-visible:ring-2 focus-visible:ring-[#3f7350]"
          >
            <SmilePlus aria-hidden="true" className="size-4" />
            Dodaj ikonę
          </button>
        )}
      </PopoverTrigger>
      <PopoverContent align="start" sideOffset={4} aria-label="Ikona wiersza" className="w-auto border-0 bg-transparent p-0 shadow-none">
        <IconPicker
          value={row.icon}
          onPick={(icon, options) => {
            void store.setIcon(row.id, icon);
            if (!options?.keepOpen) setOpen(false);
          }}
          onClose={() => setOpen(false)}
        />
      </PopoverContent>
    </Popover>
  );
}

// Use with key={row.id}. The editor keeps its own document and is created again when the body came from the server.
function RowBody({ store, row }: { store: DatabaseStore; row: PageRow }) {
  const ctx = usePageContext();
  const { loadRow } = ctx;
  const host = useEditorHost({ rowId: row.id });
  const area = useRef<HTMLElement>(null);
  const [start, setStart] = useState({ revision: 0, doc: row.body });
  const latest = useRef<DocBlock[]>(row.body);
  // The databases of the body are read on opening; until then their blocks would have nothing to show
  const [ready, setReady] = useState(() => ![...docRefs(row.body)].some((id) => !ctx.engine(id) && !ctx.subpage(id)));
  useBlockAnchor(area, ready);
  const saveBody = useEffectEvent((doc: DocBlock[]) => store.setBody(row.id, doc));
  const replaceDoc = useEffectEvent((doc: DocBlock[]) => {
    latest.current = doc;
    setStart((s) => ({ revision: s.revision + 1, doc }));
  });
  useEffect(() => {
    let active = true;
    void loadRow(row.id).then((result) => {
      if (!active) return;
      setReady(true);
      if (!result) return;
      // A database or subpage the body does not mention (a lost save, a return from the trash)
      const complete = withOrphans(latest.current, result.databases, result.pages);
      if (complete.length === latest.current.length) return;
      replaceDoc(complete);
      // Saved at once: deleting the added database must know it was in the body
      saveBody(complete);
    });
    return () => {
      active = false;
    };
  }, [loadRow, row.id]);
  useEffect(() => {
    if (row.body !== latest.current && stamp(row.body) !== stamp(latest.current)) replaceDoc(row.body);
  }, [row.body]);

  return (
    <section ref={area} aria-label="Treść" className="mt-5 border-t border-black/[.07] pt-5">
      {ready ? (
        <DocEditor
          key={start.revision}
          small
          initial={start.doc}
          host={host}
          ariaLabel="Treść wiersza"
          onChange={(doc) => {
            latest.current = doc;
            store.setBody(row.id, doc);
          }}
        />
      ) : (
        <p className="m-0 py-2 text-sm text-[#6b6b73]">Wczytuję treść…</p>
      )}
    </section>
  );
}

export function RowPanel() {
  const { panel: stack, order: orderOf, replaceRow, back, closePanel } = usePageContext();
  const top = stack.at(-1);
  const previousInStack = stack.at(-2);
  const store = useDatabase(top?.databaseId ?? "");
  const below = useDatabase(previousInStack?.databaseId ?? "");
  const [full, setFull] = useState(false);
  if (full && !top) setFull(false);
  if (!top || !store) return null;
  const rowBelow = below?.rows.find((r) => r.id === previousInStack?.rowId);
  return (
    <Panel
      store={store}
      rowId={top.rowId}
      focusName={top.focusName === true}
      full={full}
      order={orderOf(top.databaseId)}
      backTo={below && rowBelow ? { name: rowTitle(rowBelow, below.fields), onClick: back } : null}
      onOpen={(rowId) => replaceRow({ databaseId: top.databaseId, rowId })}
      onFull={() => setFull(!full)}
      onClose={closePanel}
      onGone={back}
    />
  );
}

function Panel({
  store,
  rowId,
  focusName,
  full,
  order,
  backTo,
  onOpen,
  onFull,
  onClose,
  onGone,
}: {
  store: DatabaseStore;
  rowId: string;
  focusName: boolean;
  full: boolean;
  order: readonly string[];
  // The row whose body holds this database
  backTo: { name: string; onClick: () => void } | null;
  onOpen: (id: string) => void;
  onFull: () => void;
  // Called after the hiding animation
  onClose: () => void;
  // The row is gone: deleted or a wrong address
  onGone: () => void;
}) {
  const { rows, fields, flushBody } = store;
  const row = rows.find((r) => r.id === rowId);
  const panel = useRef<HTMLElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  const [entered, setEntered] = useState(false);
  // The row the panel is hiding on; opening another one meanwhile slides the panel in again
  const [hidingId, setHidingId] = useState<string | null>(null);
  if (hidingId !== null && hidingId !== rowId) setHidingId(null);
  const out = hidingId !== null && hidingId === rowId;

  // Focus enters the panel on opening and on a row change, and on closing it returns where the panel was opened from
  const isOpen = row !== undefined;
  useEffect(() => {
    if (!isOpen || panel.current?.contains(document.activeElement)) return;
    if (document.activeElement instanceof HTMLElement && document.activeElement !== document.body) opener.current = document.activeElement;
    if (!focusName) panel.current?.focus({ preventScroll: true });
  }, [rowId, isOpen, focusName]);
  // The last characters of the body: a row change, closing and leaving the page
  useEffect(() => flushBody, [rowId, flushBody]);

  const finishHiding = useEffectEvent(() => onClose());
  const onMissing = useEffectEvent(() => onGone());
  useEffect(() => {
    if (!out) return;
    const reducedMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    const t = setTimeout(
      () => {
        setHidingId(null);
        finishHiding();
      },
      reducedMotion ? 0 : HIDE_MS,
    );
    return () => clearTimeout(t);
  }, [out]);
  useEffect(() => {
    if (!isOpen) onMissing();
  }, [isOpen]);

  function close() {
    setEntered(false);
    setHidingId(rowId);
    if (panel.current?.contains(document.activeElement)) opener.current?.focus({ preventScroll: true });
  }
  // Esc also works with focus in the table, but not when it closes a field, a menu or a dialog
  const esc = useEffectEvent((e: KeyboardEvent) => {
    if (e.key !== "Escape" || e.defaultPrevented || !row || out) return;
    const target = e.target instanceof Element ? e.target : null;
    if (!panel.current?.contains(target) && target?.closest("input, textarea, select, [role=dialog], [role=menu], [role=listbox]")) return;
    e.preventDefault();
    close();
  });
  useEffect(() => {
    const f = (e: KeyboardEvent) => esc(e);
    document.addEventListener("keydown", f);
    return () => document.removeEventListener("keydown", f);
  }, []);

  if (!row) return null;

  const title = titleField(fields);
  const parent = row.parentId ? rows.find((r) => r.id === row.parentId) : undefined;
  const childRows = childrenOf(row.id, rows);
  const at = order.indexOf(row.id);
  const previous = at > 0 ? order[at - 1] : undefined;
  const next = at >= 0 ? order[at + 1] : undefined;
  // The number next to a child: the first amount, or the first number when there is none
  const numberFields = fields.filter((f) => f.type === "number");
  const shownNumber = numberFields.find((f) => ["pln", "eur", "usd"].includes(f.config.number_format ?? "plain")) ?? numberFields[0];

  return (
    <aside
      ref={panel}
      data-panel={row.id}
      tabIndex={-1}
      role="dialog"
      aria-label={`Wiersz: ${rowTitle(row, fields)}`}
      onAnimationEnd={(e) => {
        if (e.target === e.currentTarget && !out) setEntered(true);
      }}
      onKeyDown={(e) => {
        // ↑ and ↓ move between rows when focus is on the panel or in its header
        const target = e.target as Element;
        if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || (target !== e.currentTarget && !target.closest("header"))) return;
        const id = e.key === "ArrowUp" ? previous : e.key === "ArrowDown" ? next : undefined;
        if (!id) return;
        e.preventDefault();
        onOpen(id);
      }}
      className={cn(
        "fixed inset-y-0 right-0 z-[46] flex w-[560px] max-w-full flex-col border-l border-black/[.07] bg-white shadow-[-12px_0_32px_rgba(0,0,0,.07)] outline-none",
        "transition-[width] duration-[260ms] ease-[cubic-bezier(.16,1,.3,1)] motion-reduce:animate-none motion-reduce:transition-none",
        full && "w-[calc(100%-240px)] shadow-none [html[data-sidebar=collapsed]_&]:w-[calc(100%-56px)]",
        out ? "pointer-events-none animate-[rp-out_.18s_cubic-bezier(.4,0,1,1)_both]" : !entered && "animate-[rp-in_.28s_cubic-bezier(.16,1,.3,1)_both]",
      )}
    >
      <header className="flex h-14 flex-none items-center gap-1 border-b border-black/[.07] px-4">
        <IconButton label="Zamknij panel" onClick={close}>
          <X aria-hidden="true" />
        </IconButton>
        <IconButton label={full ? "Zmniejsz panel" : "Na cały ekran"} onClick={onFull}>
          <Maximize2 aria-hidden="true" />
        </IconButton>
        <span className="kk ml-2 truncate text-[#6b6b73]">{`:: ${store.title || "Baza danych"}${at >= 0 ? ` · ${at + 1} z ${order.length}` : ""}`}</span>
        <span className="ml-auto flex gap-1">
          <IconButton label="Poprzedni wiersz" off={!previous} onClick={() => previous && onOpen(previous)}>
            <ChevronUp aria-hidden="true" />
          </IconButton>
          <IconButton label="Następny wiersz" off={!next} onClick={() => next && onOpen(next)}>
            <ChevronDown aria-hidden="true" />
          </IconButton>
          <IconButton label="Usuń wiersz" onClick={() => void store.deleteRows([row.id])}>
            <Trash2 aria-hidden="true" />
          </IconButton>
        </span>
      </header>
      <div
        key={row.id}
        className="flex-1 overflow-auto"
      >
        <div className="mx-auto flex max-w-[760px] flex-col pt-6 pr-8 pb-12 pl-[60px]">
          {(parent || backTo) && (
            <button
              type="button"
              onClick={() => (parent ? onOpen(parent.id) : backTo?.onClick())}
              className="mb-1 -ml-1.5 flex h-7 max-w-full cursor-pointer items-center gap-1 self-start rounded-[6px] pr-2 pl-1 text-[13px] text-[#52525b] outline-none hover:bg-black/[.04] focus-visible:ring-2 focus-visible:ring-[#3f7350]"
            >
              <ChevronLeft aria-hidden="true" className="size-3.5 flex-none" />
              <span className="truncate">{parent ? rowTitle(parent, fields) : backTo?.name}</span>
            </button>
          )}
          <RowIcon store={store} row={row} />
          {title && (
            <FieldInput
              store={store}
              row={row}
              field={title}
              placeholder="Bez nazwy"
              focus={focusName}
              className="-mx-2 mb-3 h-11 w-[calc(100%+16px)] px-2 font-[family-name:var(--font-dm-sans)] text-[28px] font-medium tracking-[-.02em]"
            />
          )}
          {fields
            .filter((f) => !f.isTitle)
            .map((f) => (
              <div key={f.id} className="grid min-h-10 grid-cols-[136px_minmax(0,1fr)] items-center">
                <span className="flex min-w-0 items-center gap-2 pr-2 text-[13.5px] text-[#6b6b73]">
                  <TypeIcon type={f.type} />
                  <span className="truncate" title={f.name}>
                    {f.name}
                  </span>
                </span>
                <span className="flex min-w-0 items-center gap-2.5">
                  <FieldValue store={store} row={row} field={f} />
                </span>
              </div>
            ))}

          {!row.parentId && (
            <section aria-label="Podwiersze" className="mt-5 flex flex-col gap-2.5 border-t border-black/[.07] pt-5">
              <span className={LBL}>{childRows.length ? `Podwiersze · ${childRows.length}` : "Podwiersze"}</span>
              <div className="-mx-2 flex flex-col">
                {childRows.map((child) => {
                  const amount = shownNumber ? cellValue(child, shownNumber, rows) : null;
                  return (
                    <button key={child.id} type="button" onClick={() => onOpen(child.id)} className={cn(CHILD_ROW, "cursor-pointer outline-none hover:bg-black/[.04] focus-visible:ring-2 focus-visible:ring-[#3f7350]")}>
                      <PageIcon icon={child.icon} size={18} />
                      <span className="truncate">{rowTitle(child, fields)}</span>
                      {hasContent(child.body) && <span className="sr-only">, ma treść</span>}
                      <em className="ml-auto flex-none font-mono text-[12.5px] text-[#52525b] not-italic">{typeof amount === "number" ? formatNumber(amount, shownNumber?.config.number_format) : ""}</em>
                      <ChevronRight aria-hidden="true" className="size-3.5 flex-none text-[#6b6b73]" />
                    </button>
                  );
                })}
                <label className={cn(CHILD_ROW, "focus-within:shadow-[0_0_0_1px_#3f7350]")}>
                  <Plus aria-hidden="true" className="size-3.5 flex-none text-[#6b6b73]" />
                  <input
                    aria-label="Nowy podwiersz"
                    placeholder="Nowy podwiersz i Enter"
                    onKeyDown={(e) => {
                      if (e.key !== "Enter" || e.nativeEvent.isComposing) return;
                      e.preventDefault();
                      const input = e.currentTarget;
                      const name = input.value;
                      if (!name.trim()) return;
                      const result = store.addRow({ name, parentId: row.id });
                      input.value = "";
                      // Meanwhile the field may have moved to another row (isConnected) or got new text
                      void result.saved.then((ok) => {
                        if (!ok && input.isConnected && !input.value) input.value = name;
                      });
                    }}
                    className="h-8 min-w-0 flex-1 bg-transparent outline-none placeholder:text-[#6b6b73]"
                  />
                </label>
              </div>
            </section>
          )}
          <RowBody store={store} row={row} />
        </div>
      </div>
    </aside>
  );
}
