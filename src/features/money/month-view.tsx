"use client";

// Ekran miesiąca „Pieniądze / listopad” (CMMoney): nagłówek ze strzałkami miesięcy i przełącznikiem widoków,
// odczyt sześciu liczb, wydatki dziennie, budżety kategorii, transakcje i prawa kolumna.
import { useState } from "react";
import Link from "next/link";
import { ChevronLeft, ChevronRight, Plus, Upload } from "lucide-react";

import { ModuleHeader } from "@/components/shell/module-header";
import { Button } from "@/components/ui/button";
import { addDays } from "@/features/calendar/view-range";
import { SEG } from "@/features/sport/sport-filters";
import { nazwaMiesiaca } from "@/features/sport/stats-model";
import { monthBounds } from "@/features/today/model";
import { cn } from "@/lib/utils";
import { AccountDialog } from "./account-dialog";
import { Budgets } from "./budgets";
import { CategoryDialog } from "./category-dialog";
import { DailyChart } from "./daily-chart";
import { ImportDialog } from "./import-dialog";
import { monthLead, monthReadout, monthStats, poprzedni, type Account, type Category, type MoneyData, type Tx } from "./model";
import { MonthSide } from "./month-side";
import { MoneyReadouts, ViewSwitch } from "./readouts";
import { TransactionDialog } from "./transaction-dialog";
import { TransactionsTable, type TxFilter } from "./transactions-table";

const WEJSCIE = "animate-[rh-rise_.6s_cubic-bezier(.16,1,.3,1)_both]";
const BEZ_FILTRA: TxFilter = { kind: "all", categoryId: null, query: "", all: false };
const STRZALKA =
  "h-8 rounded-none border-l border-black/10 px-2.5 first:border-l-0 hover:bg-[#f4f4f5] focus-visible:ring-inset has-[>svg]:px-2.5 disabled:pointer-events-auto disabled:cursor-default disabled:bg-white disabled:text-muted-foreground disabled:opacity-100";

