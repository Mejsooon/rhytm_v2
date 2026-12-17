"use client";

// Widok Tabela (CMPageRows, CMPageWide): nagłówki z edycją, przesuwaniem i szerokością kolumn, wiersze z podwierszami,
// pola nowego wiersza, suma pod kolumną i pasek przewijania pod tabelą. Sam wiersz jest w page-grid-row.
// Przy grupowaniu (CMPageGroup) wszystko stoi w jednej tabeli: nagłówki kolumn są pod każdą rozwiniętą grupą.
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
import { GridRow, MALY, MARGINES, PTASZEK_WIERSZA } from "./page-grid-row";
import { OKIENKO, OptionPill, TypeIcon } from "./parts";
import { useDrag } from "./use-drag";

// Do tylu pozycji (wierszy głównych, a przy grupowaniu też nagłówków i sum) tabela jest cała. W większej rysuje się tylko OKNO wokół widocznego miejsca, bo przy tysiącach
// wierszy na ekranie przeglądarka potrzebuje sekund na każdą zmianę; resztę zastępują puste wiersze tej samej wysokości.
const CALA = 200;
const OKNO = 120;
const ZAPAS = 40;
type Pozycja = { rodzaj: "wiersz"; node: TreeNode } | { rodzaj: "grupa" | "kolumny" | "nowy" | "suma"; grupa: RowGroup };
const WYSOKOSC = { grupa: 58, kolumny: 40, nowy: 44, suma: 38 };
const wysokosc = (p: Pozycja) => (p.rodzaj !== "wiersz" ? WYSOKOSC[p.rodzaj] : 44 + (p.node.open ? p.node.children.length * 44 + 38 : 0));
const razem = (pozycje: Pozycja[]) => pozycje.reduce((s, p) => s + wysokosc(p), 0);
const BRAK: PageRow[] = [];
// Miejsce na „+” za ostatnią kolumną
const DODAJ = 48;
const POLE_NOWEGO = "h-8 min-w-0 border-0 bg-transparent p-0 text-[14px] text-[#18181b] outline-none placeholder:text-[#6b6b73]";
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
  // null = bez grupowania
  grouped: GroupedRows | null;
  expanded: ReadonlySet<string>;
  onExpanded: (ids: ReadonlySet<string>) => void;
  selected: ReadonlySet<string>;
  onSelected: (ids: ReadonlySet<string>) => void;
  panelRowId: string | null;
  onOpen: (id: string) => void;
  // Wiersz z pola pod tabelą albo w grupie
  onAdd: (name: string, values?: Record<string, CellValue>) => ReturnType<DatabaseStore["addRow"]>;
  onClearSearch: () => void;
}) {
  const { id: bazaId, fields, rows, settings } = store;
  const kolumny = visibleFields(fields, settings);
  const jestPodwiersz = rows.some((r) => r.parentId !== null);
  const szerokosc = MARGINES + kolumny.reduce((s, f) => s + columnWidth(f, settings), 0) + DODAJ;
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
  // Nagłówki powtarzają się w grupach, więc okienko wie, w których je otwarto: "" = na górze, inaczej grupa
  const [nowaKolumna, setNowaKolumna] = useState<string | null>(null);
  // Nowa kolumna i jej okienko są na końcu, więc tabela tam dojeżdża. Kolumny z importu i z „Cofnij” jej nie ruszają.
  const dodawana = useRef(false);
  const ileKolumn = fields.length;
  const poprzednio = useRef(ileKolumn);
  useEffect(() => {
    const dodana = dodawana.current && ileKolumn > poprzednio.current;
    if (dodana) dodawana.current = false;
    poprzednio.current = ileKolumn;
    const el = tabela.current;
    if (!el || (!dodana && nowaKolumna === null) || el.scrollWidth <= el.clientWidth) return;
    el.scrollTo({ left: el.scrollWidth, behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  }, [ileKolumn, nowaKolumna]);

  // ---------- Okienko, przesuwanie i szerokość kolumny ----------
  const [edytowana, setEdytowana] = useState<{ id: string; miejsce: string; doPrawej: boolean } | null>(null);
  const [przesuwana, setPrzesuwana] = useState<{ id: string; to: number } | null>(null);
  const [rozciagana, setRozciagana] = useState<string | null>(null);
  const { start, justDropped } = useDrag();
  // Wyjście ze strony z otwartym okienkiem
  useLayoutEffect(
    () => () => {
      setEdytowana(null);
      setNowaKolumna(null);
    },
    [],
  );
  // Miejsce docelowe liczy się ze środków nagłówków
  const chwyc = (f: PageField) => (e: ReactPointerEvent) => {
    const skad = kolumny.indexOf(f);
    const wiersz = e.currentTarget.closest("tr");
    let to = skad;
    start(e, {
      cursor: "grabbing",
      threshold: 6,
      scroll: tabela.current,
      onMove(x) {
        const n = [...(wiersz?.querySelectorAll("th[data-kolumna]") ?? [])].filter((th) => {
          const r = th.getBoundingClientRect();
          return r.left + r.width / 2 < x;
        }).length;
        setEdytowana(null);
        setPrzesuwana((p) => (p?.to === n ? p : { id: f.id, to: n }));
        to = n;
      },
      onEnd(cancelled) {
        setPrzesuwana(null);
        if (!cancelled) void store.moveField(f.id, to > skad ? to - 1 : to);
      },
    });
  };
  const rozciagnij = (f: PageField) => (e: ReactPointerEvent<HTMLElement>) => {
    e.preventDefault();
    const x0 = e.clientX;
    const w0 = columnWidth(f, settings);
    start(e, {
      cursor: "col-resize",
      threshold: 1,
      onMove(x) {
        setRozciagana(f.id);
        setEdytowana(null);
        store.setWidth(f.id, w0 + x - x0);
      },
      onEnd(cancelled) {
        setRozciagana(null);
        if (cancelled) store.setWidth(f.id, settings.column_widths[f.id] ?? null);
      },
    });
  };
  // Podświetlenie całej kolumny stylem, żeby ruch myszy nie renderował wierszy
  let stylRuchu = "";
  if (przesuwana) {
    const skad = kolumny.findIndex((f) => f.id === przesuwana.id);
    const kolumna = (n: number) => `[data-tabela="${bazaId}"] tr:not([data-szeroki])>:nth-child(${n + 2})`;
    stylRuchu = `${kolumna(skad)}{background:#f4f4f5!important}${kolumna(skad)}>*{opacity:.45}`;
    if (przesuwana.to !== skad && przesuwana.to !== skad + 1) {
      stylRuchu += przesuwana.to === kolumny.length ? `${kolumna(kolumny.length - 1)}{box-shadow:inset -2px 0 0 #3f7350}` : `${kolumna(przesuwana.to)}{box-shadow:inset 2px 0 0 #3f7350}`;
    }
  }

  // ---------- Wiersze ----------
  const cialo = useRef<HTMLTableSectionElement>(null);
  const sumy = (nodes: TreeNode[]) => columnSums(kolumny, nodes, rows);
  const jestSuma = sumy([]).some(Boolean);
  // Nagłówki kolumn stoją pod pierwszą rozwiniętą grupą, a każda następna ma własne, jak w Notion
  const grupy = grouped?.groups.filter((g) => g.shown) ?? [];
  const rozwinieta = grupy.findIndex((g) => g.open);
  const nadTabela = rozwinieta < 0 ? grupy : grupy.slice(0, rozwinieta + 1);
  const pozycje: Pozycja[] = grouped
    ? grupy.slice(Math.max(0, rozwinieta)).flatMap((grupa, i): Pozycja[] => [
        ...(i > 0 ? [{ rodzaj: "grupa" as const, grupa }] : []),
        ...(i > 0 && grupa.open ? [{ rodzaj: "kolumny" as const, grupa }] : []),
        ...(grupa.open
          ? [
              ...grupa.nodes.map((node) => ({ rodzaj: "wiersz" as const, node })),
              ...(grouped.canAdd ? [{ rodzaj: "nowy" as const, grupa }] : []),
              ...(jestSuma ? [{ rodzaj: "suma" as const, grupa }] : []),
            ]
          : []),
      ])
    : tree.nodes.map((node) => ({ rodzaj: "wiersz", node }));
  const zwin = (g: RowGroup) => {
    const grouping = settings.grouping!;
    store.setSettings({ grouping: { ...grouping, collapsed: g.open ? [...grouping.collapsed, g.key] : grouping.collapsed.filter((k) => k !== g.key) } });
  };

  const duza = pozycje.length > CALA;
  const [poczatek, setPoczatek] = useState(0);
  const od = duza ? Math.min(poczatek, pozycje.length - OKNO) : 0;
  const doo = duza ? od + OKNO : pozycje.length;
  // Wiersz otwarty w panelu (⌘K, Kalendarz, strzałki) ma być widoczny w tabeli
  const [pokazany, setPokazany] = useState<string | null>(null);
  if (pokazany !== panelRowId) {
    setPokazany(panelRowId);
    const i = pozycje.findIndex((p) => p.rodzaj === "wiersz" && (p.node.row.id === panelRowId || p.node.children.some((k) => k.id === panelRowId)));
    if (i >= 0 && (i < od || i >= doo)) setPoczatek(Math.max(0, i - ZAPAS));
  }
  useEffect(() => {
    if (panelRowId) tabela.current?.querySelector(`[data-wiersz="${panelRowId}"] td:nth-child(2)`)?.scrollIntoView?.({ block: "nearest", inline: "nearest" });
  }, [panelRowId]);
  // Pusty wiersz zbliża się do ekranu: okienko przechodzi na wiersz, który jest teraz u góry
  const przesunOkienko = useEffectEvent(() => {
    let y = -(cialo.current?.getBoundingClientRect().top ?? 0);
    let i = 0;
    while (i < pozycje.length - 1 && y > 0) y -= wysokosc(pozycje[i++]);
    const nowy = Math.max(0, i - ZAPAS);
    if (nowy === od) return;
    // Pole w komórce zapisuje się przy wyjściu, a za chwilę może zniknąć
    if (document.activeElement instanceof HTMLInputElement && document.activeElement.closest("[data-wiersz]")) document.activeElement.blur();
    setPoczatek(nowy);
  });
  // Otwarte okienko kolumny w nagłówku grupy trzyma okno wierszy w miejscu, inaczej zniknęłoby razem z nagłówkiem
  const stoi = Boolean(nowaKolumna || edytowana?.miejsce);
  useEffect(() => {
    if (!duza || stoi || !cialo.current) return;
    const obserwator = new IntersectionObserver((w) => w.some((x) => x.isIntersecting) && przesunOkienko(), { rootMargin: "400px" });
    cialo.current.querySelectorAll("[data-odstep]").forEach((el) => obserwator.observe(el));
    return () => obserwator.disconnect();
  }, [duza, od, stoi]);

  const jakies = (nodes: TreeNode[]) => nodes.some((n) => isRowSelected(n.row, selected) || (n.open && n.children.some((k) => isRowSelected(k, selected))));

  // Wiersze pomijają zmianę tych funkcji (memo), więc stan czytają stąd
  const biezace = useRef({ rows, expanded, selected, onExpanded, onSelected, onOpen });
  useLayoutEffect(() => {
    biezace.current = { rows, expanded, selected, onExpanded, onSelected, onOpen };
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
      select: (row: PageRow) => biezace.current.onSelected(toggleRow(row, biezace.current.selected, biezace.current.rows)),
      addSub(id: string) {
        flushSync(() => expand(id, true));
        tabela.current?.querySelector<HTMLElement>(`[data-podwiersz="${id}"]`)?.focus();
      },
    };
  });

  // Wpisane nazwy nowych wierszy ("" = pole pod tabelą, inaczej grupa): pole w dużej tabeli znika po przewinięciu
  const [szkice, setSzkice] = useState<Record<string, string>>({});
  const szkic = (pole: string) => ({ nazwa: szkice[pole] ?? "", setNazwa: (f: (stara: string) => string) => setSzkice((s) => ({ ...s, [pole]: f(s[pole] ?? "") })) });

  // `miejsce` jak w nowaKolumna; `nodes`: wiersze pod tymi nagłówkami
  const naglowki = (miejsce: string, nodes: TreeNode[], grupa?: RowGroup) => {
    const wszystkie = nodes.length > 0 && nodes.every((n) => selected.has(n.row.id));
    const czesc = jakies(nodes);
    return (
      <tr key={`kolumny-${miejsce}`} data-miejsce={miejsce} data-kolumny="" className="group/wiersz">
        <td className="relative p-0" style={{ width: MARGINES }}>
          {rows.length > 0 && (
            <button
              type="button"
              role="checkbox"
              aria-checked={wszystkie ? true : czesc ? "mixed" : false}
              aria-label={grupa ? `Zaznacz wiersze w grupie: ${grupa.label}` : "Zaznacz wszystkie widoczne wiersze"}
              onClick={() => zaznacz(nodes, wszystkie)}
              className={PTASZEK_WIERSZA}
            >
              {wszystkie ? <Check aria-hidden="true" className="size-3" /> : czesc && <Minus aria-hidden="true" className="size-3" />}
            </button>
          )}
        </td>
        {kolumny.map((f, i) => {
          const otwarta = edytowana?.id === f.id && edytowana.miejsce === miejsce;
          const kierunek = settings.sort[0]?.field_id === f.id ? settings.sort[0].dir : null;
          return (
            <th
              key={f.id}
              data-kolumna=""
              scope="col"
              aria-sort={kierunek ? (kierunek === "asc" ? "ascending" : "descending") : undefined}
              className={cn("group/th relative h-10 border-b border-black/[.07] px-1 py-0 text-left font-medium whitespace-nowrap", i === 0 && "pl-0")}
              style={{ width: columnWidth(f, settings) }}
            >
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
                      if (justDropped()) return;
                      const th = e.currentTarget.getBoundingClientRect();
                      const ramka = tabela.current!.getBoundingClientRect();
                      setEdytowana(otwarta ? null : { id: f.id, miejsce, doPrawej: (th.left - ramka.left) / ramka.width > 0.6 });
                    }}
                    className={cn(
                      i === 0 && "-ml-0.5",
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
                    if (document.activeElement !== document.body) return;
                          const te = [...(tabela.current?.querySelectorAll<HTMLElement>(`[data-naglowek="${f.id}"]`) ?? [])];
                          te.find((el) => el.closest("tr")?.dataset.miejsce === miejsce)?.focus();
                  }}
                  className={cn(OKIENKO, "w-[288px] p-3")}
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
        <td className="border-b border-black/[.07] py-0 pr-3 pl-1" style={{ width: DODAJ }}>
          <Popover open={nowaKolumna === miejsce} onOpenChange={(o) => setNowaKolumna(o ? miejsce : null)}>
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
            <PopoverContent align={szerokosc < 560 ? "start" : "end"} sideOffset={10} collisionPadding={8} aria-label="Nowa kolumna" className={cn(OKIENKO, "w-[400px] p-4")}>
              <ColumnNew store={store} onAdd={() => (dodawana.current = true)} onClose={() => setNowaKolumna(null)} />
            </PopoverContent>
          </Popover>
        </td>
        <td className="border-b border-black/[.07]" />
      </tr>
    );
  };
  const zaznacz = (nodes: TreeNode[], zdejmij: boolean) => {
    const nowe = new Set(grouped ? selected : []);
    for (const { row } of nodes) {
      for (const k of childrenOf(row.id, rows)) nowe.delete(k.id);
      if (zdejmij) nowe.delete(row.id);
      else nowe.add(row.id);
    }
    onSelected(nowe);
  };
  const wierszSumy = (klucz: string, nodes: TreeNode[]) => (
    <tr key={klucz} data-suma="">
      <td className="p-0" />
      {sumy(nodes).map((s, i) => (
        <td key={kolumny[i].id} className={cn("h-[38px] border-t border-black/[.07] px-3 py-0 font-mono whitespace-nowrap", i === 0 && "pl-1.5")}>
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
      {stylRuchu && <style>{stylRuchu}</style>}
      <div
        ref={tabela}
        tabIndex={-1}
        onScroll={(e) => zsynchronizuj(e.currentTarget, pasek.current)}
        // Uchwyty i pola zaznaczania stoją na marginesie przed bazą
        className="overflow-x-auto overflow-y-hidden outline-none [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        style={{ marginLeft: -MARGINES }}
      >
        {nadTabela.map((g) => (
          <NaglowekGrupy key={g.key} group={g} onToggle={() => zwin(g)} />
        ))}
        <table
          data-tabela={bazaId}
          data-zaznaczanie={jakies((grouped?.tree ?? tree).nodes)}
          aria-label={store.title || "Baza danych"}
          // Same zwinięte grupy: zostają ich nagłówki nad tabelą
          hidden={grupy.length > 0 && rozwinieta < 0}
          className="group/tabela table-fixed border-separate! border-spacing-0 overflow-visible! [&_td]:align-middle! [&_th]:align-middle! text-[14px] leading-5"
          style={{ width: `max(100%, ${szerokosc}px)` }}
        >
          <thead>
            {naglowki("", grouped ? (grupy[rozwinieta]?.nodes ?? []) : tree.nodes, grupy[rozwinieta])}
          </thead>
          <tbody ref={cialo} className="[&>tr:first-child>td]:border-t-0 [&>tr[data-kolumny]+tr>td]:border-t-0">
            {od > 0 && <Odstep px={razem(pozycje.slice(0, od))} span={span} />}
            {/* flatMap: klucze wierszy na jednej liście, więc przy sortowaniu wiersz się przenosi, a nie powstaje od nowa */}
            {pozycje.slice(od, doo).flatMap((p) => {
              if (p.rodzaj === "grupa") {
                return (
                  <tr key={`grupa-${p.grupa.key}`} data-szeroki="">
                    <td colSpan={span + 1} className="p-0 pt-3.5">
                      <NaglowekGrupy group={p.grupa} onToggle={() => zwin(p.grupa)} />
                    </td>
                  </tr>
                );
              }
              if (p.rodzaj === "kolumny") return naglowki(`g:${p.grupa.key}`, p.grupa.nodes, p.grupa);
              if (p.rodzaj === "suma") return wierszSumy(`suma-${p.grupa.key}`, p.grupa.nodes);
              if (p.rodzaj !== "wiersz") {
                const { key, label, value } = p.grupa;
                const pole = { label: `Nowy wiersz w grupie: ${label}`, onAdd: (nazwa: string) => onAdd(nazwa, { [grouped!.field.id]: value }) };
                return <NowyWiersz key={`nowy-w-${key}`} {...pole} {...szkic(`g:${key}`)} grouped={grouped} store={store} tree={tree} span={span} onClearSearch={onClearSearch} />;
              }
              const { row, children, open } = p.node;
              const wspolne = { store, fields: kolumny, maksima, actions: czynnosci, gap: jestPodwiersz };
              return [
                <GridRow key={row.id} {...wspolne} row={row} kids={childrenOf(row.id, rows)} open={open} selected={isRowSelected(row, selected)} current={panelRowId === row.id} />,
                ...(open
                  ? [
                      ...children.map((k) => <GridRow key={k.id} {...wspolne} row={k} kids={BRAK} open={false} selected={isRowSelected(k, selected)} current={panelRowId === k.id} />),
                      <NowyPodwiersz key={`nowy-${row.id}`} store={store} parent={row} span={span} />,
                    ]
                  : []),
              ];
            })}
            {doo < pozycje.length && <Odstep px={razem(pozycje.slice(doo))} span={span} />}
            {rows.length > 0 && !tree.nodes.length && !grupy.length && (
              <tr data-szeroki="">
                <td className="p-0" />
                <td colSpan={span} className="p-0">
                  <NoMatch onClear={onClearSearch} />
                </td>
              </tr>
            )}
            {(!grouped?.canAdd || !grupy.length) && <NowyWiersz {...szkic("")} grouped={grouped} store={store} tree={tree} span={span} label="Nowy wiersz" onAdd={onAdd} onClearSearch={onClearSearch} />}
            {!grouped && jestSuma && tree.nodes.length > 0 && wierszSumy("suma", tree.nodes)}
          </tbody>
        </table>
      </div>
      <div
        ref={pasek}
        aria-hidden="true"
        tabIndex={-1}
        onScroll={(e) => zsynchronizuj(e.currentTarget, tabela.current)}
        className="overflow-x-auto overflow-y-hidden [&::-webkit-scrollbar]:h-3.5 [&::-webkit-scrollbar-thumb]:rounded-[7px] [&::-webkit-scrollbar-thumb]:border-4 [&::-webkit-scrollbar-thumb]:border-solid [&::-webkit-scrollbar-thumb]:border-white [&::-webkit-scrollbar-thumb]:bg-[#c4c4cc] [&::-webkit-scrollbar-thumb]:bg-clip-padding [&::-webkit-scrollbar-thumb:hover]:bg-[#8f8f98]"
      >
        <i className="block h-px" style={{ width: szerokosc - MARGINES }} />
      </div>
    </StoreContext>
  );
}

function Odstep({ px, span }: { px: number; span: number }) {
  return (
    <tr data-szeroki="" data-odstep="" aria-hidden="true">
      <td colSpan={span + 1} className="p-0" style={{ height: px }} />
    </tr>
  );
}

// Szukanie albo filtr nic nie zostawiły; to samo w Kartach, na Liście i na Tablicy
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

function NaglowekGrupy({ group: g, onToggle }: { group: RowGroup; onToggle: () => void }) {
  return (
    <div className="sticky left-0 flex min-h-11 w-max max-w-full items-center gap-2 pt-2 pb-1 pl-11">
      <button type="button" aria-expanded={g.open} aria-label={`${g.open ? "Zwiń" : "Rozwiń"} grupę: ${g.label}`} onClick={onToggle} className={cn(MALY, "text-[#6b6b73] aria-expanded:not-hover:bg-transparent")}>
        <ChevronRight aria-hidden="true" className={cn("size-3.5 transition-transform motion-reduce:transition-none", g.open && "rotate-90")} />
      </button>
      <GroupName group={g} />
    </div>
  );
}

// Plakietka albo napis i liczba wierszy; to samo w ustawieniach grupowania
export function GroupName({ group: g }: { group: RowGroup }) {
  return (
    <>
      {g.option ? <OptionPill option={g.option} /> : <span className="min-w-0 truncate text-[14px] font-medium">{g.label}</span>}
      <span className="flex-none font-mono text-[12px] text-[#6b6b73]">{g.nodes.length}</span>
    </>
  );
}

type PropsNowego = {
  store: DatabaseStore;
  tree: PageTree;
  span: number;
  label: string;
  grouped: GroupedRows | null;
  nazwa: string;
  setNazwa: (zmiana: (stara: string) => string) => void;
  onAdd: (name: string) => ReturnType<DatabaseStore["addRow"]>;
  onClearSearch: () => void;
};
function NowyWiersz({ store, tree, span, label, grouped, nazwa, setNazwa, onAdd, onClearSearch }: PropsNowego) {
  const { fields, rows, settings } = store;
  // Dodany wiersz, którego filtr albo szukanie nie pokazuje
  const [dodany, setDodany] = useState<string | null>(null);
  const schowany = tree.narrowed && !tree.nodes.some((n) => n.row.id === dodany) ? rows.find((r) => r.id === dodany) : undefined;
  // Trafił do zwiniętej albo schowanej grupy, więc tabela się nie zmieniła
  const grupa = grouped?.groups.find((g) => !(g.shown && g.open) && g.nodes.some((n) => n.row.id === dodany));
  const wGrupie = grupa && rows.find((r) => r.id === dodany);
  const pokazGrupe = () => {
    const bez = (klucze: string[]) => klucze.filter((k) => k !== grupa!.key);
    const grouping = settings.grouping!;
    store.setSettings({ grouping: { ...grouping, hidden: bez(grouping.hidden), collapsed: bez(grouping.collapsed) } });
  };
  return (
    <tr data-szeroki="">
      <td className="p-0" />
      <td colSpan={span} className="h-11 border-t border-black/[.07] p-0 pl-1.5">
        <label className="sticky left-[54px] flex w-fit items-center gap-3.5 text-[#8a8a86]">
          <Plus aria-hidden="true" className="size-3.5 flex-none" />
          <input
            value={nazwa}
            maxLength={500}
            placeholder="Nowy wiersz"
            aria-label={label}
            onChange={(e) => setNazwa(() => e.target.value)}
            onKeyDown={(e) => {
              if (e.key !== "Enter" || e.nativeEvent.isComposing) return;
              e.preventDefault();
              const w = onAdd(nazwa);
              setNazwa(() => "");
              setDodany(w.id);
              // Nieudany zapis oddaje wpisaną nazwę
              void w.saved.then((ok) => !ok && setNazwa((teraz) => teraz || nazwa));
            }}
            className={cn(POLE_NOWEGO, "w-[320px]")}
          />
        </label>
        <span role="status" className="-mt-1.5 mb-2 block pl-[26px] text-[12px] leading-4 text-[#52525b] empty:hidden">
          {schowany && (
            <>
              {`Wiersz „${rowTitle(schowany, fields)}” jest w bazie, ale ukrywa go szukanie albo filtr. `}
              <button type="button" onClick={onClearSearch} className={LINK}>
                Pokaż wszystkie
              </button>
            </>
          )}
          {wGrupie && (
            <>
              {`Wiersz „${rowTitle(wGrupie, fields)}” jest w ${grupa.shown ? "zwiniętej" : "schowanej"} grupie „${grupa.label}”. `}
              <button type="button" onClick={pokazGrupe} className={LINK}>
                Pokaż grupę
              </button>
            </>
          )}
        </span>
      </td>
    </tr>
  );
}

function NowyPodwiersz({ store, parent, span }: { store: DatabaseStore; parent: PageRow; span: number }) {
  const [nazwa, setNazwa] = useState("");
  return (
    <tr data-szeroki="">
      <td className="p-0" />
      <td colSpan={span} className="h-[38px] border-t border-black/[.07] p-0 pl-9">
        <label className="flex w-fit items-center gap-2.5 text-[#8a8a86]">
          <Plus aria-hidden="true" className="size-3.5 flex-none" />
          <input
            data-podwiersz={parent.id}
            value={nazwa}
            maxLength={500}
            placeholder="Nowy podwiersz"
            aria-label={`Nowy podwiersz w: ${rowTitle(parent, store.fields)}`}
            onChange={(e) => setNazwa(e.target.value)}
            onKeyDown={(e) => {
              if (e.key !== "Enter" || e.nativeEvent.isComposing) return;
              e.preventDefault();
              if (!nazwa.trim()) return;
              const w = store.addRow({ name: nazwa, parentId: parent.id });
              setNazwa("");
              void w.saved.then((ok) => !ok && setNazwa((teraz) => teraz || nazwa));
            }}
            className={cn(POLE_NOWEGO, "w-[300px]")}
          />
        </label>
      </td>
    </tr>
  );
}
