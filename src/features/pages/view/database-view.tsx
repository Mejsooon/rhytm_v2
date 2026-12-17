"use client";

// Baza danych w treści strony albo wiersza (CMDatabase): tytuł, zakładki widoków, pasek narzędzi i otwarty widok.
// Na jednym ekranie bywa kilka baz naraz, także w panelu wiersza, więc wszystko szuka się tu od `ekran`, a nie w całym dokumencie.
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
import { NARZEDZIE } from "./parts";
import { StartBox } from "./start-box";
import { useKeepFocus } from "./use-keep-focus";
import { ViewTabs } from "./view-tabs";
import { SortButton, ViewSettings } from "./view-tools";

const PUSTY: ReadonlySet<string> = new Set();

export function DatabaseView({ id }: { id: string }) {
  const { copying } = usePageContext();
  const store = useDatabase(id);
  // Blok bez id i kopia bez danych czekają na serwer (r. 13)
  if (!id || copying(id)) return <div role="status" aria-busy="true" className="h-24 py-2 text-[14px] leading-5 text-[#6b6b73]">Kopiuję bazę danych…</div>;
  if (!store) return <div className="py-2 text-[14px] leading-5 text-[#6b6b73]">Tej bazy danych nie ma albo jest w Koszu.</div>;
  return <Baza key={id} pelny={store} />;
}