export function MonthView({ data }: { data: MoneyData }) {
  const s = monthStats(data);
  const nazwa = nazwaMiesiaca(data.month);
  const biezacy = data.today.slice(0, 7);
  const [filtr, ustawFiltr] = useState(BEZ_FILTRA);
  // Zmiana miesiąca czyści filtr; bez `key`, bo liczby mają się przesunąć, a nie zamontować od nowa
  const [miesiacFiltra, setMiesiacFiltra] = useState(data.month);
  if (miesiacFiltra !== data.month) {
    setMiesiacFiltra(data.month);
    ustawFiltr(BEZ_FILTRA);
  }
  // Usunięta kategoria znika też z filtra, na stałe: „Cofnij” przywraca ją już bez filtra
  if (filtr.categoryId !== null && !data.categories.some((c) => c.id === filtr.categoryId)) ustawFiltr({ ...filtr, categoryId: null });
  const [nowa, setNowa] = useState<string | null>(null);
  // Okno transakcji: bez `edit` nowa
  const [okno, setOkno] = useState<{ edit?: Tx } | null>(null);
  const [importuje, setImportuje] = useState(false);
  // Okna konta i kategorii: bez `account` i `category` nowe. `id` = konto po imporcie, już ze świeżych danych
  const [konto, setKonto] = useState<{ account?: Account; id?: string } | null>(null);
  const [kategoria, setKategoria] = useState<{ category?: Category } | null>(null);

  // Strzałki: wstecz do pierwszego miesiąca z danymi, w przód do bieżącego; na krańcu zostaje zablokowany przycisk
  const wstecz = data.month > data.firstMonth ? poprzedni(data.month) : null;
  const naprzod = s.past ? addDays(monthBounds(data.month).to, 1).slice(0, 7) : null;
  const strzalki = [
    {
      m: wstecz,
      opis: wstecz ? `Poprzedni miesiąc: ${nazwaMiesiaca(wstecz)}` : "To pierwszy miesiąc z transakcjami",
      tresc: <ChevronLeft aria-hidden="true" className="size-[15px]" />,
    },
    { m: s.past ? biezacy : null, opis: undefined, tresc: "Bieżący" },
    {
      m: naprzod,
      opis: naprzod ? `Następny miesiąc: ${nazwaMiesiaca(naprzod)}` : "To bieżący miesiąc",
      tresc: <ChevronRight aria-hidden="true" className="size-[15px]" />,
    },
  ];

  return (
    <div className="flex min-w-0 flex-col">
      <ModuleHeader
        title={nazwa.charAt(0).toUpperCase() + nazwa.slice(1)}
        webParent="Pieniądze"
        webAction={
          <>
            <Button variant="outline" className="gap-1.5 border-black/10 bg-white has-[>svg]:px-4" onClick={() => setImportuje(true)}>
              <Upload aria-hidden="true" className="size-[15px]" />
              Importuj wyciąg
            </Button>
            <Button className="gap-1.5 shadow-none has-[>svg]:px-4" onClick={() => setOkno({})}>
              <Plus aria-hidden="true" className="size-[15px]" />
              Dodaj transakcję
            </Button>
          </>
        }
      />

      <div className="box-border flex w-full flex-col gap-4 px-7 pt-6 pb-10">
        <div className={cn("flex flex-wrap items-end justify-between gap-4", WEJSCIE)}>
          <div>
            <span className="kk">
              {`:: 01 · Pieniądze · ${nazwa} ${data.month.slice(0, 4)} · ${s.past ? "zamknięty miesiąc" : `dzień ${s.day} z ${s.days}`}`}
            </span>
            <h2 className="m-0 mt-1.5 font-[family-name:var(--font-dm-sans)] text-[44px] leading-[46px] font-medium tracking-[-.04em]">
              Pieniądze<span className="text-[#8a8a86]">{` / ${nazwa}`}</span>
            </h2>
            <p className="m-0 mt-1.5 text-sm leading-5 text-[#52525b]">{monthLead(data, s)}</p>
          </div>
          <div className="flex items-center gap-2">
            <div role="group" aria-label="Miesiąc" className={cn(SEG, "inline-flex")}>
              {strzalki.map(({ m, opis, tresc }, i) =>
                m ? (
                  <Button key={i} asChild variant="ghost" className={STRZALKA}>
                    <Link href={m === biezacy ? "/pieniadze" : `/pieniadze?miesiac=${m}`} scroll={false} aria-label={opis} title={opis}>
                      {tresc}
                    </Link>
                  </Button>
                ) : (
                  <Button key={i} variant="ghost" disabled aria-label={opis} title={opis} className={STRZALKA}>
                    {tresc}
                  </Button>
                ),
              )}
            </div>
            <ViewSwitch active="miesiac" />
          </div>
        </div>

        <div className={cn("[animation-delay:40ms]", WEJSCIE)}>
          <MoneyReadouts items={monthReadout(data, s)} label="Odczyt miesiąca" />
        </div>

        <div className="grid grid-cols-[minmax(0,1fr)_340px] items-start gap-4 max-[1100px]:grid-cols-1">
          <div className="flex min-w-0 flex-col gap-4">
            <div className={cn("[animation-delay:80ms]", WEJSCIE)}>
              <DailyChart data={data} stats={s} />
            </div>
            <div className={cn("[animation-delay:120ms]", WEJSCIE)}>
              <Budgets
                data={data}
                stats={s}
                selected={filtr.categoryId}
                // Kategorie mają tylko wydatki, więc wybór przełącza też zakładkę tabeli
                onSelect={(categoryId) => ustawFiltr({ ...filtr, categoryId, kind: categoryId === null ? filtr.kind : "expense" })}
                onEditCategory={(category) => setKategoria({ category })}
                onAddCategory={() => setKategoria({})}
              />
            </div>
            <div className={cn("[animation-delay:160ms]", WEJSCIE)}>
              <TransactionsTable
                data={data}
                filter={filtr}
                onFilter={ustawFiltr}
                highlightId={nowa}
                onHighlight={setNowa}
                onEdit={(edit) => setOkno({ edit })}
              />
            </div>
          </div>
          <MonthSide data={data} stats={s} onOpenAccount={(account) => setKonto({ account })} onAddAccount={() => setKonto({})} />
        </div>
      </div>

      {okno && (
        <TransactionDialog data={data} edit={okno.edit} categoryId={filtr.categoryId ?? undefined} onClose={() => setOkno(null)} onSaved={setNowa} />
      )}
      {importuje && <ImportDialog data={data} onClose={() => setImportuje(false)} onFixBalance={(id) => setKonto({ id })} />}
      {konto && (
        <AccountDialog
          data={data}
          account={konto.id ? data.accounts.find((a) => a.id === konto.id) : konto.account}
          onClose={() => setKonto(null)}
          onCorrection={setNowa}
        />
      )}
      {kategoria && <CategoryDialog data={data} category={kategoria.category} onClose={() => setKategoria(null)} />}
    </div>
  );
}
