"use client";

// Panel „04 · Transakcje” (CMMoney .lst): zakładki, szukanie, tabela z menu wiersza i suma widocznych.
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
import { BLAD_ZAPISU, useUndoToast } from "@/features/sport/sport-dialog";
import { paymentText } from "@/features/travel/model";
import { cn } from "@/lib/utils";
import { bezOgonkow } from "@/features/pages/table-model";
import { deleteTransactions, discardTransaction, duplicateTransaction, restoreTransactions } from "./actions";
import { dzienMies, formatZl, type MoneyData, type Tx } from "./model";

export type TxFilter = { kind: "all" | "expense" | "income"; categoryId: string | null; query: string; all: boolean };

const ZAKLADKI = [
  ["all", "Wszystkie"],
  ["expense", "Wydatki"],
  ["income", "Przychody"],
] as const;
const ILE = 8;
const TH = "h-10 border-b border-black/[.07] bg-[#fafafa] px-2.5 text-left font-mono text-[11px] font-medium tracking-[.07em] whitespace-nowrap text-muted-foreground uppercase first:pl-6 last:pr-4";
const TD = "h-11 truncate border-t border-black/[.07] px-2.5 py-0 align-middle group-first/t:border-t-0 first:pl-6 last:pr-4";
const POZYCJA = "rounded-lg px-2 py-1.5 text-[13px] leading-5 font-medium text-foreground focus:bg-[#f4f4f5]";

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
  // Wiersz dopisany przed chwilą: podświetla się raz
  highlightId: string | null;
  onHighlight: (id: string | null) => void;
  // Okno transakcji: bez niego menu nie ma „Edytuj”
  onEdit?: (tx: Tx) => void;
}) {
  const undoToast = useUndoToast();
  const zl = (gr: number) => formatZl(gr, data.currency);
  const konto = (id: string | null) => data.accounts.find((a) => a.id === id)?.name ?? "—";
  const opis = (t: Tx) => (t.kind === "transfer" ? `${konto(t.accountId)} → ${konto(t.toAccountId)}` : paymentText(t));
  // Przelew nie ma znaku, korekta ma własny, a zwrot z wyjazdu (ujemny wydatek) wychodzi na plusie
  const kwota = (t: Tx) => (t.kind === "expense" ? -t.amount : t.amount);

  const kategoria = data.categories.find((c) => c.id === filter.categoryId);
  const fraza = bezOgonkow(filter.query.trim());
  const pasujace = data.txs.filter(
    (t) =>
      (!kategoria || t.categoryId === kategoria.id) &&
      (filter.kind === "all" || t.kind === filter.kind) &&
      (fraza === "" || bezOgonkow(opis(t)).includes(fraza)),
  );
  const suma = pasujace.filter((t) => t.kind === "expense" || t.kind === "income").reduce((a, t) => a + kwota(t), 0);

  // Wiersze w trakcie zapisu: drugie kliknięcie w zamykające się menu nie zapisuje drugi raz, a inne wiersze działają
  const wToku = useRef(new Set<string>());

  async function duplikuj(t: Tx) {
    if (wToku.current.has(t.id)) return;
    wToku.current.add(t.id);
    const w = await duplicateTransaction(t.id).catch(() => null);
    wToku.current.delete(t.id);
    if (!w?.ok) return void toast.error(w?.message ?? BLAD_ZAPISU);
    const { id } = w;
    onHighlight(id ?? null);
    undoToast(`Zduplikowano „${opis(t)}” na dziś`, id === undefined ? undefined : () => discardTransaction(id));
  }

  async function usun(t: Tx) {
    if (wToku.current.has(t.id)) return;
    wToku.current.add(t.id);
    const w = await deleteTransactions([t.id]).catch(() => null);
    wToku.current.delete(t.id);
    if (!w?.ok) return void toast.error(w?.message ?? BLAD_ZAPISU);
    const doOplacenia = t.bookingId !== null && t.amount > 0 && data.trips.some((x) => x.id === t.tripId);
    undoToast(`Usunięto „${opis(t)}” (${zl(kwota(t))})${doOplacenia ? " · w wyjeździe znów do opłacenia" : ""}`, () => restoreTransactions([t.id]));
  }

  return (
    <section aria-labelledby="tx-t" className="min-w-0 rounded-[12px] border border-black/[.07] bg-white pb-1 shadow-xs">
      <Tabs
        value={filter.kind}
        // Przychód nie ma kategorii, więc ta zakładka zdejmuje jej filtr
        onValueChange={(v) => onFilter({ ...filter, kind: v as TxFilter["kind"], categoryId: v === "income" ? null : filter.categoryId })}
        className="gap-0"
      >
        <div className="flex min-h-14 flex-wrap items-center justify-between gap-x-3 gap-y-2 border-b border-black/[.07] px-6 py-2.5">
          <span id="tx-t" className="kk min-w-0 truncate">
            {":: 04 · "}
            <b>{kategoria?.name ?? "Transakcje"}</b>
            {" · "}
            <b>{pasujace.length}</b>
          </span>
          <div className="flex items-center gap-2">
            <TabsList aria-label="Rodzaj" className="h-auto! gap-0.5 rounded-[9px] bg-[#f0f0f2]">
              {ZAKLADKI.map(([k, t]) => (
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
          {/* Poniżej 1400 px węższe kolumny i odznaka pod nazwą, żeby opis się nie zgniótł */}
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
              {(filter.all ? pasujace : pasujace.slice(0, ILE)).map((t) => {
                const wyjazd = t.tripId === null ? undefined : data.trips.find((x) => x.id === t.tripId);
                const jej = data.categories.find((c) => c.id === t.categoryId);
                const [nazwa, kolor] = {
                  expense: [jej?.name ?? "—", jej?.color ?? "#a1a1aa"],
                  income: ["Przychód", "#15803d"],
                  transfer: ["Przelew", "#a1a1aa"],
                  correction: ["Korekta salda", "#a1a1aa"],
                }[t.kind];
                const k = kwota(t);
                return (
                  <tr
                    key={t.id}
                    onAnimationEnd={(e) => e.animationName === "rh-hl" && onHighlight(null)}
                    className={cn("group/t hover:bg-[#fcfcfb]", t.id === highlightId && "animate-[rh-hl_1.6s_ease-out]")}
                  >
                    <td className={cn(TD, "font-mono text-[12.5px] text-[#52525b]")}>{dzienMies(t.date)}</td>
                    <td className={TD}>
                      <span className="flex min-w-0 items-center gap-2 max-[1400px]:flex-col max-[1400px]:items-start max-[1400px]:gap-0">
                        <b className="max-w-full truncate font-medium" title={opis(t)}>
                          {opis(t)}
                        </b>
                        {t.renewal && (
                          <span className="inline-flex h-5 flex-none max-[1400px]:h-4 items-center rounded-[4px] bg-[#fdf6dc] px-1.5 font-mono text-[11px] tracking-[.04em] text-[#7a5a06]">
                            subskrypcja
                          </span>
                        )}
                        {wyjazd && (
                          <Link
                            href={`/podroze/${wyjazd.id}`}
                            title="Otwórz wyjazd"
                            className="inline-flex h-5 max-w-[45%] flex-none items-center rounded-[4px] bg-[#e6f4f7] px-1.5 font-mono text-[11px] tracking-[.04em] text-[#155e75] no-underline outline-none hover:underline focus-visible:shadow-focus-inset max-[1400px]:h-4 max-[1400px]:max-w-full"
                          >
                            <span className="truncate">{wyjazd.title}</span>
                          </Link>
                        )}
                      </span>
                    </td>
                    <td className={TD}>
                      <span className="flex min-w-0 items-center gap-2">
                        <i aria-hidden="true" className="size-2 flex-none rounded-[2px]" style={{ background: kolor }} />
                        <span className="truncate">{nazwa}</span>
                      </span>
                    </td>
                    <td className={cn(TD, "text-[13px] text-[#52525b]")}>{t.kind === "transfer" ? "—" : konto(t.accountId)}</td>
                    <td
                      className={cn(
                        TD,
                        "pl-0 text-right font-mono text-[12.5px] font-bold",
                        (t.kind === "income" || (t.kind === "expense" && k > 0)) && "text-[#2f5239]",
                        (t.kind === "transfer" || t.kind === "correction") && "font-medium text-muted-foreground",
                      )}
                    >
                      {`${k > 0 && t.kind !== "transfer" ? "+" : ""}${zl(k)}`}
                    </td>
                    <td className={cn(TD, "overflow-visible text-right")}>
                      {/* modal={false}: „Edytuj” otwiera okno, a menu modalne blokowałoby kliknięcia pod nim */}
                      <DropdownMenu modal={false}>
                        <DropdownMenuTrigger asChild>
                          <Button variant="ghost" size="icon-sm" aria-label={`Akcje: ${opis(t)}`}>
                            <Ellipsis aria-hidden="true" />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent
                          align="end"
                          sideOffset={6}
                          className="flex w-[180px] flex-col gap-0.5 rounded-[12px] border-[#e4e4e7] p-1.5 shadow-[0_16px_40px_rgba(16,24,40,.16)] data-[state=closed]:pointer-events-none data-[state=open]:[animation:rh-mnin_.18s_cubic-bezier(.16,1,.3,1)_both]!"
                        >
                          {/* Korektę liczy baza z różnicy sald, więc można ją tylko usunąć */}
                          {t.kind !== "correction" && (
                            <>
                              {onEdit && (
                                <DropdownMenuItem className={POZYCJA} onSelect={() => onEdit(t)}>
                                  Edytuj
                                </DropdownMenuItem>
                              )}
                              {/* Drugi taki sam zwrot mógłby przekroczyć wpłaty */}
                              {t.amount > 0 && (
                                <DropdownMenuItem className={POZYCJA} onSelect={() => void duplikuj(t)}>
                                  Duplikuj na dziś
                                </DropdownMenuItem>
                              )}
                              <DropdownMenuSeparator className="-mx-1.5 my-1 bg-[#f0f0f2]" />
                            </>
                          )}
                          <DropdownMenuItem className={cn(POZYCJA, "text-[#b42318] focus:text-[#b42318]")} onSelect={() => void usun(t)}>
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
          {pasujace.length === 0 && (
            <div className="flex flex-col items-center gap-1.5 px-6 py-7 text-center">
              <b>Brak transakcji</b>
              <span className="text-[13px] leading-[18px] text-[#52525b]">
                {data.txs.length === 0 ? "W tym miesiącu nic jeszcze nie ma." : "Zmień filtr albo wyszukiwanie."}
              </span>
            </div>
          )}
        </TabsContent>
      </Tabs>
      {pasujace.length > ILE && !filter.all && (
        <div className="border-t border-black/[.07] px-6 py-2">
          <Button
            variant="outline"
            size="sm"
            className="w-full border-black/10 bg-white text-[13.5px] font-normal hover:bg-[#f6f6f6]"
            onClick={() => onFilter({ ...filter, all: true })}
          >
            {`Pokaż wszystkie (${pasujace.length})`}
          </Button>
        </div>
      )}
      <div className="flex min-h-10 flex-wrap items-center justify-between gap-x-3 border-t border-black/[.07] px-6 font-mono text-[11px] text-muted-foreground">
        <span>{`suma widocznych: ${zl(suma)}`}</span>
        <span>kwoty ujemne to wydatki</span>
      </div>
    </section>
  );
}