function Baza({ pelny }: { pelny: DatabaseStore }) {
  const ctx = usePageContext();
  // Pisanie treści w panelu zmienia wiersze przy każdym znaku: wszystko poza okładkami kart dostaje wtedy poprzednie
  const store = useStableRows(pelny);
  const { id, fields, rows, settings, today } = store;
  const [query, setQuery] = useState("");
  const [szukanie, setSzukanie] = useState(false);
  const [expanded, setExpanded] = useState(PUSTY);
  // Zaznaczenie należy do widoku, w którym powstało: zmiana widoku je czyści
  const [zaznaczone, setZaznaczone] = useState({ widok: settings.active_view_id, ids: PUSTY });
  const [okienko, setOkienko] = useState<"filtr" | "ustawienia" | "import" | null>(null);
  const ekran = useRef<HTMLElement>(null);
  const poleSzukania = useRef<HTMLInputElement>(null);
  useKeepFocus(ekran);
  // cacheComponents trzyma opuszczony ekran w <Activity>, więc okienka zamykamy przy wyjściu
  useLayoutEffect(() => () => setOkienko(null), []);

  const widok = activeLayout(settings, fields);
  // W dużej bazie litery w polu szukania pojawiają się od razu, a wynik chwilę później
  const szukane = useDeferredValue(query);
  const { filters, sort } = settings;
  const tree = useMemo(() => visibleTree(fields, rows, { query: szukane, filters, sort, expanded, today }), [fields, rows, szukane, filters, sort, expanded, today]);
  const { grouping } = settings;
  const grouped = useMemo(() => (widok === "table" ? groupRows(tree, fields, grouping) : null), [widok, tree, fields, grouping]);
  // Wiersze na ekranie: przy grupowaniu bez schowanych i zwiniętych grup
  const widoczne = grouped?.tree ?? tree;
  const selected = zaznaczone.widok === settings.active_view_id ? zaznaczone.ids : PUSTY;
  const odznacz = () => setZaznaczone({ widok: "", ids: PUSTY });
  const bodies = useMemo(() => new Map(pelny.rows.map((r) => [r.id, r.body])), [pelny.rows]);

  const zglos = useEffectEvent((order: readonly string[]) => ctx.reportOrder(id, order));
  useEffect(() => zglos(widoczne.order), [widoczne.order]);

  // Otwarty podwiersz jest widoczny w tabeli, także gdy jego wiersz nadrzędny był zwinięty, a dodany w panelu rozwija swój wiersz
  const wierzch = ctx.panel.at(-1);
  const otwarty = wierzch?.databaseId === id ? wierzch.rowId : null;
  const ilePodwierszy = otwarty ? childrenOf(otwarty, rows).length : 0;
  const [poprzednio, setPoprzednio] = useState<{ otwarty: string | null; ilePodwierszy: number }>({ otwarty: null, ilePodwierszy: 0 });
  if (poprzednio.otwarty !== otwarty || poprzednio.ilePodwierszy !== ilePodwierszy) {
    setPoprzednio({ otwarty, ilePodwierszy });
    const rozwin = poprzednio.otwarty !== otwarty ? rows.find((r) => r.id === otwarty)?.parentId : ilePodwierszy > poprzednio.ilePodwierszy ? otwarty : null;
    if (rozwin && !expanded.has(rozwin)) setExpanded(new Set(expanded).add(rozwin));
  }

  const otworz = (rowId: string) => ctx.openRow({ databaseId: id, rowId });
  // Wiersz z wartościami z filtra widoku (r. 18)
  const dodaj = (nowy: { name?: string; values?: Record<string, CellValue> }) => store.addRow({ ...nowy, values: { ...valuesFromFilters(filters, fields), ...nowy.values } });
  const nowyWiersz = (values: Record<string, CellValue> = {}) => ctx.openRow({ databaseId: id, rowId: dodaj({ values }).id, focusName: true });

  const schowajSzukanie = () => {
    setQuery("");
    setSzukanie(false);
  };
  // Inny widok zaczyna bez szukania
  const otworzWidok = (patch: Partial<TableSettings>) => {
    schowajSzukanie();
    store.setSettings(patch);
  };
  const dolozKolumne = (layout: ViewLayout) => {
    const brakuje = neededColumn(layout, fields);
    if (brakuje) void store.addField(brakuje, `Dodano kolumnę „${brakuje.name}”, bo ten widok jej potrzebuje`);
  };
  const wyczysc = () => {
    setQuery("");
    store.setSettings({ filters: [] });
  };
  const wspolne = { store, tree, panelRowId: otwarty, onOpen: otworz };

  return (
    <section
      ref={ekran}
      tabIndex={-1}
      aria-label={`Baza danych: ${store.title || "bez nazwy"}`}
      // Linki i zaznaczony tekst nie mają zaczynać przeciągania w edytorze
      onDragStart={(e) => e.preventDefault()}
      onKeyDown={(e) => {
        if (e.key !== "Escape" || e.defaultPrevented || !selected.size) return;
        e.preventDefault();
        odznacz();
      }}
      // Edytor przy zaznaczonym bloku chowa kursor i łamie długie słowa; pola bazy mają swoje. Style edytora dla p, a, td i table
      // są poza warstwami Tailwinda, stąd `!` przy klasach w tabeli i <div> zamiast <p>.
      className="min-w-0 text-[14px] leading-5 wrap-normal text-[#18181b] caret-[#18181b] outline-none"
    >
      {!settings.hide_title && <Tytul store={store} />}
      <div className="flex min-h-[42px] flex-wrap items-center gap-x-2 gap-y-1 py-1.5">
        <ViewTabs
          store={store}
          onOpen={otworzWidok}
          onAdd={(layout) => {
            otworzWidok(addView(settings, layout));
            dolozKolumne(layout);
          }}
          onSettings={() => setOkienko("ustawienia")}
        />
        <div className="ml-auto flex items-center gap-0.5">
          <FilterButton store={store} open={okienko === "filtr"} onOpenChange={(o) => setOkienko(o ? "filtr" : null)} />
          <SortButton store={store} />
          {szukanie && (
            <input
              ref={poleSzukania}
              value={query}
              placeholder="Szukaj"
              aria-label="Szukaj w bazie"
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key !== "Escape") return;
                e.preventDefault();
                e.stopPropagation();
                schowajSzukanie();
              }}
              className="h-[30px] w-[170px] min-w-0 border-0 border-b border-[#3f7350] bg-transparent px-2 text-[14px] text-[#18181b] outline-none placeholder:text-[#6b6b73]"
            />
          )}
          <button
            type="button"
            aria-label="Szukaj"
            title="Szukaj"
            aria-expanded={szukanie}
            onClick={() => {
              if (szukanie) return schowajSzukanie();
              flushSync(() => setSzukanie(true));
              poleSzukania.current?.focus();
            }}
            className={NARZEDZIE}
          >
            <Search aria-hidden="true" className="size-4" />
          </button>
          <ViewSettings
            store={store}
            tree={tree}
            grouped={grouped}
            open={okienko === "ustawienia"}
            onOpenChange={(o) => setOkienko(o ? "ustawienia" : null)}
            onLayout={(layout) => {
              store.setSettings(changeLayout(settings, layout));
              dolozKolumne(layout);
            }}
            onImport={() => setOkienko("import")}
          />
          <button type="button" onClick={() => nowyWiersz()} className="ml-1.5 h-[30px] flex-none cursor-pointer rounded-[6px] border-0 bg-[#18181b] px-3 text-[14px] leading-5 text-white outline-none hover:bg-[#333338] focus-visible:shadow-focus">
            Nowy
          </button>
        </div>
      </div>
      <FilterChips store={store} onOpen={() => setOkienko("filtr")} />
      {store.fresh && rows.length === 0 && <StartBox store={store} />}

      {widok === "table" ? (
        <PageGrid
          {...wspolne}
          grouped={grouped}
          expanded={expanded}
          onExpanded={setExpanded}
          selected={selected}
          onSelected={(ids) => setZaznaczone({ widok: settings.active_view_id, ids })}
          onAdd={(name, values) => dodaj({ name, values })}
          onClearSearch={wyczysc}
        />
      ) : widok === "calendar" ? (
        <CalendarView {...wspolne} onNew={nowyWiersz} />
      ) : rows.length > 0 && !tree.nodes.length ? (
        <NoMatch onClear={wyczysc} />
      ) : widok === "board" ? (
        <BoardView {...wspolne} onNew={nowyWiersz} />
      ) : widok === "cards" ? (
        <CardsView {...wspolne} bodies={bodies} onNew={() => nowyWiersz()} />
      ) : (
        <ListView {...wspolne} onNew={() => nowyWiersz()} />
      )}
      {widok === "table" && rows.length > 0 && tree.narrowed && (
        <div role="status" className="truncate pt-2 font-mono text-[11.5px] leading-5 text-[#6b6b73]">
          {`widoczne ${tree.nodes.length} z ${tree.total}`}
        </div>
      )}
      {widok === "table" && <BulkBar store={store} ids={selected} tree={widoczne} base={ekran} panel={ctx.panel.length > 0} onClear={odznacz} />}
      <ImportDialog store={store} open={okienko === "import"} onOpenChange={(o) => setOkienko(o ? "import" : null)} />
    </section>
  );
}

