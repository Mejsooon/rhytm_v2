"use client";

import * as React from "react";
import { Plus } from "lucide-react";
import { toast } from "sonner";

import { ActionPopover, Button } from "@/components/controls";
import { ModuleHeader } from "@/components/shell/module-header";
import { renamePage, setPageIcon } from "./actions";
import { IconPicker } from "./icon-picker";
import { PageIcon } from "./page-icon";
import type { LoadedPage } from "./load-page";
import { BLAD_ZAPISU } from "./messages";
import { TEMPLATES } from "./templates";
import { PageTable } from "./table/page-table";

// Moduł z katalogu (Książki, Projekty, Strony WWW, Subskrypcje) wg S2Table: nagłówek z przyciskiem „Nowa …”,
// tytuł 24 px (ikona zmienia się po najechaniu), opis szablonu i tabele. Bloków innych niż tabela już nie ma.
export function ModuleView({ data }: { data: LoadedPage }) {
  const { page } = data;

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
  return (
    <>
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
      {/* S2Table: 24 px dookoła, 16 px między sekcjami; web (NWTable): 30 px 32 px, 20 px między sekcjami */}
      <div className="box-border flex w-full min-w-0 flex-col gap-3 px-6 pt-6 pb-40 max-[799px]:gap-2.5 max-[799px]:px-4 max-[799px]:pt-2 max-[799px]:pb-6 min-[800px]:gap-5 min-[800px]:px-8 min-[800px]:pt-[30px]">
        {/* Tytuł; grupa „tytul” pokazuje po najechaniu przycisk ikony. */}
        <div className="group/tytul relative flex flex-col">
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
          />
        ))}
      </div>
    </>
  );
}
