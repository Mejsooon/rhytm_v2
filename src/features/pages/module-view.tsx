"use client";

import * as React from "react";
import Link from "next/link";
import { ChevronLeft, Plus } from "lucide-react";
import { toast } from "sonner";

import { ActionPopover, Button } from "@/components/controls";
import { ModuleHeader } from "@/components/shell/module-header";
import { renamePage, setPageIcon } from "./actions";
import { usePagesStore } from "./use-pages-store";
import { IconPicker } from "./icon-picker";
import { PageIcon } from "./page-icon";
import { PageMenu } from "./page-menu";
import type { LoadedPage } from "./load-page";
import type { PageSummary } from "./load-pages";
import { BLAD_ZAPISU } from "./messages";
import { rowsForm, rowsLabel } from "./rows-label";
import { TEMPLATES } from "./templates";
import { PageTable } from "./table/page-table";
import { MBooks } from "./table/mobile/m-books";
import { MProjects } from "./table/mobile/m-projects";
import { MWebsites } from "./table/mobile/m-websites";
import { MSubs } from "./table/mobile/m-subs";

// Przycisk „Więcej” w nagłówku telefonu: kwadrat 44 px jak .btng.ic z makiety
const PRZYCISK_WIECEJ =
  "inline-flex size-11 flex-none cursor-pointer items-center justify-center rounded-md border border-transparent bg-transparent p-0 font-[inherit] text-foreground hover:bg-accent";

