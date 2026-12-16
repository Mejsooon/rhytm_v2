"use client";

// Panel wiersza (CMPageRow, CMPageRowFull: .rp*): ikona, nazwa, kolumny, podwiersze i treść w tym samym edytorze co strona.
// Nie przyciemnia i nie blokuje strony obok. Pokazuje wierzch stosu z page-context: wiersz bazy z treści innego wiersza otwiera się
// w tym samym panelu, z powrotem do poprzedniego (r. 14).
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
const CHOWANIE_MS = 180;
const IKONA = "h-8 w-[30px] rounded-[6px] hover:bg-black/[.04] aria-disabled:cursor-default aria-disabled:opacity-35 [&_svg:not([class*='size-'])]:size-3.5";
const POLE =
  "min-w-0 rounded-[6px] bg-transparent text-[#18181b] outline-none placeholder:text-[#6b6b73] hover:bg-black/[.03] focus:bg-white focus:shadow-[0_0_0_1px_#3f7350]";
const PODWIERSZ = "flex min-h-9 items-center gap-2 rounded-[6px] px-2 text-left text-sm text-[#18181b]";

// `off` zostawia fokus na przycisku, gdy dojdzie się do brzegu listy
function IconButton({ label, off = false, onClick, children }: { label: string; off?: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <Button type="button" variant="ghost" size="icon-sm" aria-label={label} title={label} aria-disabled={off || undefined} onClick={onClick} className={IKONA}>
      {children}
    </Button>
  );
}

// Wartość zapisuje się po Enterze albo wyjściu z pola; Esc cofa wpisywanie
function FieldInput({ store, row, field, placeholder, focus = false, className }: { store: DatabaseStore; row: PageRow; field: PageField; placeholder?: string; focus?: boolean; className?: string }) {
  const [szkic, setSzkic] = useState<string | null>(null);
  const pole = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (focus) pole.current?.focus({ preventScroll: true });
  }, [focus]);
  function zapisz() {
    if (szkic === null) return;
    setSzkic(null);
    const w = parseCell(field, szkic);
    if (w.ok) void store.setCell(row.id, field.id, w.value);
    else toast.error(w.message, { id: "strony-pole" });
  }
  return (
    <input
      ref={pole}
      aria-label={field.isTitle ? "Nazwa wiersza" : field.name}
      placeholder={placeholder}
      value={szkic ?? editText(cellValue(row, field, store.rows), field)}
      onChange={(e) => setSzkic(e.target.value)}
      onBlur={zapisz}
      onKeyDown={(e) => {
        if (e.key === "Enter" && !e.nativeEvent.isComposing) {
          e.preventDefault();
          zapisz();
        }
        // preventDefault: ten Esc nie zamyka już panelu
        if (e.key === "Escape" && szkic !== null) {
          e.preventDefault();
          setSzkic(null);
        }
      }}
      className={cn(POLE, className)}
    />
  );
}

function FieldValue({ store, row, field: f }: { store: DatabaseStore; row: PageRow; field: PageField }) {
  const value = cellValue(row, f, store.rows);
  const miernik = <Meter value={value} field={f} rows={store.rows} className={cn(f.config.show === "bar" && "ml-2 w-[120px]")} />;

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
        {miernik}
      </>
    );
  }
  const href = f.type === "url" && typeof value === "string" ? linkHref(value) : null;
  const waskie = f.type === "number" || f.type === "date";
  return (
    <>
      <FieldInput
        store={store}
        row={row}
        field={f}
        placeholder={f.type === "date" ? "dd.mm.rrrr" : f.type === "url" ? "adres strony" : "puste"}
        className={cn("-ml-2 h-8 px-2 text-sm", waskie ? "field-sizing-content -mr-2 max-w-full min-w-14 flex-none font-mono text-[13px]" : "flex-1")}
      />
      {f.type === "number" && <span className="text-[13px] text-[#6b6b73]">{NUMBER_FORMAT_META[f.config.number_format ?? "plain"].unit.trim()}</span>}
      {miernik}
      {href && (
        <Button asChild variant="ghost" size="icon-sm" className={IKONA}>
          <a href={href} target="_blank" rel="noopener noreferrer" aria-label="Otwórz link" title="Otwórz link">
            <ExternalLink aria-hidden="true" />
          </a>
        </Button>
      )}
    </>
  );
}

