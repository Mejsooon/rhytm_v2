"use client";

// The blocks under the buttons beside the title of the month: "Płatności" and "Konta" (CMMoney, 21.12)
import { useState } from "react";
import Link from "next/link";
import { Plus } from "lucide-react";
import { toast } from "sonner";

import { HEADING_PANEL_LINK, HeadingPanel, HeadingPanelButton } from "@/components/page-heading";
import { Button } from "@/components/ui/button";
import { NumberTicker } from "@/components/ui/number-ticker";
import { SAVE_ERROR, useUndoToast } from "@/features/sport/sport-dialog";
import { monthNameOf } from "@/features/sport/stats-model";
import { monthBounds } from "@/features/today/model";
import { cn } from "@/lib/utils";
import { unarchiveAccount, undoAccount } from "./actions";
import { dayMonth, formatMoney, inDays, upcomingPayments, type Account, type MoneyData, type MonthStats } from "./model";

const ICON = "grid size-[30px] flex-none place-items-center rounded-md";
const NUMBER = "font-mono text-sm whitespace-nowrap";
const KIND_LABELS: Record<Account["kind"], string> = { own: "osobiste", card: "karta", cash: "gotówka", savings: "oszczędności" };

export function PaymentsPanel({ data, stats: s }: { data: MoneyData; stats: MonthStats }) {
  const money = (cents: number) => formatMoney(cents, data.currency);
  const fixedId = data.categories.find((c) => c.system === "fixed")?.id;
  const payments = s.past
    ? data.txs
        .filter((t) => t.kind === "expense" && t.categoryId === fixedId)
        // Transactions are newest first, and the list starts at the beginning of the month
        .reverse()
        .map((t) => ({
          id: t.id,
          date: t.date,
          name: t.description,
          sub: `z konta ${data.accounts.find((a) => a.id === t.accountId)?.name ?? "—"}`,
          amount: t.amount,
          tripId: undefined,
        }))
    : upcomingPayments(data).map(({ id, date, days, name, amount, sub, booking }) => ({
        id,
        date,
        name,
        sub: `${inDays(days)} · ${booking ? "podróż" : sub?.cycle === "year" ? "rocznie" : "miesięcznie"}`,
        amount,
        tripId: booking?.tripId,
      }));
  const title = s.past ? "Opłacone płatności" : "Najbliższe płatności";

  return (
    <HeadingPanel
      label="Płatności"
      count={payments.length}
      emptyReason={payments.length > 0 ? undefined : s.past ? "Bez stałych płatności w tym miesiącu" : "Brak płatności w najbliższych 30 dniach"}
      title={
        <>
          <b>{title}</b> · {s.past ? monthNameOf(data.month) : "30 dni"}
        </>
      }
      className="w-[400px]"
      ask={{ detail: payments.map((p) => `${p.name} ${dayMonth(p.date)} ${money(p.amount)}`).join(", ") }}
    >
      <ul className="m-0 flex max-h-[min(600px,70vh)] list-none flex-col overflow-y-auto p-2">
        {payments.map((p, i) => (
          <li key={p.id} className={cn("grid h-[46px] grid-cols-[36px_minmax(0,1fr)_auto] items-center gap-3 rounded-lg px-3", !s.past && i === 0 && "bg-[#fdf8e4]")}>
            <span className="flex size-9 flex-col items-center justify-center rounded-[3px] border border-black/[.07] bg-white font-mono">
              <b className="text-sm leading-[15px] font-medium">{p.date.slice(8)}</b>
              <small className="text-xs leading-3 tracking-[.04em] text-muted-foreground uppercase">{monthNameOf(p.date).slice(0, 3)}</small>
            </span>
            <span className="flex min-w-0 flex-col">
              <b className="truncate text-sm leading-5 font-medium">
                {p.tripId ? (
                  <Link
                    href={`/podroze/${p.tripId}`}
                    title="Otwórz wyjazd"
                    className="rounded-sm text-inherit no-underline underline-offset-3 outline-none hover:underline focus-visible:shadow-focus"
                  >
                    {p.name}
                  </Link>
                ) : (
                  p.name
                )}
              </b>
              <span className="truncate text-[13px] leading-[18px] text-muted-foreground">{p.sub}</span>
            </span>
            <span className={NUMBER}>{money(p.amount)}</span>
          </li>
        ))}
      </ul>
      <div className="flex min-h-11 items-center justify-between gap-3 border-t border-black/[.07] px-5 font-mono text-xs whitespace-nowrap text-muted-foreground">
        <span>{`razem ${money(payments.reduce((a, p) => a + p.amount, 0))}`}</span>
        <Link href="/pieniadze/subskrypcje" className={cn(HEADING_PANEL_LINK, "font-sans text-[13px] tracking-normal normal-case")}>
          Wszystkie subskrypcje →
        </Link>
      </div>
    </HeadingPanel>
  );
}