// Moduł z katalogu (Książki, Projekty, Strony WWW, Subskrypcje) wg S2Table: nagłówek z przyciskiem „Nowa …”,
// tytuł 24 px (ikona zmienia się po najechaniu), opis szablonu i tabele. Bloków innych niż tabela już nie ma.
// Telefon: nagłówek .m-head z „Wstecz” do /wiecej i menu modułu; moduły z katalogu mają własne ekrany (MNBooks, MNProjects, MNWebsites, Subskrypcje), ogólny nagłówek zostaje dla tabel bez szablonu.
// `pages` — cała lista stron dla „Przenieś wyżej / niżej” w menu modułu na telefonie.
export function ModuleView({ data, pages }: { data: LoadedPage; pages?: PageSummary[] }) {
  const { page } = data;
  const listaStron = React.useMemo(
    () => (pages?.some((p) => p.id === page.id) ? pages : [page]),
    [pages, page],
  );
  const pagesStore = usePagesStore(listaStron);
  // Moduł z magazynu (ulubione, ikona i nazwa zmienione w menu)
  const stronaWMenu = pagesStore.pages.find((p) => p.id === page.id) ?? page;
  const tytulRef = React.useRef<HTMLInputElement>(null);

  // Tytuł i ikona: lokalny szkic + ostatnia zapisana wartość (resync przy nowych danych z serwera)
  const [tytul, setTytul] = React.useState(page.title);
  const [zapisanyTytul, setZapisanyTytul] = React.useState(page.title);
  const [tytulZrodlo, setTytulZrodlo] = React.useState(page.title);
  if (tytulZrodlo !== page.title) {
    setTytulZrodlo(page.title);
    setTytul(page.title);
    setZapisanyTytul(page.title);
  }
  const [ikona, setIkona] = React.useState(page.icon);
  const [ikonaZrodlo, setIkonaZrodlo] = React.useState(page.icon);
  if (ikonaZrodlo !== page.icon) {
    setIkonaZrodlo(page.icon);
    setIkona(page.icon);
  }
  const [wyborIkony, setWyborIkony] = React.useState(false);

  async function zapiszTytul() {
    if (tytul === zapisanyTytul) return;
    const poprzedni = zapisanyTytul;
    setZapisanyTytul(tytul);
    let udane = false;
    try {
      udane = (await renamePage(page.id, tytul)).ok;
    } catch {
      udane = false;
    }
    if (!udane) {
      setTytul(poprzedni);
      setZapisanyTytul(poprzedni);
      toast.error(BLAD_ZAPISU);
    }
  }

  async function zmienIkone(nowa: string) {
    const poprzednia = ikona;
    setWyborIkony(false);
    if (nowa === poprzednia) return;
    setIkona(nowa);
    let udane = false;
    try {
      udane = (await setPageIcon(page.id, nowa)).ok;
    } catch {
      udane = false;
    }
    if (!udane) {
      setIkona(poprzednia);
      toast.error(BLAD_ZAPISU);
    }
  }

  const sciezka = tytul.trim() === "" ? "Bez tytułu" : tytul;
  const szablon = page.templateKey ? TEMPLATES[page.templateKey] : null;
  const tabele = data.blocks.filter((b) => b.type === "table").sort((a, b) => a.position - b.position);
  // Przycisk główny nagłówka (NWBooks: „Dodaj książkę”) dodaje wiersz do pierwszej tabeli modułu
  const pierwszaTabela = tabele[0];
  const nowyWierszRef = React.useRef<(() => void) | null>(null);
  // Subskrypcje na telefonie (CMSubs): tabela z polami Kwota cykliczna i Data odnowienia ma własny ekran
  const blokSubs =
    page.templateKey === "subscriptions"
      ? tabele.find((b) => b.fields.some((f) => f.type === "recurring") && b.fields.some((f) => f.type === "renewal"))
      : undefined;
  // Książki na telefonie (MNBooks): pierwsza tabela modułu ma własny ekran
  const blokBooks = page.templateKey === "books" ? pierwszaTabela : undefined;
  // Projekty na telefonie (MNProjects): pierwsza tabela modułu ma własny ekran z Listą i Tablicą
  const blokProjects = page.templateKey === "projects" ? pierwszaTabela : undefined;
  // Strony WWW na telefonie (MNWebsites): pierwsza tabela modułu ma własny ekran
  const blokWebsites = page.templateKey === "websites" ? pierwszaTabela : undefined;
  const wlasnyEkran = blokSubs ?? blokBooks ?? blokProjects ?? blokWebsites;

  // Dopisek w arkuszu menu modułu: wiersze i pola wszystkich tabel
  const wiersze = tabele.reduce((suma, b) => suma + b.rows.filter((r) => r.deletedAt === null).length, 0);
  const pola = tabele.reduce((suma, b) => suma + b.fields.length, 0);
  const formaPol = rowsForm(pola);
  const dopisek = `${rowsLabel(wiersze)} · ${pola} ${formaPol === "one" ? "pole" : formaPol === "few" ? "pola" : "pól"}`;
  // Fokus wraca na przycisk menu dopiero po zamknięciu arkusza, więc przenosimy go chwilę później
  const przyZmianieNazwy = () => setTimeout(() => tytulRef.current?.focus(), 50);

  return (
    <>
      {/* Telefon ma własny nagłówek niżej */}
      <ModuleHeader
        title={sciezka}
        webParent="Moduły"
        webOnly
        webAction={
          pierwszaTabela &&
          szablon && (
            <Button variant="primary" onClick={() => nowyWierszRef.current?.()}>
              <Plus size={16} aria-hidden="true" />
              {szablon.newLabel}
            </Button>
          )
        }
      />
      {!wlasnyEkran && (
        <header className="m-head flex-none px-2 min-[800px]:hidden">
          <Button variant="ghost" icon asChild>
            <Link href="/wiecej" aria-label="Wstecz">
              <ChevronLeft size={20} aria-hidden="true" />
            </Link>
          </Button>
          <div className="flex-1" />
          <PageMenu
            page={stronaWMenu}
            pages={pagesStore.pages}
            store={pagesStore}
            onRename={przyZmianieNazwy}
            sheet
            triggerLabel="Więcej"
            meta={dopisek}
            triggerClassName={PRZYCISK_WIECEJ}
          />
        </header>
      )}
      {/* S2Table: 24 px dookoła, 16 px między sekcjami */}
      <div className="box-border flex w-full min-w-0 flex-col gap-3 px-6 pt-6 pb-40 max-[799px]:gap-2.5 max-[799px]:px-4 max-[799px]:pt-2 max-[799px]:pb-6 min-[800px]:gap-4">
        {/* Tytuł; grupa „tytul” pokazuje po najechaniu przycisk ikony. Telefon Subskrypcji: tytuł rysuje MSubs */}
        <div className={`group/tytul relative flex flex-col ${wlasnyEkran ? "max-[799px]:hidden" : ""}`}>
          {/* Nad tytułem, w odstępie od nagłówka — bez przesuwania układu S2Table */}
          <div className="absolute -top-6 left-0 max-[799px]:hidden">
            <ActionPopover
              open={wyborIkony}
              onOpenChange={setWyborIkony}
              width={300}
              ariaLabel="Wybór ikony"
              trigger={
                // .btng.xs w kolorze #686868: „Dodaj ikonę” albo mała ikona i „Zmień ikonę” po najechaniu na tytuł
                <Button
                  variant="ghost"
                  size="xs"
                  aria-label={ikona === "" ? undefined : "Zmień ikonę strony"}
                  className={
                    ikona === ""
                      ? "text-muted-foreground"
                      : "text-muted-foreground opacity-0 transition-opacity duration-[120ms] group-hover/tytul:opacity-100 focus-visible:opacity-100 aria-expanded:opacity-100"
                  }
                >
                  {ikona !== "" && <PageIcon icon={ikona} size={14} />}
                  {ikona === "" ? "Dodaj ikonę" : "Zmień ikonę"}
                </Button>
              }
            >
              <IconPicker value={ikona} onPick={zmienIkone} />
            </ActionPopover>
          </div>
          <input
            ref={tytulRef}
            type="text"
            value={tytul}
            onChange={(e) => setTytul(e.target.value)}
            onBlur={zapiszTytul}
            placeholder="Bez tytułu"
            aria-label="Nazwa strony"
            className="w-full min-w-0 border-0 bg-transparent p-0 font-[inherit] text-2xl font-semibold tracking-[-0.02em] text-foreground outline-none"
          />
          {/* Opis szablonu pod tytułem (S2Table, .muted) */}
          {szablon && <p className="mt-1 mb-0 text-sm text-muted-foreground">{szablon.desc}</p>}
        </div>

        {tabele.map((b) => (
          <PageTable
            key={b.id}
            block={b}
            today={data.today}
            templateKey={page.templateKey}
            title={sciezka}
            newRowRef={b === pierwszaTabela ? nowyWierszRef : undefined}
            // Telefon, Subskrypcje: ekran CMSubs z tego samego magazynu co tabela
            renderPhone={
              b === blokSubs
                ? (api) => (
                    <MSubs
                      title={sciezka}
                      fields={api.fields}
                      rows={api.rows}
                      allRows={api.allRows}
                      today={data.today}
                      menu={
                        <PageMenu
                          page={stronaWMenu}
                          pages={pagesStore.pages}
                          store={pagesStore}
                          onRename={przyZmianieNazwy}
                          sheet
                          triggerLabel="Więcej"
                          meta={rowsLabel(api.rows.length)}
                          triggerClassName={PRZYCISK_WIECEJ}
                        />
                      }
                      onNewRow={api.newRow}
                      onEditRow={api.editRow}
                    />
                  )
                : b === blokBooks
                  ? (api) => (
                      <MBooks
                        title={sciezka}
                        api={api}
                        today={data.today}
                        menu={
                          <PageMenu
                            page={stronaWMenu}
                            pages={pagesStore.pages}
                            store={pagesStore}
                            onRename={przyZmianieNazwy}
                            sheet
                            triggerLabel="Więcej"
                            meta={rowsLabel(api.allRows.length)}
                            triggerClassName={PRZYCISK_WIECEJ}
                          />
                        }
                      />
                    )
                  : b === blokProjects
                    ? (api) => (
                        <MProjects
                          title={sciezka}
                          api={api}
                          today={data.today}
                          board={api.board}
                          menu={
                            <PageMenu
                              page={stronaWMenu}
                              pages={pagesStore.pages}
                              store={pagesStore}
                              onRename={przyZmianieNazwy}
                              sheet
                              triggerLabel="Więcej"
                              meta={rowsLabel(api.allRows.length)}
                              triggerClassName={PRZYCISK_WIECEJ}
                            />
                          }
                        />
                      )
                    : b === blokWebsites
                      ? (api) => (
                          <MWebsites
                            title={sciezka}
                            api={api}
                            today={data.today}
                            menu={
                              <PageMenu
                                page={stronaWMenu}
                                pages={pagesStore.pages}
                                store={pagesStore}
                                onRename={przyZmianieNazwy}
                                sheet
                                triggerLabel="Więcej"
                                meta={rowsLabel(api.allRows.length)}
                                triggerClassName={PRZYCISK_WIECEJ}
                              />
                            }
                          />
                        )
                      : undefined
            }
          />
        ))}
      </div>
    </>
  );
}
