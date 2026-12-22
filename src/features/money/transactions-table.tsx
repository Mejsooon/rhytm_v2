"use client";

import { useRef } from "react";
import Link from "next/link";
import { Ellipsis, Search } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { SAVE_ERROR, useUndoToast } from "@/features/sport/sport-dialog";
import { paymentText } from "@/features/travel/model";
import { cn } from "@/lib/utils";
import { foldText } from "@/features/pages/table-model";
import { deleteTransactions, discardTransaction, duplicateTransaction, restoreTransactions } from "./actions";
import { categoryColor, dayMonth, formatMoney, type MoneyData, type Tx } from "./model";

export type TxFilter = { kind: "all" | "expense" | "income"; categoryId: string | null; query: string; all: boolean };

const TABS = [
  ["all", "Wszystkie"],
  ["expense", "Wydatki"],
  ["income", "Przychody"],
] as const;
const VISIBLE_ROWS = 8;
const TH = "h-10 border-b border-black/[.07] bg-[#fafafa] px-2.5 text-left font-mono text-xs font-medium tracking-[.07em] whitespace-nowrap text-muted-foreground uppercase first:pl-6 last:pr-4";
const TD = "h-12 truncate border-t border-black/[.07] px-2.5 py-0 align-middle group-first/t:border-t-0 first:pl-6 last:pr-4";
const MENU_ITEM = "rounded-lg px-2 py-1.5 text-[13px] leading-5 font-medium text-foreground focus:bg-[#f4f4f5]";