export function AccountsPanel({
  data,
  stats: s,
  onOpenAccount,
  onAddAccount,
}: {
  data: MoneyData;
  stats: MonthStats;
  onOpenAccount: (a: Account) => void;
  onAddAccount: () => void;
}) {
  const [archiveOpen, setArchiveOpen] = useState(false);
  const [restoring, setRestoring] = useState(false);
  const undoToast = useUndoToast();
  const money = (cents: number, dec?: 0 | 2) => formatMoney(cents, data.currency, dec);

  // In an older month an account without a balance or started later is hidden
  const accounts = data.accounts.filter((a) => !a.archived && !(s.past && a.balance === null));
  const balances = accounts.flatMap((a) => (a.balance === null ? [] : [a.balance]));
  const sum = balances.length > 0 ? money(balances.reduce((a, b) => a + b, 0), 0) : "—";
  const archived = data.accounts.filter((a) => a.archived);

  async function restore(a: Account) {
    setRestoring(true);
    const result = await unarchiveAccount(a.id).catch(() => null);
    setRestoring(false);
    if (!result?.ok) return void toast.error(result?.message ?? SAVE_ERROR);
    const { undo } = result;
    undoToast(`Przywrócono konto „${a.name}”`, undo === undefined ? undefined : () => undoAccount(undo));
  }

  return (
    <HeadingPanel
      label="Konta"
      title={
        <>
          <b>Konta</b>
          {s.past && ` · na ${dayMonth(monthBounds(data.month).to)}`}
        </>
      }
      side={
        <span className="-mr-2 inline-flex items-center gap-1.5">
          <span className="kk-12">
            <b>{sum}</b>
          </span>
          <HeadingPanelButton variant="ghost" size="icon-sm" aria-label="Dodaj konto" title="Dodaj konto" onClick={onAddAccount}>
            <Plus aria-hidden="true" className="size-3.5" />
          </HeadingPanelButton>
        </span>
      }
      className="w-[400px]"
      ask={{ detail: `razem ${sum}: ${accounts.map((a) => `${a.name} ${a.balance === null ? "bez salda" : money(a.balance)}`).join(", ")}` }}
    >
      {accounts.length === 0 ? (
        <p className="m-0 px-5 py-4 text-[13px] leading-5 text-muted-foreground">Żadne konto nie miało jeszcze salda.</p>
      ) : (
        <ul className="m-0 list-none px-5 pt-1.5 pb-2.5">
          {accounts.map((a) => (
            <li key={a.id} className="flex h-[52px] items-center border-t border-black/[.07] first:border-t-0">
              <HeadingPanelButton
                variant="ghost"
                aria-label={`${a.name}, ${a.balance === null ? "ustaw saldo" : `saldo ${money(a.balance)}`}, edytuj`}
                onClick={() => onOpenAccount(a)}
                className="-mx-2 h-[48px] w-[calc(100%+16px)] justify-start gap-3 rounded-md px-2 text-left font-normal hover:bg-black/[.04] focus-visible:shadow-focus-inset"
              >
                <span aria-hidden="true" className={cn(ICON, "bg-[#f4f4f5] font-mono text-xs font-medium text-[#3f3f46] uppercase")}>
                  {a.kind === "savings" || !a.bank ? a.name[0] : a.bank.length <= 4 ? a.bank : a.bank[0]}
                </span>
                <span className="flex min-w-0 flex-1 flex-col">
                  <b className="truncate text-sm leading-5 font-medium">{a.name}</b>
                  <span className="truncate text-[13px] leading-[18px] text-[#52525b]">
                    {`${a.bank || KIND_LABELS[a.kind]}${a.id === data.defaultAccountId ? " · domyślne" : ""}`}
                  </span>
                </span>
                {a.balance === null ? (
                  <b className="text-[13px] font-medium text-[#2f5239] underline underline-offset-3">Ustaw saldo</b>
                ) : (
                  <b className={cn(NUMBER, "font-medium")}>
                    <NumberTicker value={a.balance} format={(v) => money(v)} />
                  </b>
                )}
              </HeadingPanelButton>
            </li>
          ))}
        </ul>
      )}
      {archived.length > 0 && (
        <div className="border-t border-black/[.07] px-5 pt-2 pb-3">
          <button
            type="button"
            aria-expanded={archiveOpen}
            onClick={() => setArchiveOpen(!archiveOpen)}
            className="cursor-pointer rounded-sm border-0 bg-transparent px-0 py-1 text-[13px] leading-[18px] text-muted-foreground outline-none hover:text-[#18181b] focus-visible:shadow-focus"
          >
            {`Zarchiwizowane (${archived.length})`}
          </button>
          {archiveOpen && (
            <ul className="m-0 mt-1 list-none p-0">
              {archived.map((a) => (
                <li key={a.id} className="flex h-10 items-center justify-between gap-3 text-muted-foreground">
                  <span className="truncate text-[13px] leading-[18px]">{a.name}</span>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={restoring}
                    aria-label={`Przywróć konto ${a.name}`}
                    className="border-black/10 bg-white text-[13px] text-[#18181b] hover:bg-[#f6f6f6]"
                    onClick={() => void restore(a)}
                  >
                    Przywróć
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </HeadingPanel>
  );
}
