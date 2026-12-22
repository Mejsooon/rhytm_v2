"use client";

import { useState } from "react";
import Link from "next/link";
import { ChevronLeft, ChevronRight, Plus, Upload } from "lucide-react";

import { KpiRow } from "@/components/kpi-row";
import { PageHeading } from "@/components/page-heading";
import { ModuleHeader } from "@/components/shell/module-header";
import { Button } from "@/components/ui/button";
import { addDays } from "@/features/calendar/view-range";
import { SEG } from "@/features/sport/sport-filters";
import { monthNameOf } from "@/features/sport/stats-model";
import { monthBounds } from "@/features/today/model";
import { cn } from "@/lib/utils";
import { AccountDialog } from "./account-dialog";
import { Budgets } from "./budgets";
import { CategoryDialog } from "./category-dialog";
import { DailyChart } from "./daily-chart";
import { ImportDialog } from "./import-dialog";
import { monthKpis, monthStats, previousMonth, type Account, type Category, type MoneyData, type Tx } from "./model";
import { AccountsPanel, PaymentsPanel } from "./month-panels";
import { ViewSwitch } from "./readouts";
import { TransactionDialog } from "./transaction-dialog";
import { TransactionsTable, type TxFilter } from "./transactions-table";

const ENTRANCE = "animate-[rh-rise_.6s_cubic-bezier(.16,1,.3,1)_both]";
const NO_FILTER: TxFilter = { kind: "all", categoryId: null, query: "", all: false };
const ARROW =
  "h-[34px] rounded-none border-l border-black/10 px-2.5 first:border-l-0 hover:bg-[#f4f4f5] focus-visible:ring-inset has-[>svg]:px-2.5 disabled:pointer-events-auto disabled:cursor-default disabled:bg-white disabled:text-muted-foreground disabled:opacity-100";