// Tytuł bazy: zapis po Enterze i wyjściu z pola, Esc zostawia poprzedni
function Tytul({ store }: { store: DatabaseStore }) {
  const [szkic, setSzkic] = useState<string | null>(null);
  const zapisz = () => {
    if (szkic === null) return;
    setSzkic(null);
    if (szkic.trim() !== store.title) void store.setDatabase({ title: szkic.trim() });
  };
  return (
    <input
      value={szkic ?? store.title}
      maxLength={200}
      aria-label="Nazwa bazy danych"
      placeholder={store.fresh ? "Nowa baza danych" : "Baza danych"}
      onChange={(e) => setSzkic(e.target.value)}
      onBlur={zapisz}
      onKeyDown={(e) => {
        if (e.nativeEvent.isComposing) return;
        if (e.key === "Enter") {
          e.preventDefault();
          zapisz();
        } else if (e.key === "Escape" && szkic !== null) {
          e.preventDefault();
          e.stopPropagation();
          setSzkic(null);
        }
      }}
      className="block h-9 w-full truncate border-0 bg-transparent p-0 font-[family-name:var(--font-dm-sans)] text-[21px] leading-9 font-semibold tracking-[-.015em] text-[#18181b] outline-none placeholder:text-[#737373]"
    />
  );
}