// Ikona nad nazwą (.rp-ic) albo „Dodaj ikonę”
function RowIcon({ store, row }: { store: DatabaseStore; row: PageRow }) {
  const [otwarte, setOtwarte] = useState(false);
  useLayoutEffect(() => () => setOtwarte(false), []);
  return (
    <Popover open={otwarte} onOpenChange={setOtwarte}>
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
          onPick={(icon, opcje) => {
            void store.setIcon(row.id, icon);
            if (!opcje?.keepOpen) setOtwarte(false);
          }}
          onClose={() => setOtwarte(false)}
        />
      </PopoverContent>
    </Popover>
  );
}

// Treść wiersza. Użyj z key={row.id}. Edytor trzyma swój dokument, a zakłada się od nowa, gdy treść przyszła z serwera.
function RowBody({ store, row }: { store: DatabaseStore; row: PageRow }) {
  const ctx = usePageContext();
  const { loadRow } = ctx;
  const host = useEditorHost({ rowId: row.id });
  const obszar = useRef<HTMLElement>(null);
  const [start, setStart] = useState({ nr: 0, doc: row.body });
  const ostatnia = useRef<DocBlock[]>(row.body);
  // Bazy z treści wiersza czytamy przy otwarciu; do tego czasu ich bloki nie miałyby czego pokazać
  const [gotowe, setGotowe] = useState(() => ![...docRefs(row.body)].some((id) => !ctx.engine(id) && !ctx.subpage(id)));
  useBlockAnchor(obszar, gotowe);
  const zapisz = useEffectEvent((doc: DocBlock[]) => store.setBody(row.id, doc));
  const podmien = useEffectEvent((doc: DocBlock[]) => {
    ostatnia.current = doc;
    setStart((s) => ({ nr: s.nr + 1, doc }));
  });
  useEffect(() => {
    let aktualne = true;
    void loadRow(row.id).then((w) => {
      if (!aktualne) return;
      setGotowe(true);
      if (!w) return;
      // Baza albo podstrona, której treść nie wymienia (zerwany zapis, powrót z Kosza)
      const pelna = withOrphans(ostatnia.current, w.databases, w.pages);
      if (pelna.length === ostatnia.current.length) return;
      podmien(pelna);
      // Zapisana od razu: usunięcie dołożonej bazy ma wiedzieć, że była w treści
      zapisz(pelna);
    });
    return () => {
      aktualne = false;
    };
  }, [loadRow, row.id]);
  useEffect(() => {
    if (row.body !== ostatnia.current && stamp(row.body) !== stamp(ostatnia.current)) podmien(row.body);
  }, [row.body]);

  return (
    <section ref={obszar} aria-label="Treść" className="mt-5 border-t border-black/[.07] pt-5">
      {gotowe ? (
        <DocEditor
          key={start.nr}
          small
          initial={start.doc}
          host={host}
          ariaLabel="Treść wiersza"
          onChange={(doc) => {
            ostatnia.current = doc;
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
  const { panel: stos, order: kolejnosc, replaceRow, back, closePanel } = usePageContext();
  const wierzch = stos.at(-1);
  const poprzedniNaStosie = stos.at(-2);
  const store = useDatabase(wierzch?.databaseId ?? "");
  const pod = useDatabase(poprzedniNaStosie?.databaseId ?? "");
  const [full, setFull] = useState(false);
  if (full && !wierzch) setFull(false);
  if (!wierzch || !store) return null;
  const wierszPod = pod?.rows.find((r) => r.id === poprzedniNaStosie?.rowId);
  return (
    <Panel
      store={store}
      rowId={wierzch.rowId}
      focusName={wierzch.focusName === true}
      full={full}
      order={kolejnosc(wierzch.databaseId)}
      powrot={pod && wierszPod ? { nazwa: rowTitle(wierszPod, pod.fields), onClick: back } : null}
      onOpen={(rowId) => replaceRow({ databaseId: wierzch.databaseId, rowId })}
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
  powrot,
  onOpen,
  onFull,
  onClose,
  onGone,
}: {
  store: DatabaseStore;
  rowId: string;
  focusName: boolean;
  full: boolean;
  // Id widocznych wierszy i podwierszy po kolei: „2 z 9”, poprzedni i następny
  order: readonly string[];
  // Wiersz, w którego treści jest ta baza
  powrot: { nazwa: string; onClick: () => void } | null;
  onOpen: (id: string) => void;
  onFull: () => void;
  // Wołane po animacji chowania
  onClose: () => void;
  // Wiersz zniknął: usunięty albo zły adres
  onGone: () => void;
}) {
  const { rows, fields, flushBody } = store;
  const row = rows.find((r) => r.id === rowId);
  const panel = useRef<HTMLElement>(null);
  const otwierajacy = useRef<HTMLElement | null>(null);
  const [wjechal, setWjechal] = useState(false);
  // Wiersz, na którym panel się chowa; otwarcie innego w tym czasie wysuwa panel od nowa
  const [chowany, setChowany] = useState<string | null>(null);
  if (chowany !== null && chowany !== rowId) setChowany(null);
  const out = chowany !== null && chowany === rowId;

  // Fokus wchodzi do panelu przy otwarciu i zmianie wiersza, a po zamknięciu wraca tam, skąd panel otwarto
  const jest = row !== undefined;
  useEffect(() => {
    if (!jest || panel.current?.contains(document.activeElement)) return;
    if (document.activeElement instanceof HTMLElement && document.activeElement !== document.body) otwierajacy.current = document.activeElement;
    if (!focusName) panel.current?.focus({ preventScroll: true });
  }, [rowId, jest, focusName]);
  // Ostatnie znaki treści: zmiana wiersza, zamknięcie i wyjście ze strony
  useEffect(() => flushBody, [rowId, flushBody]);

  const koniec = useEffectEvent(() => onClose());
  const zniknal = useEffectEvent(() => onGone());
  useEffect(() => {
    if (!out) return;
    const bezRuchu = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    const t = setTimeout(
      () => {
        setChowany(null);
        koniec();
      },
      bezRuchu ? 0 : CHOWANIE_MS,
    );
    return () => clearTimeout(t);
  }, [out]);
  useEffect(() => {
    if (!jest) zniknal();
  }, [jest]);

  function zamknij() {
    setWjechal(false);
    setChowany(rowId);
    if (panel.current?.contains(document.activeElement)) otwierajacy.current?.focus({ preventScroll: true });
  }
  // Esc działa też przy fokusie w tabeli, ale nie wtedy, gdy zamyka pole, menu albo okno
  const esc = useEffectEvent((e: KeyboardEvent) => {
    if (e.key !== "Escape" || e.defaultPrevented || !row || out) return;
    const cel = e.target instanceof Element ? e.target : null;
    if (!panel.current?.contains(cel) && cel?.closest("input, textarea, select, [role=dialog], [role=menu], [role=listbox]")) return;
    e.preventDefault();
    zamknij();
  });
  useEffect(() => {
    const f = (e: KeyboardEvent) => esc(e);
    document.addEventListener("keydown", f);
    return () => document.removeEventListener("keydown", f);
  }, []);

  if (!row) return null;

  const tytul = titleField(fields);
  const rodzic = row.parentId ? rows.find((r) => r.id === row.parentId) : undefined;
  const podwiersze = childrenOf(row.id, rows);
  const at = order.indexOf(row.id);
  const poprzedni = at > 0 ? order[at - 1] : undefined;
  const nastepny = at >= 0 ? order[at + 1] : undefined;
  // Liczba obok podwiersza: pierwsza kwota, a bez niej pierwsza liczba
  const liczby = fields.filter((f) => f.type === "number");
  const liczba = liczby.find((f) => ["pln", "eur", "usd"].includes(f.config.number_format ?? "plain")) ?? liczby[0];

  return (
    <aside
      ref={panel}
      data-panel={row.id}
      tabIndex={-1}
      role="dialog"
      aria-label={`Wiersz: ${rowTitle(row, fields)}`}
      onAnimationEnd={(e) => {
        if (e.target === e.currentTarget && !out) setWjechal(true);
      }}
      onKeyDown={(e) => {
        // ↑ i ↓ przechodzą między wierszami, gdy fokus jest na panelu albo w jego nagłówku
        const cel = e.target as Element;
        if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || (cel !== e.currentTarget && !cel.closest("header"))) return;
        const id = e.key === "ArrowUp" ? poprzedni : e.key === "ArrowDown" ? nastepny : undefined;
        if (!id) return;
        e.preventDefault();
        onOpen(id);
      }}
      className={cn(
        "fixed inset-y-0 right-0 z-[46] flex w-[560px] max-w-full flex-col border-l border-black/[.07] bg-white shadow-[-12px_0_32px_rgba(0,0,0,.07)] outline-none",
        "transition-[width] duration-[260ms] ease-[cubic-bezier(.16,1,.3,1)] motion-reduce:animate-none motion-reduce:transition-none",
        full && "w-[calc(100%-240px)] shadow-none [html[data-sidebar=collapsed]_&]:w-[calc(100%-56px)]",
        out ? "pointer-events-none animate-[rp-out_.18s_cubic-bezier(.4,0,1,1)_both]" : !wjechal && "animate-[rp-in_.28s_cubic-bezier(.16,1,.3,1)_both]",
      )}
    >
      <header className="flex h-14 flex-none items-center gap-1 border-b border-black/[.07] px-4">
        <IconButton label="Zamknij panel" onClick={zamknij}>
          <X aria-hidden="true" />
        </IconButton>
        <IconButton label={full ? "Zmniejsz panel" : "Na cały ekran"} onClick={onFull}>
          <Maximize2 aria-hidden="true" />
        </IconButton>
        <span className="kk ml-2 truncate text-[#6b6b73]">{`:: ${store.title || "Baza danych"}${at >= 0 ? ` · ${at + 1} z ${order.length}` : ""}`}</span>
        <span className="ml-auto flex gap-1">
          <IconButton label="Poprzedni wiersz" off={!poprzedni} onClick={() => poprzedni && onOpen(poprzedni)}>
            <ChevronUp aria-hidden="true" />
          </IconButton>
          <IconButton label="Następny wiersz" off={!nastepny} onClick={() => nastepny && onOpen(nastepny)}>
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
          {(rodzic || powrot) && (
            <button
              type="button"
              onClick={() => (rodzic ? onOpen(rodzic.id) : powrot?.onClick())}
              className="mb-1 -ml-1.5 flex h-7 max-w-full cursor-pointer items-center gap-1 self-start rounded-[6px] pr-2 pl-1 text-[13px] text-[#52525b] outline-none hover:bg-black/[.04] focus-visible:ring-2 focus-visible:ring-[#3f7350]"
            >
              <ChevronLeft aria-hidden="true" className="size-3.5 flex-none" />
              <span className="truncate">{rodzic ? rowTitle(rodzic, fields) : powrot?.nazwa}</span>
            </button>
          )}
          <RowIcon store={store} row={row} />
          {tytul && (
            <FieldInput
              store={store}
              row={row}
              field={tytul}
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
              <span className={LBL}>{podwiersze.length ? `Podwiersze · ${podwiersze.length}` : "Podwiersze"}</span>
              <div className="-mx-2 flex flex-col">
                {podwiersze.map((k) => {
                  const ile = liczba ? cellValue(k, liczba, rows) : null;
                  return (
                    <button key={k.id} type="button" onClick={() => onOpen(k.id)} className={cn(PODWIERSZ, "cursor-pointer outline-none hover:bg-black/[.04] focus-visible:ring-2 focus-visible:ring-[#3f7350]")}>
                      <PageIcon icon={k.icon} size={18} />
                      <span className="truncate">{rowTitle(k, fields)}</span>
                      {hasContent(k.body) && <span className="sr-only">, ma treść</span>}
                      <em className="ml-auto flex-none font-mono text-[12.5px] text-[#52525b] not-italic">{typeof ile === "number" ? formatNumber(ile, liczba?.config.number_format) : ""}</em>
                      <ChevronRight aria-hidden="true" className="size-3.5 flex-none text-[#6b6b73]" />
                    </button>
                  );
                })}
                <label className={cn(PODWIERSZ, "focus-within:shadow-[0_0_0_1px_#3f7350]")}>
                  <Plus aria-hidden="true" className="size-3.5 flex-none text-[#6b6b73]" />
                  <input
                    aria-label="Nowy podwiersz"
                    placeholder="Nowy podwiersz i Enter"
                    onKeyDown={(e) => {
                      if (e.key !== "Enter" || e.nativeEvent.isComposing) return;
                      e.preventDefault();
                      const pole = e.currentTarget;
                      const nazwa = pole.value;
                      if (!nazwa.trim()) return;
                      const w = store.addRow({ name: nazwa, parentId: row.id });
                      pole.value = "";
                      // Pole mogło w tym czasie przejść na inny wiersz (isConnected) albo dostać nowy tekst
                      void w.saved.then((ok) => {
                        if (!ok && pole.isConnected && !pole.value) pole.value = nazwa;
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