export function MonthView({ data }: { data: MoneyData }) {
  const s = monthStats(data);
  const monthName = monthNameOf(data.month);
  const currentMonth = data.today.slice(0, 7);
  const [filter, setFilter] = useState(NO_FILTER);
  // Changing the month clears the filter; no `key`, because the numbers should roll, not mount again
  const [filterMonth, setFilterMonth] = useState(data.month);
  if (filterMonth !== data.month) {
    setFilterMonth(data.month);
    setFilter(NO_FILTER);
  }
  // A deleted category leaves the filter for good: undo brings it back without the filter
  if (filter.categoryId !== null && !data.categories.some((c) => c.id === filter.categoryId)) setFilter({ ...filter, categoryId: null });
  const [highlightId, setHighlightId] = useState<string | null>(null);
  // Without `edit` a new one
  const [dialog, setDialog] = useState<{ edit?: Tx } | null>(null);
  const [importing, setImporting] = useState(false);
  // Without `account` and `category` new ones. `id` = the account after an import, taken from fresh data
  const [accountDialog, setAccountDialog] = useState<{ account?: Account; id?: string } | null>(null);
  const [categoryDialog, setCategoryDialog] = useState<{ category?: Category } | null>(null);

  const prevMonth = data.month > data.firstMonth ? previousMonth(data.month) : null;
  const nextMonth = s.past ? addDays(monthBounds(data.month).to, 1).slice(0, 7) : null;
  const arrows = [
    {
      m: prevMonth,
      label: prevMonth ? `Poprzedni miesiąc: ${monthNameOf(prevMonth)}` : "To pierwszy miesiąc z transakcjami",
      content: <ChevronLeft aria-hidden="true" className="size-[15px]" />,
    },
    { m: s.past ? currentMonth : null, label: undefined, title: "To bieżący miesiąc", content: "Bieżący" },
    {
      m: nextMonth,
      label: nextMonth ? `Następny miesiąc: ${monthNameOf(nextMonth)}` : "To bieżący miesiąc",
      content: <ChevronRight aria-hidden="true" className="size-[15px]" />,
    },
  ];

  return (
    <div className="flex min-w-0 flex-col">
      <ModuleHeader
        ask
        title={monthName.charAt(0).toUpperCase() + monthName.slice(1)}
        webParent="Pieniądze"
        webAction={
          <>
            <Button variant="outline" className="gap-1.5 border-black/10 bg-white has-[>svg]:px-4" onClick={() => setImporting(true)}>
              <Upload aria-hidden="true" className="size-[15px]" />
              Importuj wyciąg
            </Button>
            <Button className="gap-1.5 shadow-none has-[>svg]:px-4" onClick={() => setDialog({})}>
              <Plus aria-hidden="true" className="size-[15px]" />
              Dodaj transakcję
            </Button>
          </>
        }
      />

      <div className="box-border flex w-full flex-col gap-4 px-7 pt-6 pb-10">
        <PageHeading
          label={`01 · Pieniądze · ${monthName} ${data.month.slice(0, 4)} · ${s.past ? "zamknięty miesiąc" : `dzień ${s.day} z ${s.days}`}`}
          title="Pieniądze"
          after={monthName}
          spaceBelow
        >
          <PaymentsPanel data={data} stats={s} />
          <AccountsPanel data={data} stats={s} onOpenAccount={(account) => setAccountDialog({ account })} onAddAccount={() => setAccountDialog({})} />
          <div role="group" aria-label="Miesiąc" className={cn(SEG, "inline-flex")}>
            {arrows.map(({ m, label, title = label, content }, i) =>
              m ? (
                <Button key={i} asChild variant="ghost" className={ARROW}>
                  <Link href={m === currentMonth ? "/pieniadze" : `/pieniadze?miesiac=${m}`} scroll={false} aria-label={label} title={label}>
                    {content}
                  </Link>
                </Button>
              ) : (
                <Button key={i} variant="ghost" disabled aria-label={label} title={title} className={ARROW}>
                  {content}
                </Button>
              ),
            )}
          </div>
          <ViewSwitch active="month" />
        </PageHeading>

        <div className={cn("[animation-delay:40ms]", ENTRANCE)}>
          <KpiRow label="Odczyt miesiąca" items={monthKpis(data, s)} />
        </div>
        <div className={cn("[animation-delay:80ms]", ENTRANCE)}>
          <DailyChart data={data} stats={s} />
        </div>
        <div className={cn("[animation-delay:120ms]", ENTRANCE)}>
          <Budgets
            data={data}
            stats={s}
            selected={filter.categoryId}
            // Only expenses have categories, so the choice also switches the table's tab
            onSelect={(categoryId) => setFilter({ ...filter, categoryId, kind: categoryId === null ? filter.kind : "expense" })}
            onEditCategory={(category) => setCategoryDialog({ category })}
            onAddCategory={() => setCategoryDialog({})}
          />
        </div>
        <div className={cn("[animation-delay:160ms]", ENTRANCE)}>
          <TransactionsTable
            data={data}
            filter={filter}
            onFilter={setFilter}
            highlightId={highlightId}
            onHighlight={setHighlightId}
            onEdit={(edit) => setDialog({ edit })}
          />
        </div>
      </div>

      {dialog && (
        <TransactionDialog data={data} edit={dialog.edit} categoryId={filter.categoryId ?? undefined} onClose={() => setDialog(null)} onSaved={setHighlightId} />
      )}
      {importing && <ImportDialog data={data} onClose={() => setImporting(false)} onFixBalance={(id) => setAccountDialog({ id })} />}
      {accountDialog && (
        <AccountDialog
          data={data}
          account={accountDialog.id ? data.accounts.find((a) => a.id === accountDialog.id) : accountDialog.account}
          onClose={() => setAccountDialog(null)}
          onCorrection={setHighlightId}
        />
      )}
      {categoryDialog && <CategoryDialog data={data} category={categoryDialog.category} onClose={() => setCategoryDialog(null)} />}
    </div>
  );
}
