"use client";

// Tabela strony (CMPage, CMPageRows, CMPageWide): nagłówki z edycją, przesuwaniem i szerokością kolumn, wiersze z
// podwierszami, pola nowego wiersza i pasek przewijania pod tabelą. Sam wiersz jest w page-grid-row.
import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type RefObject } from "react";
import { flushSync } from "react-dom";
import { Check, Minus, Plus } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Popover, PopoverAnchor, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import {
  boardField,
  canNest,
  childrenOf,
  columnMax,
  columnWidth,
  draftErrors,
  draftWithType,
  emptyDraft,
  isRowSelected,
  linkField,
  MAX_WIDTH,
  MIN_WIDTH,
  rowTitle,
  toggleRow,
  typeLabel,
  visibleFields,
  type PageField,
  type PageRow,
  type PageTree,
  type TreeNode,
} from "../page-model";
import type { PageStore } from "../use-page-store";
import { ColumnEdit } from "./column-edit";
import { BLAD, ColumnNew } from "./column-new";
import { StoreContext } from "./option-menu";
import { GridRow, PTASZEK_WIERSZA } from "./page-grid-row";
import { KK } from "./page-masthead";
import { TypeIcon } from "./parts";

// Miejsce na pole zaznaczania przed pierwszą kolumną
const MARGINES = 28;
// Do tylu wierszy głównych tabela jest cała. W większej rysuje się tylko OKIENKO wokół widocznego miejsca, bo przy tysiącach
// wierszy na ekranie przeglądarka potrzebuje sekund na każdą zmianę; resztę zastępują puste wiersze tej samej wysokości.
const CALA = 200;
const OKIENKO = 120;
const ZAPAS = 40;
const wysokosc = (n: TreeNode) => 44 + (n.open ? n.children.length * 44 + 38 : 0);
const suma = (nodes: TreeNode[]) => nodes.reduce((s, n) => s + wysokosc(n), 0);
const BRAK: PageRow[] = [];
const OKNO = "max-h-[var(--radix-popover-content-available-height)] overflow-y-auto rounded-[10px] border-black/[.07]";
const POLE_NOWEGO = "h-8 min-w-0 border-0 bg-transparent p-0 text-[14px] text-[#18181b] outline-none placeholder:text-[#6b6b73]";
const LINK = "cursor-pointer rounded-[4px] border-0 bg-transparent p-0 font-medium text-[#3f7350] outline-none hover:underline focus-visible:shadow-focus";