export function TransactionsTable({
  data,
  filter,
  onFilter,
  highlightId,
  onHighlight,
  onEdit,
}: {
  data: MoneyData;
  filter: TxFilter;
  onFilter: (f: TxFilter) => void;
  highlightId: string | null;
  onHighlight: (id: string | null) => void;
  // Without it the menu has no "Edytuj"
  onEdit?: (tx: Tx) => void;
}) {
  const undoToast = useUndoToast();
  const money = (cents: number) => formatMoney(cents, data.currency);
  const accountName = (id: string | null) => data.accounts.find((a) => a.id === id)?.name ?? "—";
  const describeTx = (t: Tx) => (t.kind === "transfer" ? `${accountName(t.accountId)} → ${accountName(t.toAccountId)}` : paymentText(t));
  // A transfer has no sign, a correction has its own, and a trip refund (a negative expense) comes out positive
  const signedAmount = (t: Tx) => (t.kind === "expense" ? -t.amount : t.amount);

  const category = data.categories.find((c) => c.id === filter.categoryId);
  const query = foldText(filter.query.trim());
  const matching = data.txs.filter(
    (t) =>
      (!category || t.categoryId === category.id) &&
      (filter.kind === "all" || t.kind === filter.kind) &&
      (query === "" || foldText(describeTx(t)).includes(query)),
  );
  const sum = matching.filter((t) => t.kind === "expense" || t.kind === "income").reduce((a, t) => a + signedAmount(t), 0);

  // Rows being saved: a second click in a closing menu does not save twice, and other rows keep working
  const inFlight = useRef(new Set<string>());

  async function duplicate(t: Tx) {
    if (inFlight.current.has(t.id)) return;
    inFlight.current.add(t.id);
    const result = await duplicateTransaction(t.id).catch(() => null);
    inFlight.current.delete(t.id);
    if (!result?.ok) return void toast.error(result?.message ?? SAVE_ERROR);
    const { id } = result;
    onHighlight(id ?? null);
    undoToast(`Zduplikowano „${describeTx(t)}” na dziś`, id === undefined ? undefined : () => discardTransaction(id));
  }

  async function remove(t: Tx) {
    if (inFlight.current.has(t.id)) return;
    inFlight.current.add(t.id);
    const result = await deleteTransactions([t.id]).catch(() => null);
    inFlight.current.delete(t.id);
    if (!result?.ok) return void toast.error(result?.message ?? SAVE_ERROR);
    const dueAgain = t.bookingId !== null && t.amount > 0 && data.trips.some((x) => x.id === t.tripId);
    undoToast(`Usunięto „${describeTx(t)}” (${money(signedAmount(t))})${dueAgain ? " · w wyjeździe znów do opłacenia" : ""}`, () => restoreTransactions([t.id]));
  }

  return (
    <section aria-labelledby="tx-t" className="min-w-0 rounded-[12px] border border-black/[.07] bg-white pb-1 shadow-xs">
      <Tabs
        value={filter.kind}
        // Income has no category, so this tab clears its filter
        onValueChange={(v) => onFilter({ ...filter, kind: v as TxFilter["kind"], categoryId: v === "income" ? null : filter.categoryId })}
        className="gap-0"
      >
        <div className="flex min-h-14 flex-wrap items-center justify-between gap-x-3 gap-y-2 border-b border-black/[.07] px-6 py-2.5">
          <h2 id="tx-t" className="kk-13 m-0 font-normal min-w-0 truncate">
            {":: 04 · "}
            <b>{category?.name ?? "Transakcje"}</b>
            {" · "}
            <b>{matching.length}</b>
          </h2>
          <div className="flex items-center gap-2">
            <TabsList aria-label="Rodzaj" className="h-auto! gap-0.5 rounded-[9px] bg-[#f0f0f2]">
              {TABS.map(([k, t]) => (
                <TabsTrigger
                  key={k}
                  value={k}
                  className="h-7 flex-none cursor-pointer rounded-[7px] border-0 px-2.5 py-0 text-[#52525b] data-[state=active]:shadow-[0_1px_2px_rgba(0,0,0,.08)]!"
                >
                  {t}
                </TabsTrigger>
              ))}
            </TabsList>
            <label className="flex h-8 w-[170px] items-center gap-1.5 rounded-md border border-black/10 bg-white px-2.5 text-muted-foreground shadow-xs focus-within:border-[#3f7350] focus-within:shadow-[0_0_0_3px_rgba(63,115,80,.15)]">
              <Search aria-hidden="true" className="size-3.5 flex-none" />
              <input
                placeholder="Szukaj"
                aria-label="Szukaj transakcji"
                value={filter.query}
                onChange={(e) => onFilter({ ...filter, query: e.target.value })}
                className="w-full min-w-0 border-0 bg-transparent px-0.5 text-[13px] text-[#18181b] outline-none placeholder:text-muted-foreground"
              />
            </label>
          </div>
        </div>

        <TabsContent value={filter.kind}>
          {/* Below 1400 px narrower columns and the badge under the name, so the description is not squeezed */}
          <table className="w-full table-fixed border-collapse text-sm">
            <thead>
              <tr>
                <th className={cn(TH, "w-[84px] max-[1400px]:w-[72px]")}>Data</th>
                <th className={TH}>Opis</th>
                <th className={cn(TH, "w-[172px] max-[1400px]:w-[136px]")}>Kategoria</th>
                <th className={cn(TH, "w-[120px] max-[1400px]:w-[112px]")}>Konto</th>
                <th className={cn(TH, "w-[124px] text-right")}>Kwota</th>
                <th className={cn(TH, "w-14")}>
                  <span className="sr-only">Akcje</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {(filter.all ? matching : matching.slice(0, VISIBLE_ROWS)).map((t) => {
                const trip = t.tripId === null ? undefined : data.trips.find((x) => x.id === t.tripId);
                const txCategory = data.categories.find((c) => c.id === t.categoryId);
                const [name, color] = {
                  expense: [txCategory?.name ?? "—", txCategory ? categoryColor(txCategory.color) : "#a1a1aa"],
                  income: ["Przychód", "#15803d"],
                  transfer: ["Przelew", "#a1a1aa"],
                  correction: ["Korekta salda", "#a1a1aa"],
                }[t.kind];
                const amount = signedAmount(t);
                return (
                  <tr
                    key={t.id}
                    onAnimationEnd={(e) => e.animationName === "rh-hl" && onHighlight(null)}
                    className={cn("group/t hover:bg-[#fcfcfb]", t.id === highlightId && "animate-[rh-hl_1.6s_ease-out]")}
                  >
                    <td className={cn(TD, "font-mono text-[13px] text-[#52525b]")}>{dayMonth(t.date)}</td>
                    <td className={TD}>
                      <span className="flex min-w-0 items-center gap-2 max-[1400px]:flex-col max-[1400px]:items-start max-[1400px]:gap-0">
                        <b className="max-w-full truncate font-medium" title={describeTx(t)}>
                          {describeTx(t)}
                        </b>
                        {t.renewal && (
                          <span className="inline-flex h-5 flex-none max-[1400px]:h-4 items-center rounded-[4px] bg-[#fdf6dc] px-1.5 font-mono text-xs tracking-[.04em] text-[#7a5a06]">
                            subskrypcja
                          </span>
                        )}
                        {trip && (
                          <Link
                            href={`/podroze/${trip.id}`}
                            title="Otwórz wyjazd"
                            className="inline-flex h-5 max-w-[45%] flex-none items-center rounded-[4px] bg-[#e6f4f7] px-1.5 font-mono text-xs tracking-[.04em] text-[#155e75] no-underline outline-none hover:underline focus-visible:shadow-focus-inset max-[1400px]:h-4 max-[1400px]:max-w-full"
                          >
                            <span className="truncate">{trip.title}</span>
                          </Link>
                        )}
                      </span>
                    </td>
                    <td className={TD}>
                      <span className="flex min-w-0 items-center gap-2">
                        <i aria-hidden="true" className="size-2 flex-none rounded-[2px]" style={{ background: color }} />
                        <span className="truncate">{name}</span>
                      </span>
                    </td>
                    <td className={cn(TD, "text-[13px] text-[#52525b]")}>{t.kind === "transfer" ? "—" : accountName(t.accountId)}</td>
                    <td
                      className={cn(
                        TD,
                        "pl-0 text-right font-mono text-sm font-bold",
                        (t.kind === "income" || (t.kind === "expense" && amount > 0)) && "text-[#2f5239]",
                        (t.kind === "transfer" || t.kind === "correction") && "font-medium text-muted-foreground",
                      )}
                    >
                      {`${amount > 0 && t.kind !== "transfer" ? "+" : ""}${money(amount)}`}
                    </td>
                    <td className={cn(TD, "overflow-visible text-right")}>
                      {/* modal={false}: "Edytuj" opens a dialog, and a modal menu would block clicks under it */}
                      <DropdownMenu modal={false}>
                        <DropdownMenuTrigger asChild>
                          <Button variant="ghost" size="icon-sm" aria-label={`Akcje: ${describeTx(t)}`}>
                            <Ellipsis aria-hidden="true" />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent
                          align="end"
                          sideOffset={6}
                          className="flex w-[180px] flex-col gap-0.5 rounded-[12px] border-[#e4e4e7] p-1.5 shadow-[0_16px_40px_rgba(16,24,40,.16)] data-[state=closed]:pointer-events-none data-[state=open]:[animation:rh-mnin_.18s_cubic-bezier(.16,1,.3,1)_both]!"
                        >
                          {/* The database computes a correction from the balance difference, so it can only be deleted */}
                          {t.kind !== "correction" && (
                            <>
                              {onEdit && (
                                <DropdownMenuItem className={MENU_ITEM} onSelect={() => onEdit(t)}>
                                  Edytuj
                                </DropdownMenuItem>
                              )}
                              {/* A second identical refund could exceed the payments */}
                              {t.amount > 0 && (
                                <DropdownMenuItem className={MENU_ITEM} onSelect={() => void duplicate(t)}>
                                  Duplikuj na dziś
                                </DropdownMenuItem>
                              )}
                              <DropdownMenuSeparator className="-mx-1.5 my-1 bg-[#f0f0f2]" />
                            </>
                          )}
                          <DropdownMenuItem className={cn(MENU_ITEM, "text-[#b42318] focus:text-[#b42318]")} onSelect={() => void remove(t)}>
                            Usuń
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {matching.length === 0 && (
            <div className="flex flex-col items-center gap-1.5 px-6 py-7 text-center">
              <b>Brak transakcji</b>
              <span className="text-[13px] leading-[18px] text-[#52525b]">
                {data.txs.length === 0 ? "W tym miesiącu nic jeszcze nie ma." : "Zmień filtr albo wyszukiwanie."}
              </span>
            </div>
          )}
        </TabsContent>
      </Tabs>
      {matching.length > VISIBLE_ROWS && !filter.all && (
        <div className="border-t border-black/[.07] px-6 py-2">
          <Button
            variant="outline"
            size="sm"
            className="w-full border-black/10 bg-white text-[13px] font-normal hover:bg-[#f6f6f6]"
            onClick={() => onFilter({ ...filter, all: true })}
          >
            {`Pokaż wszystkie (${matching.length})`}
          </Button>
        </div>
      )}
      <div className="flex min-h-10 flex-wrap items-center justify-between gap-x-3 border-t border-black/[.07] px-6 font-mono text-xs text-muted-foreground">
        <span>{`suma widocznych: ${money(sum)}`}</span>
        <span>kwoty ujemne to wydatki</span>
      </div>
    </section>
  );
}
