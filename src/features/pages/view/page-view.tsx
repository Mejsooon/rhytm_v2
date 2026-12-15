"use client";

// Strona użytkownika (CMPage): nagłówek, panel z tabelą, kartami albo tablicą i panel wiersza.
// Szukanie, rozwinięte i zaznaczone wiersze oraz otwarty wiersz są tu, bo korzysta z nich kilka części ekranu.
import { useDeferredValue, useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { Plus, Search } from "lucide-react";

import { ModuleHeader } from "@/components/shell/module-header";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { LoadedPage } from "../load-page";
import { activeLayout, boardField, childrenOf, footer, linkField, rowsLabel, visibleFields, visibleTree, type PageRow } from "../page-model";
import { usePageStore } from "../use-page-store";
import { BoardView } from "./board-view";
import { BulkBar } from "./bulk-bar";
import { CardsView } from "./cards-view";
import { FilterButton } from "./filter-button";
import { HiddenColumns } from "./hidden-columns";
import { ImportDialog } from "./import-dialog";
import { PageActions } from "./page-actions";
import { NoMatch, PageGrid } from "./page-grid";
import { KK, PageMasthead } from "./page-masthead";
import { RowPanel } from "./row-panel";
import { useKeepFocus } from "./use-keep-focus";
import { ViewBar } from "./view-bar";

// Wiersze różnią się najwyżej treścią z panelu; tabela pokazuje z niej tylko to, czy w ogóle jest
const tylkoTresc = (a: PageRow[], b: PageRow[]) =>
  a.length === b.length &&
  a.every((r, i) => r === b[i] || (r.id === b[i].id && r.values === b[i].values && r.position === b[i].position && r.parentId === b[i].parentId && r.body.length > 0 === b[i].body.length > 0));

const PUSTY: ReadonlySet<string> = new Set();

// openRow: z ?wiersz=<id>, panel tego wiersza otwarty od razu (⌘K i Kalendarz)
export function PageView({ data, openRow = null }: { data: LoadedPage; openRow?: string | null }) {
  return <Strona key={data.page.id} data={data} openRow={openRow} />;
}

function Strona({ data, openRow }: { data: LoadedPage; openRow: string | null }) {
  const pelny = usePageStore(data);
  // Pisanie treści w panelu zmienia wiersze przy każdym znaku: wszystko poza panelem dostaje wtedy poprzednie wiersze
  const [wiersze, setWiersze] = useState(pelny.rows);
  if (wiersze !== pelny.rows && !tylkoTresc(wiersze, pelny.rows)) setWiersze(pelny.rows);
  const store = useMemo(() => ({ ...pelny, rows: wiersze }), [pelny, wiersze]);
  const { page, fields, rows, settings, today } = store;
  const [query, setQuery] = useState("");
  const [expanded, setExpanded] = useState(PUSTY);
  // Zaznaczenie należy do widoku, w którym powstało: zmiana widoku je czyści
  const [zaznaczone, setZaznaczone] = useState({ widok: settings.active_view_id, ids: PUSTY });
  const [panelRowId, setPanelRowId] = useState<string | null>(null);
  const [panelFull, setPanelFull] = useState(false);
  const [nowaKolumna, setNowaKolumna] = useState(false);
  const [importCsv, setImportCsv] = useState(false);
  const nowyWiersz = useRef<HTMLInputElement>(null);

  const ekran = useRef<HTMLDivElement>(null);
  const panelTabeli = useRef<HTMLElement>(null);
  useKeepFocus(ekran, panelTabeli);

  const widok = activeLayout(settings, fields);
  // W dużej tabeli litery w polu szukania pojawiają się od razu, a wynik chwilę później
  const szukane = useDeferredValue(query);
  const { filters, sort } = settings;
  const tree = useMemo(() => visibleTree(fields, rows, { query: szukane, filters, sort, expanded, today }), [fields, rows, szukane, filters, sort, expanded, today]);
  const selected = zaznaczone.widok === settings.active_view_id ? zaznaczone.ids : PUSTY;

  // Podwiersz dodany w panelu rozwija swój wiersz w tabeli
  const ilePodwierszy = panelRowId ? childrenOf(panelRowId, rows).length : 0;
  const [policzone, setPoliczone] = useState({ id: panelRowId, ile: ilePodwierszy });
  if (policzone.id !== panelRowId || policzone.ile !== ilePodwierszy) {
    setPoliczone({ id: panelRowId, ile: ilePodwierszy });
    if (panelRowId && policzone.id === panelRowId && ilePodwierszy > policzone.ile) setExpanded(new Set(expanded).add(panelRowId));
  }

  // Otwarty podwiersz jest widoczny w tabeli, także gdy jego wiersz nadrzędny był zwinięty
  const otworzWiersz = (id: string) => {
    const rodzic = rows.find((r) => r.id === id)?.parentId;
    if (rodzic && !expanded.has(rodzic)) setExpanded(new Set(expanded).add(rodzic));
    setPanelRowId(id);
  };

  // Wejście z adresu działa raz na odpowiedź serwera; potem adres wraca do zwykłego, żeby odświeżenie nie otwierało panelu drugi raz
  const obsluzone = useRef<LoadedPage | null>(null);
  const otworz = useEffectEvent((id: string) => {
    obsluzone.current = data;
    window.history.replaceState(null, "", window.location.pathname);
    if (rows.some((r) => r.id === id)) otworzWiersz(id);
  });
  useEffect(() => {
    if (!openRow || obsluzone.current === data) return;
    // Po sprzątaniu niżej, które w trybie ścisłym rusza zaraz po wejściu
    const t = setTimeout(() => otworz(openRow));
    return () => clearTimeout(t);
  }, [openRow, data]);

  // cacheComponents trzyma opuszczony ekran w <Activity>, więc okna zamykamy przy wyjściu
  useLayoutEffect(
    () => () => {
      setPanelRowId(null);
      setPanelFull(false);
      setNowaKolumna(false);
      setImportCsv(false);
    },
    [],
  );

  const pokazTabele = () => widok !== "table" && store.setSettings({ layout: "table" });
  const dodajWiersz = () => {
    flushSync(pokazTabele);
    nowyWiersz.current?.focus();
  };
  const usunWiersz = (id: string) => {
    if (panelRowId !== null && (panelRowId === id || rows.find((r) => r.id === panelRowId)?.parentId === id)) setPanelRowId(null);
    void store.deleteRows([id]);
  };

  const wyczyscSzukanie = () => {
    setQuery("");
    store.setSettings({ filters: [] });
  };

  const tytul = page.title || "Bez tytułu";
  const link = linkField(fields);
  const grupa = boardField(fields);
  const podpowiedz =
    widok === "cards" ? `karty z kolumny „${link!.name}”` : widok === "board" ? `kolumny tablicy z „${grupa!.name}”` : !link && !grupa ? "dodaj kolumnę Link albo Status, a pojawią się kolejne widoki" : "";
  const skroty =
    widok === "cards"
      ? "kliknij adres, żeby otworzyć stronę"
      : widok === "board"
        ? "przyciski „→” przenoszą kartę do innej kolumny"
        : `${page.templateKey === "films" ? "„+1” dodaje odcinek · " : ""}klik w nazwę otwiera wiersz · klik w nagłówek edytuje kolumnę`;

  return (
    <div ref={ekran} className="flex min-w-0 flex-col">
      <ModuleHeader
        title={tytul}
        webParent="Strony"
        webAction={
          !store.readOnly && (
            <>
              <Button
                variant="outline"
                data-nowa-kolumna=""
                aria-haspopup="dialog"
                aria-expanded={nowaKolumna}
                className="gap-1.5 border-black/10 bg-white hover:bg-[#f6f6f6] has-[>svg]:px-4"
                onClick={() => {
                  pokazTabele();
                  setNowaKolumna(!nowaKolumna);
                }}
              >
                <Plus aria-hidden="true" className="size-[15px]" />
                Kolumna
              </Button>
              <Button className="gap-1.5 shadow-none has-[>svg]:px-4" onClick={dodajWiersz}>
                <Plus aria-hidden="true" className="size-[15px]" />
                Wiersz
              </Button>
            </>
          )
        }
      />

      <div className="box-border flex w-full min-w-0 flex-col gap-5 px-7 pt-6 pb-10">
        <PageMasthead store={store} />

        {!store.readOnly && (
          <section
            ref={panelTabeli}
            tabIndex={-1}
            aria-labelledby={`tabela-${page.id}`}
            className="min-w-0 animate-[rh-rise_.6s_cubic-bezier(.16,1,.3,1)_both] rounded-[12px] border border-black/[.07] bg-white shadow-xs outline-none [animation-delay:90ms] motion-reduce:animate-none"
          >
            <div className="flex min-h-14 items-center justify-between gap-3 border-b border-black/[.07] px-6 py-2.5">
              <span id={`tabela-${page.id}`} className={cn(KK, "min-w-0 truncate")}>
                {":: 02 · "}
                <b>{tytul}</b>
                {` · ${rowsLabel(tree.total)}`}
              </span>
              <div className="flex min-w-0 flex-none items-center gap-2">
                {podpowiedz && <span className="max-w-[360px] truncate text-[12.5px] text-[#6b6b73]">{podpowiedz}</span>}
                {widok === "table" && <HiddenColumns store={store} />}
                <FilterButton store={store} />
                <label className="flex h-8 w-[220px] flex-none items-center gap-1.5 rounded-[6px] border border-black/10 bg-white px-2.5 text-[#6b6b73] shadow-xs focus-within:border-[#3f7350] focus-within:shadow-[0_0_0_3px_rgba(63,115,80,.15)]">
                  <Search aria-hidden="true" className="size-[13px] flex-none" />
                  <input
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="Szukaj w tabeli"
                    aria-label="Szukaj w tabeli"
                    className="w-full min-w-0 border-0 bg-transparent p-0 text-[13px] text-[#18181b] outline-none placeholder:text-[#6b6b73]"
                  />
                </label>
                <PageActions store={store} tree={tree} onImport={() => setImportCsv(true)} />
              </div>
            </div>
            <ViewBar store={store} />

            {widok !== "table" && rows.length > 0 && !tree.nodes.length ? (
              <NoMatch onClear={wyczyscSzukanie} />
            ) : widok === "cards" ? (
              <CardsView store={store} tree={tree} onOpen={otworzWiersz} onAdd={dodajWiersz} />
            ) : widok === "board" ? (
              <BoardView store={store} tree={tree} onOpen={otworzWiersz} />
            ) : (
              <PageGrid
                store={store}
                tree={tree}
                expanded={expanded}
                onExpanded={setExpanded}
                selected={selected}
                onSelected={(ids) => setZaznaczone({ widok: settings.active_view_id, ids })}
                panelRowId={panelRowId}
                onOpen={otworzWiersz}
                onDelete={usunWiersz}
                newColumn={nowaKolumna}
                onNewColumn={setNowaKolumna}
                addRef={nowyWiersz}
                onClearSearch={wyczyscSzukanie}
                onImport={() => setImportCsv(true)}
              />
            )}

            <div className="flex items-center gap-3 border-t border-black/[.07] px-6 py-3 font-mono text-[11.5px] leading-5 text-[#6b6b73]">
              <span role="status" className="truncate">
                {footer(visibleFields(fields, settings), tree)}
              </span>
              <span className="ml-auto truncate font-sans text-[12.5px]">{skroty}</span>
            </div>
          </section>
        )}
        {widok === "table" && (
          <BulkBar store={store} ids={[...selected]} tree={tree} panel={panelRowId === null ? null : panelFull ? "full" : "side"} onClear={() => setZaznaczone({ widok: null, ids: PUSTY })} />
        )}
      </div>

      <RowPanel store={pelny} rowId={panelRowId} full={panelFull} order={tree.order} onOpen={otworzWiersz} onFull={() => setPanelFull(!panelFull)} onClose={() => setPanelRowId(null)} />
      <ImportDialog store={store} open={importCsv} onOpenChange={setImportCsv} />
    </div>
  );
}