export function PageGrid({
  store,
  tree,
  expanded,
  onExpanded,
  selected,
  onSelected,
  panelRowId,
  onOpen,
  onDelete,
  newColumn,
  onNewColumn,
  addRef,
  onClearSearch,
  onImport,
}: {
  store: PageStore;
  tree: PageTree;
  expanded: ReadonlySet<string>;
  onExpanded: (ids: ReadonlySet<string>) => void;
  selected: ReadonlySet<string>;
  onSelected: (ids: ReadonlySet<string>) => void;
  panelRowId: string | null;
  onOpen: (id: string) => void;
  onDelete: (id: string) => void;
  // Okienko „Nowa kolumna”; otwiera je też przycisk w nagłówku strony
  newColumn: boolean;
  onNewColumn: (open: boolean) => void;
  // Pole „Nowy wiersz”
  addRef: RefObject<HTMLInputElement | null>;
  onClearSearch: () => void;
  onImport: () => void;
}) {
  const { page, fields, rows, settings } = store;
  const kolumny = visibleFields(fields, settings);
  const podwiersze = canNest(page);
  const jestPodwiersz = rows.some((r) => r.parentId !== null);
  const szerokosc = MARGINES + kolumny.reduce((s, f) => s + columnWidth(f, settings), 0) + 52 + (podwiersze ? 80 : 164);
  const span = kolumny.length + 2;
  // Paski liczą się do największej wartości w kolumnie, więc jej zmiana odświeża wszystkie wiersze
  const maksima = kolumny.map((f) => (f.type === "number" && (f.config.show ?? "num") !== "num" ? columnMax(f, rows) : "")).join("|");

  // ---------- Przewijanie w poziomie ----------
  const tabela = useRef<HTMLDivElement>(null);
  const pasek = useRef<HTMLDivElement>(null);
  // Przewinięcie ustawione przez nas: jego zdarzenie nie wraca do drugiego elementu, bo przerwałoby płynny ruch
  const echo = useRef<{ el: HTMLElement; left: number } | null>(null);
  const zsynchronizuj = (z: HTMLElement, drugi: HTMLElement | null) => {
    if (echo.current?.el === z && Math.abs(echo.current.left - z.scrollLeft) <= 1) {
      echo.current = null;
      return;
    }
    if (!drugi || Math.abs(drugi.scrollLeft - z.scrollLeft) <= 1) return;
    drugi.scrollLeft = z.scrollLeft;
    echo.current = { el: drugi, left: drugi.scrollLeft };
  };
  // Nowa kolumna i jej okienko są na końcu, więc tabela tam dojeżdża. Kolumny z importu i z „Cofnij” jej nie ruszają.
  const dodawana = useRef(false);
  const ileKolumn = fields.length;
  const poprzednio = useRef(ileKolumn);
  useEffect(() => {
    const dodana = dodawana.current && ileKolumn > poprzednio.current;
    if (dodana) dodawana.current = false;
    poprzednio.current = ileKolumn;
    const el = tabela.current;
    if (!el || (!dodana && !newColumn) || el.scrollWidth <= el.clientWidth) return;
    el.scrollTo({ left: el.scrollWidth, behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  }, [ileKolumn, newColumn]);

  // ---------- Okienko, przesuwanie i szerokość kolumny ----------
  const [edytowana, setEdytowana] = useState<{ id: string; doPrawej: boolean } | null>(null);
  const [przesuwana, setPrzesuwana] = useState<{ id: string; to: number } | null>(null);
  const [rozciagana, setRozciagana] = useState<string | null>(null);
  const upuszczono = useRef(0);
  const przerwij = useRef<(() => void) | null>(null);
  // Wyjście ze strony w trakcie ruchu albo z otwartym okienkiem
  useLayoutEffect(
    () => () => {
      przerwij.current?.();
      setEdytowana(null);
    },
    [],
  );
  const sluchaj = (ruch: (e: PointerEvent) => void, koniec: (anulowane: boolean) => void) => {
    const nasluch = new AbortController();
    const zakoncz = (anulowane: boolean) => {
      nasluch.abort();
      document.body.style.cursor = "";
      przerwij.current = null;
      koniec(anulowane);
    };
    window.addEventListener("pointermove", ruch, { signal: nasluch.signal });
    window.addEventListener("pointerup", () => zakoncz(false), { signal: nasluch.signal });
    window.addEventListener("pointercancel", () => zakoncz(true), { signal: nasluch.signal });
    // Esc przerywa sam ruch: nie zamyka panelu ani nie odznacza wierszy
    window.addEventListener(
      "keydown",
      (e) => {
        if (e.key !== "Escape") return;
        e.preventDefault();
        e.stopPropagation();
        zakoncz(true);
        // Puszczenie przycisku myszy da jeszcze klik w nagłówek
        upuszczono.current = Infinity;
        window.addEventListener("pointerup", () => (upuszczono.current = Date.now()), { once: true });
      },
      { signal: nasluch.signal, capture: true },
    );
    przerwij.current = () => zakoncz(true);
  };
  // Miejsce docelowe liczy się ze środków nagłówków; ruch krótszy niż 6 px to zwykły klik
  const chwyc = (f: PageField) => (e: ReactPointerEvent) => {
    if (e.button !== 0) return;
    const x0 = e.clientX;
    const skad = kolumny.indexOf(f);
    let to: number | null = null;
    let x = x0;
    let klatka = 0;
    const ustawMiejsce = () => {
      const n = [...(tabela.current?.querySelectorAll("thead th") ?? [])].slice(0, kolumny.length).filter((th) => {
        const r = th.getBoundingClientRect();
        return r.left + r.width / 2 < x;
      }).length;
      if (n === to) return;
      to = n;
      setEdytowana(null);
      setPrzesuwana({ id: f.id, to: n });
    };
    // Przy krawędzi tabela jedzie dalej, także gdy mysz stoi
    const przewijaj = () => {
      const el = tabela.current;
      if (!el) return;
      const ramka = el.getBoundingClientRect();
      const bylo = el.scrollLeft;
      if (x > ramka.right - 40) el.scrollLeft += 12;
      if (x < ramka.left + 40) el.scrollLeft -= 12;
      if (el.scrollLeft !== bylo) ustawMiejsce();
      klatka = requestAnimationFrame(przewijaj);
    };
    sluchaj(
      (m) => {
        x = m.clientX;
        if (to === null && Math.abs(x - x0) < 6) return;
        document.body.style.cursor = "grabbing";
        ustawMiejsce();
        if (!klatka) przewijaj();
      },
      (anulowane) => {
        cancelAnimationFrame(klatka);
        if (to === null) return;
        upuszczono.current = Date.now();
        setPrzesuwana(null);
        if (!anulowane) void store.moveField(f.id, to > skad ? to - 1 : to);
      },
    );
  };
  const rozciagnij = (f: PageField) => (e: ReactPointerEvent<HTMLElement>) => {
    if (e.button !== 0) return;
    e.preventDefault();
    const x0 = e.clientX;
    const w0 = columnWidth(f, settings);
    document.body.style.cursor = "col-resize";
    setRozciagana(f.id);
    setEdytowana(null);
    sluchaj(
      (m) => m.clientX !== x0 && store.setWidth(f.id, w0 + m.clientX - x0),
      (anulowane) => {
        setRozciagana(null);
        if (anulowane) store.setWidth(f.id, settings.column_widths[f.id] ?? null);
      },
    );
  };
  // Podświetlenie całej kolumny stylem, żeby ruch myszy nie renderował wierszy
  let stylRuchu = "";
  if (przesuwana) {
    const skad = kolumny.findIndex((f) => f.id === przesuwana.id);
    const kolumna = (n: number) => `[data-tabela="${page.id}"] tr:not([data-szeroki])>:nth-child(${n + 1})`;
    stylRuchu = `${kolumna(skad)}{background:#f4f4f5!important}${kolumna(skad)}>*{opacity:.45}`;
    if (przesuwana.to !== skad && przesuwana.to !== skad + 1) {
      stylRuchu += przesuwana.to === kolumny.length ? `${kolumna(kolumny.length - 1)}{box-shadow:inset -2px 0 0 #3f7350}` : `${kolumna(przesuwana.to)}{box-shadow:inset 2px 0 0 #3f7350}`;
    }
  }

  // ---------- Wiersze ----------
  const cialo = useRef<HTMLTableSectionElement>(null);
  const duza = tree.nodes.length > CALA;
  const [poczatek, setPoczatek] = useState(0);
  const od = duza ? Math.min(poczatek, tree.nodes.length - OKIENKO) : 0;
  const doo = duza ? od + OKIENKO : tree.nodes.length;
  // Wiersz otwarty w panelu (⌘K, Kalendarz, strzałki) ma być widoczny w tabeli
  const [pokazany, setPokazany] = useState<string | null>(null);
  if (pokazany !== panelRowId) {
    setPokazany(panelRowId);
    const i = tree.nodes.findIndex((n) => n.row.id === panelRowId || n.children.some((k) => k.id === panelRowId));
    if (i >= 0 && (i < od || i >= doo)) setPoczatek(Math.max(0, i - ZAPAS));
  }
  useEffect(() => {
    if (panelRowId) tabela.current?.querySelector(`[data-wiersz="${panelRowId}"] td`)?.scrollIntoView?.({ block: "nearest", inline: "nearest" });
  }, [panelRowId]);
  // Pusty wiersz zbliża się do ekranu: okienko przechodzi na wiersz, który jest teraz u góry
  const przesunOkienko = useEffectEvent(() => {
    let y = -(cialo.current?.getBoundingClientRect().top ?? 0);
    let i = 0;
    while (i < tree.nodes.length - 1 && y > 0) y -= wysokosc(tree.nodes[i++]);
    const nowy = Math.max(0, i - ZAPAS);
    if (nowy === od) return;
    // Pole w komórce zapisuje się przy wyjściu, a za chwilę może zniknąć
    if (document.activeElement instanceof HTMLInputElement && document.activeElement.closest("[data-wiersz]")) document.activeElement.blur();
    setPoczatek(nowy);
  });
  useEffect(() => {
    if (!duza || !cialo.current) return;
    const obserwator = new IntersectionObserver((w) => w.some((x) => x.isIntersecting) && przesunOkienko(), { rootMargin: "400px" });
    cialo.current.querySelectorAll("[data-odstep]").forEach((el) => obserwator.observe(el));
    return () => obserwator.disconnect();
  }, [duza, od]);

  const wszystkie = tree.nodes.length > 0 && tree.nodes.every((n) => selected.has(n.row.id));
  const jakies = tree.nodes.some((n) => isRowSelected(n.row, selected) || (n.open && n.children.some((k) => isRowSelected(k, selected))));

  // Wiersze pomijają zmianę tych funkcji (memo), więc stan czytają stąd
  const biezace = useRef({ rows, expanded, selected, onExpanded, onSelected, onOpen, onDelete });
  useLayoutEffect(() => {
    biezace.current = { rows, expanded, selected, onExpanded, onSelected, onOpen, onDelete };
  });
  const [czynnosci] = useState(() => {
    const expand = (id: string, on: boolean) => {
      const nowe = new Set(biezace.current.expanded);
      if (on) nowe.add(id);
      else nowe.delete(id);
      biezace.current.onExpanded(nowe);
    };
    return {
      expand,
      open: (id: string) => biezace.current.onOpen(id),
      remove: (id: string) => biezace.current.onDelete(id),
      select: (row: PageRow) => biezace.current.onSelected(toggleRow(row, biezace.current.selected, biezace.current.rows)),
      addSub(id: string) {
        flushSync(() => expand(id, true));
        document.getElementById(`podwiersz-${id}`)?.focus();
      },
    };
  });

  const [nazwa, setNazwa] = useState("");
  const [blad, setBlad] = useState<string | null>(null);
  // Dodany wiersz, którego filtr albo szukanie nie pokazuje
  const [dodany, setDodany] = useState<string | null>(null);
  const schowany = tree.narrowed && !tree.nodes.some((n) => n.row.id === dodany) ? rows.find((r) => r.id === dodany) : undefined;

  return (
    <StoreContext value={store}>
      {stylRuchu && <style>{stylRuchu}</style>}
      <div
        ref={tabela}
        tabIndex={-1}
        onScroll={(e) => zsynchronizuj(e.currentTarget, pasek.current)}
        className="overflow-x-auto overflow-y-hidden outline-none [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        <table
          data-tabela={page.id}
          data-zaznaczanie={jakies}
          aria-label={page.title || "Bez tytułu"}
          className="group/tabela table-fixed border-collapse text-[14px] leading-5"
          style={{ width: `max(100%, ${szerokosc}px)` }}
        >
          <thead>
            <tr className="group/wiersz">
              {kolumny.map((f, i) => {
                const otwarta = edytowana?.id === f.id;
                const kierunek = settings.sort[0]?.field_id === f.id ? settings.sort[0].dir : null;
                return (
                  <th
                    key={f.id}
                    scope="col"
                    aria-sort={kierunek ? (kierunek === "asc" ? "ascending" : "descending") : undefined}
                    className={cn("group/th relative h-10 border-b border-black/[.07] bg-[#fafafa] pr-2.5 pl-1 text-left font-medium whitespace-nowrap", i === 0 && "pl-11")}
                    style={{ width: columnWidth(f, settings) + (i === 0 ? MARGINES : 0) }}
                  >
                    {i === 0 && rows.length > 0 && (
                      <button
                        type="button"
                        role="checkbox"
                        aria-checked={wszystkie ? true : jakies ? "mixed" : false}
                        aria-label="Zaznacz wszystkie widoczne wiersze"
                        onClick={() => onSelected(new Set(wszystkie ? [] : tree.nodes.map((n) => n.row.id)))}
                        className={PTASZEK_WIERSZA}
                      >
                        {wszystkie ? <Check aria-hidden="true" className="size-3" /> : jakies && <Minus aria-hidden="true" className="size-3" />}
                      </button>
                    )}
                    <Popover open={otwarta} onOpenChange={(o) => !o && setEdytowana(null)}>
                      <PopoverAnchor asChild>
                        <button
                          type="button"
                          title="Kliknij, żeby edytować. Przeciągnij, żeby przesunąć."
                          aria-label={`Edytuj kolumnę: ${f.name}${kierunek ? (kierunek === "asc" ? ", sortowanie rosnąco" : ", sortowanie malejąco") : ""}`}
                          aria-haspopup="dialog"
                          aria-expanded={otwarta}
                          data-naglowek={f.id}
                          data-fokus=""
                          onPointerDown={chwyc(f)}
                          onClick={(e) => {
                            // Klik po upuszczeniu kolumny
                            if (Date.now() - upuszczono.current < 250) return;
                            const th = e.currentTarget.getBoundingClientRect();
                            const ramka = tabela.current!.getBoundingClientRect();
                            setEdytowana(otwarta ? null : { id: f.id, doPrawej: (th.left - ramka.left) / ramka.width > 0.6 });
                          }}
                          className={cn(
                            "flex h-8 w-full cursor-pointer items-center gap-[7px] overflow-hidden rounded-[6px] border-0 bg-transparent px-2 text-left font-mono text-[11px] font-medium tracking-[.07em] text-[#6b6b73] uppercase outline-none select-none hover:bg-black/[.04] hover:text-[#18181b] focus-visible:shadow-[inset_0_0_0_2px_#3f7350] aria-expanded:bg-black/[.06] aria-expanded:text-[#18181b]",
                            przesuwana && "cursor-grabbing",
                          )}
                        >
                          <TypeIcon type={f.type} className="text-[#6b6b73]" />
                          <span className="min-w-0 truncate">{f.name}</span>
                          {kierunek && (
                            <span aria-hidden="true" className="ml-auto text-[#18181b]">
                              {kierunek === "asc" ? "↑" : "↓"}
                            </span>
                          )}
                        </button>
                      </PopoverAnchor>
                      <PopoverContent
                        align={edytowana?.doPrawej ? "end" : "start"}
                        sideOffset={10}
                        collisionPadding={8}
                        aria-label={`Kolumna „${f.name}”`}
                        // Klik w ten sam nagłówek zamyka okienko sam
                        onInteractOutside={(e) => (e.target as Element).closest?.(`[data-naglowek="${f.id}"]`) && e.preventDefault()}
                        onCloseAutoFocus={(e) => {
                          e.preventDefault();
                          if (document.activeElement === document.body) document.querySelector<HTMLElement>(`[data-naglowek="${f.id}"]`)?.focus();
                        }}
                        className={cn(OKNO, "w-[288px] p-3")}
                      >
                        <ColumnEdit store={store} field={f} onClose={() => setEdytowana(null)} />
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
                      onPointerDown={rozciagnij(f)}
                      onDoubleClick={() => store.setWidth(f.id, null)}
                      onKeyDown={(e) => {
                        const krok = e.key === "ArrowRight" ? 16 : e.key === "ArrowLeft" ? -16 : 0;
                        if (!krok) return;
                        e.preventDefault();
                        store.setWidth(f.id, columnWidth(f, settings) + krok);
                      }}
                      className={cn(
                        // 14 px: margines nagłówka i początek następnego, więc nie zabiera kliknięcia żadnemu z nich
                        "absolute inset-y-0 -right-1 z-[1] w-3.5 cursor-col-resize touch-none outline-none after:absolute after:inset-y-2 after:right-1 after:w-0.5 after:rounded-[1px] group-hover/th:after:bg-black/[.12] hover:after:inset-y-0 hover:after:bg-[#3f7350]! focus-visible:after:inset-y-0 focus-visible:after:bg-[#3f7350]!",
                        rozciagana === f.id && "after:inset-y-0 after:bg-[#3f7350]!",
                      )}
                    />
                  </th>
                );
              })}
              <th className="w-[52px] border-b border-black/[.07] bg-[#fafafa] pr-3 pl-1 text-left">
                <Popover open={newColumn} onOpenChange={onNewColumn}>
                  <PopoverTrigger asChild>
                    <button
                      type="button"
                      aria-label="Dodaj kolumnę"
                      className="grid size-8 cursor-pointer place-items-center rounded-[6px] border border-dashed border-black/10 bg-white text-[#6b6b73] outline-none hover:border-solid hover:border-[#a1a1aa] hover:text-[#18181b] focus-visible:shadow-focus aria-expanded:border-solid aria-expanded:border-[#a1a1aa] aria-expanded:text-[#18181b]"
                    >
                      <Plus aria-hidden="true" className="size-3.5" />
                    </button>
                  </PopoverTrigger>
                  <PopoverContent
                    align={szerokosc < 560 ? "start" : "end"}
                    sideOffset={10}
                    collisionPadding={8}
                    aria-label="Nowa kolumna"
                    // Przycisk „Kolumna” w nagłówku strony sam zamyka to okienko
                    onInteractOutside={(e) => (e.target as Element).closest?.("[data-nowa-kolumna]") && e.preventDefault()}
                    className={cn(OKNO, "w-[400px] p-4")}
                  >
                    <ColumnNew store={store} onAdd={() => (dodawana.current = true)} onClose={() => onNewColumn(false)} />
                  </PopoverContent>
                </Popover>
              </th>
              <td className="border-b border-black/[.07] bg-[#fafafa]" />
            </tr>
          </thead>
          <tbody ref={cialo}>
            {od > 0 && <Odstep px={suma(tree.nodes.slice(0, od))} span={span} />}
            {/* flatMap: klucze wierszy na jednej liście, więc przy sortowaniu wiersz się przenosi, a nie powstaje od nowa */}
            {tree.nodes.slice(od, doo).flatMap(({ row, children, open }) => {
              const wspolne = { store, fields: kolumny, maksima, actions: czynnosci, nesting: podwiersze, gap: jestPodwiersz };
              return [
                <GridRow key={row.id} {...wspolne} row={row} kids={childrenOf(row.id, rows)} open={open} selected={isRowSelected(row, selected)} current={panelRowId === row.id} />,
                ...(open && podwiersze
                  ? [
                      ...children.map((k) => <GridRow key={k.id} {...wspolne} row={k} kids={BRAK} open={false} selected={isRowSelected(k, selected)} current={panelRowId === k.id} />),
                      <NowyPodwiersz key={`nowy-${row.id}`} store={store} parent={row} span={span} />,
                    ]
                  : []),
              ];
            })}
            {doo < tree.nodes.length && <Odstep px={suma(tree.nodes.slice(doo))} span={span} />}
            {rows.length > 0 && !tree.nodes.length && (
              <tr data-szeroki="">
                <td colSpan={span} className="p-0">
                  <NoMatch onClear={onClearSearch} />
                </td>
              </tr>
            )}
            <tr data-szeroki="">
              <td colSpan={span} className="h-11 border-t border-black/[.07] bg-[#fcfcfb] px-6">
                <label className="sticky left-6 flex w-fit items-center gap-3.5 text-[#6b6b73]">
                  <Plus aria-hidden="true" className="size-3.5 flex-none" />
                  <input
                    ref={addRef}
                    value={nazwa}
                    maxLength={500}
                    placeholder="Nowy wiersz: wpisz nazwę i Enter"
                    aria-label="Nowy wiersz"
                    aria-invalid={!!blad}
                    onChange={(e) => {
                      setNazwa(e.target.value);
                      setBlad(null);
                    }}
                    onKeyDown={(e) => {
                      if (e.key !== "Enter") return;
                      e.preventDefault();
                      const w = store.addRow(nazwa);
                      setBlad(w.ok ? null : w.message);
                      if (!w.ok) return;
                      setNazwa("");
                      setDodany(w.id);
                      void w.saved.then((ok) => !ok && setNazwa((teraz) => teraz || nazwa));
                    }}
                    className={cn(POLE_NOWEGO, "w-[480px]")}
                  />
                </label>
                {blad && (
                  <span role="alert" className={cn(BLAD, "-mt-1.5 mb-2 block pl-7")}>
                    {blad}
                  </span>
                )}
                <span role="status" className="-mt-1.5 mb-2 block pl-7 text-[12px] leading-4 text-[#52525b] empty:hidden">
                  {schowany && !blad && (
                    <>
                      {`Wiersz „${rowTitle(schowany, fields)}” jest w tabeli, ale ukrywa go szukanie albo filtr. `}
                      <button type="button" onClick={onClearSearch} className={LINK}>
                        Pokaż wszystkie
                      </button>
                    </>
                  )}
                </span>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <div
        ref={pasek}
        aria-hidden="true"
        tabIndex={-1}
        onScroll={(e) => zsynchronizuj(e.currentTarget, tabela.current)}
        className="mx-3 overflow-x-auto overflow-y-hidden [&::-webkit-scrollbar]:h-3.5 [&::-webkit-scrollbar-thumb]:rounded-[7px] [&::-webkit-scrollbar-thumb]:border-4 [&::-webkit-scrollbar-thumb]:border-solid [&::-webkit-scrollbar-thumb]:border-white [&::-webkit-scrollbar-thumb]:bg-[#c4c4cc] [&::-webkit-scrollbar-thumb]:bg-clip-padding [&::-webkit-scrollbar-thumb:hover]:bg-[#8f8f98]"
      >
        <i className="block h-px" style={{ width: szerokosc - 24 }} />
      </div>
      {rows.length === 0 && <PustaTabela store={store} onImport={onImport} />}
    </StoreContext>
  );
}

function Odstep({ px, span }: { px: number; span: number }) {
  return (
    <tr data-szeroki="" data-odstep="" aria-hidden="true">
      <td colSpan={span} className="p-0" style={{ height: px }} />
    </tr>
  );
}

// Szukanie albo filtr nic nie zostawiły; to samo w Kartach i na Tablicy
export function NoMatch({ onClear }: { onClear: () => void }) {
  return (
    <p className="m-0 flex h-24 items-center justify-center gap-1 text-[14px] text-[#52525b]">
      Żaden wiersz nie pasuje.
      <button type="button" onClick={onClear} className={LINK}>
        Wyczyść szukanie i filtry
      </button>
    </p>
  );
}

function NowyPodwiersz({ store, parent, span }: { store: PageStore; parent: PageRow; span: number }) {
  const [nazwa, setNazwa] = useState("");
  return (
    <tr data-szeroki="">
      <td colSpan={span} className="h-[38px] border-t border-black/[.07] pl-[100px]">
        <label className="flex w-fit items-center gap-2.5 text-[#6b6b73]">
          <Plus aria-hidden="true" className="size-3.5 flex-none" />
          <input
            id={`podwiersz-${parent.id}`}
            value={nazwa}
            maxLength={500}
            placeholder="Nowy podwiersz i Enter"
            aria-label={`Nowy podwiersz w: ${rowTitle(parent, store.fields)}`}
            onChange={(e) => setNazwa(e.target.value)}
            onKeyDown={(e) => {
              if (e.key !== "Enter") return;
              e.preventDefault();
              if (!nazwa.trim()) return;
              const w = store.addRow(nazwa, parent.id);
              if (!w.ok) return;
              setNazwa("");
              void w.saved.then((ok) => !ok && setNazwa((teraz) => teraz || nazwa));
            }}
            className={cn(POLE_NOWEGO, "w-[420px]")}
          />
        </label>
      </td>
    </tr>
  );
}

// Pusta strona (CMPageEmpty): cztery kolumny jednym kliknięciem i import
function PustaTabela({ store, onImport }: { store: PageStore; onImport: () => void }) {
  const szybkie = (["url", "status", "date", "rating"] as const).filter((t) => !store.fields.some((f) => f.type === t));
  return (
    <div className="flex flex-col items-center gap-2 border-t border-black/[.07] px-6 pt-10 pb-11 text-center">
      <span className={cn(KK, "mb-1")}>:: pusta tabela</span>
      <b className="text-[16px] leading-5 font-semibold">Wpisz pierwszy wiersz albo zacznij od kolumn</b>
      <span className="text-[13px] leading-[18px] text-[#52525b]">{`Najczęściej przydają się te cztery.${linkField(store.fields) || boardField(store.fields) ? "" : " Link i Status odblokują też nowy widok."}`}</span>
      {szybkie.length > 0 && (
        <div className="mt-2 mb-1.5 flex flex-wrap justify-center gap-2">
          {szybkie.map((t) => (
            <Button
              key={t}
              variant="outline"
              onClick={() => {
                const draft = draftWithType({ ...emptyDraft(), name: typeLabel(t) }, t, null, []);
                const zajeta = draftErrors(draft, store.fields).name;
                if (zajeta) toast.error(zajeta, { id: "strony-blad" });
                else void store.addField(draft);
              }}
              className="h-8 gap-1.5 rounded-[6px] border-black/10 bg-white px-3 text-[14px] text-[#3f3f46] hover:bg-black/[.04] has-[>svg]:px-3"
            >
              <TypeIcon type={t} className="text-[#6b6b73]" />
              {typeLabel(t)}
            </Button>
          ))}
        </div>
      )}
      <span className="text-[12px] leading-4 text-[#52525b]">
        Masz już dane w arkuszu?{" "}
        <button type="button" onClick={onImport} className={LINK}>
          Zaimportuj CSV
        </button>
      </span>
    </div>
  );
}
