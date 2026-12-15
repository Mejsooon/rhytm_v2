"use client";

// Prawa kolumna miesiąca (CMMoney, aside): 05 najbliższe albo opłacone płatności, 06 na co poszło, 07 konta
// z archiwum i ostrzeżenie o przekroczonym limicie.
import { useState } from "react";
import Link from "next/link";
import { Plus, TriangleAlert } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { NumberTicker } from "@/components/ui/number-ticker";
import { BLAD_ZAPISU, useUndoToast } from "@/features/sport/sport-dialog";
import { nazwaMiesiaca } from "@/features/sport/stats-model";
import { monthBounds } from "@/features/today/model";
import { cn } from "@/lib/utils";
import { unarchiveAccount, undoAccount } from "./actions";
import { dzienMies, formatZl, kiedy, upcomingPayments, wMiesiacu, type Account, type MoneyData, type MonthStats } from "./model";

const WEJSCIE = "animate-[rh-rise_.6s_cubic-bezier(.16,1,.3,1)_both]";
const PANEL = `rounded-[12px] border border-black/[.07] bg-white shadow-xs ${WEJSCIE}`;
const NAGLOWEK = "flex min-h-14 items-center justify-between gap-3 border-b border-black/[.07] px-6 py-2.5";
const PUSTO = "m-0 px-6 py-4 text-[13px] leading-5 text-muted-foreground";
const IKONA = "grid size-[30px] flex-none place-items-center rounded-md";
const LICZBA = "font-mono text-[12.5px] whitespace-nowrap";
const TYPY: Record<Account["kind"], string> = { own: "osobiste", card: "karta", cash: "gotówka", savings: "oszczędności" };

export function MonthSide({
  data,
  stats: s,
  onOpenAccount,
  onAddAccount,
}: {
  data: MoneyData;
  stats: MonthStats;
  // Okno konta: bez nich wiersz konta nie jest przyciskiem, a „+” się nie pokazuje
  onOpenAccount?: (a: Account) => void;
  onAddAccount?: () => void;
}) {
  const [archiwum, setArchiwum] = useState(false);
  const [przywracanie, setPrzywracanie] = useState(false);
  const undoToast = useUndoToast();
  const zl = (gr: number, dec?: 0 | 2) => formatZl(gr, data.currency, dec);

  const staleId = data.categories.find((c) => c.system === "fixed")?.id;
  const platnosci = s.past
    ? data.txs
        .filter((t) => t.kind === "expense" && t.categoryId === staleId)
        // Transakcje są od najnowszych, a lista od początku miesiąca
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
        sub: `${kiedy(days)} · ${booking ? "podróż" : sub?.cycle === "year" ? "rocznie" : "miesięcznie"}`,
        amount,
        tripId: booking?.tripId,
      }));

  const struktura = s.byCategory.filter((c) => c.spent > 0).sort((a, b) => b.spent - a.spent);
  // Nie s.spent: kategoria ze zwrotem większym niż wydatki odjęłaby się od całości
  const razem = struktura.reduce((a, c) => a + c.spent, 0);

  // W starszym miesiącu konto bez salda albo zaczęte później jest ukryte
  const konta = data.accounts.filter((a) => !a.archived && !(s.past && a.balance === null));
  const salda = konta.flatMap((a) => (a.balance === null ? [] : [a.balance]));
  const zarchiwizowane = data.accounts.filter((a) => a.archived);

  async function przywroc(a: Account) {
    setPrzywracanie(true);
    const w = await unarchiveAccount(a.id).catch(() => null);
    setPrzywracanie(false);
    if (!w?.ok) return void toast.error(w?.message ?? BLAD_ZAPISU);
    const { undo } = w;
    undoToast(`Przywrócono konto „${a.name}”`, undo === undefined ? undefined : () => undoAccount(undo));
  }

  const n = s.daysLeft;
  const forma = new Intl.PluralRules("pl").select(n);
  const doKonca =
    n === 0
      ? "dziś ostatni dzień miesiąca"
      : `a do końca miesiąca ${forma === "one" ? "został 1 dzień" : forma === "few" ? `zostały ${n} dni` : `zostało ${n} dni`}`;

  return (
    <aside className="flex min-w-0 flex-col gap-4">
      <section aria-labelledby="np-t" className={cn(PANEL, "[animation-delay:100ms]")}>
        <div className={NAGLOWEK}>
          <span id="np-t" className="kk whitespace-nowrap">
            {":: 05 · "}
            <b>{s.past ? "Opłacone płatności" : "Najbliższe płatności"}</b>
            {` · ${s.past ? nazwaMiesiaca(data.month) : "30 dni"}`}
          </span>
        </div>
        {platnosci.length === 0 ? (
          <p className={PUSTO}>{s.past ? "Bez stałych płatności w tym miesiącu." : "W najbliższych 30 dniach nie ma odnowień ani płatności za wyjazdy."}</p>
        ) : (
          <ul className="m-0 list-none px-3 py-2">
            {platnosci.map((p, i) => (
              <li
                key={p.id}
                className={cn("grid h-12 grid-cols-[36px_minmax(0,1fr)_auto] items-center gap-3 rounded-lg px-3", !s.past && i === 0 && "bg-[#fdf8e4]")}
              >
                <span className="flex size-9 flex-col items-center justify-center rounded-[3px] border border-black/[.07] bg-white font-mono">
                  <b className="text-sm leading-[15px] font-medium">{p.date.slice(8)}</b>
                  <small className="text-[11px] leading-[11px] tracking-[.06em] text-muted-foreground uppercase">{nazwaMiesiaca(p.date).slice(0, 3)}</small>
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
                  <span className="truncate text-xs leading-5 text-muted-foreground">{p.sub}</span>
                </span>
                <span className={LICZBA}>{zl(p.amount)}</span>
              </li>
            ))}
          </ul>
        )}
        <div className="flex min-h-11 items-center justify-between gap-3 border-t border-black/[.07] px-6 font-mono text-[11px] whitespace-nowrap text-muted-foreground">
          <span>{`razem ${zl(platnosci.reduce((a, p) => a + p.amount, 0))}`}</span>
          <Link
            href="/pieniadze/subskrypcje"
            className="rounded-sm font-sans text-[13px] font-medium text-[#2f5239] no-underline underline-offset-3 outline-none hover:underline focus-visible:shadow-focus"
          >
            Wszystkie subskrypcje →
          </Link>
        </div>
      </section>

      <section aria-labelledby="dn-t" className={cn(PANEL, "[animation-delay:140ms]")}>
        <div className={NAGLOWEK}>
          <span id="dn-t" className="kk whitespace-nowrap">
            {":: 06 · "}
            <b>Na co poszło</b>
            {` · ${nazwaMiesiaca(data.month)}`}
          </span>
        </div>
        {struktura.length === 0 ? (
          <p className={PUSTO}>Brak wydatków w tym miesiącu.</p>
        ) : (
          <div className="px-6 py-4">
            <div aria-hidden="true" className="flex h-3 gap-0.5 overflow-hidden rounded-full bg-black/5">
              {struktura.map(({ category: c, spent }) => (
                <i
                  key={c.id}
                  className="block h-full transition-[width] duration-500"
                  style={{ width: `${(spent / razem) * 100}%`, background: c.color }}
                />
              ))}
            </div>
            <table className="mt-3 w-full table-fixed border-collapse text-sm">
              <tbody>
                {struktura.map(({ category: c, spent }) => (
                  <tr key={c.id} className="border-t border-black/[.07] first:border-t-0">
                    <td className="h-10 truncate p-0 pr-2">
                      <i aria-hidden="true" className="mr-2.5 inline-block size-2 rounded-[2px] align-[1px]" style={{ background: c.color }} />
                      {c.name}
                    </td>
                    <td className={cn(LICZBA, "w-22 p-0 px-2 text-right")}>{zl(spent, 0)}</td>
                    <td className={cn(LICZBA, "w-11 p-0 pl-2 text-right")}>{`${Math.round((spent / razem) * 100)}%`}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section aria-labelledby="ac-t" className={cn(PANEL, "[animation-delay:180ms]")}>
        <div className={NAGLOWEK}>
          <span id="ac-t" className="kk whitespace-nowrap">
            {":: 07 · "}
            <b>Konta</b>
            {s.past && ` · na ${dzienMies(monthBounds(data.month).to)}`}
          </span>
          <span className={cn("inline-flex items-center gap-1.5", onAddAccount && "-mr-2")}>
            <span className="kk whitespace-nowrap">
              <b>{salda.length > 0 ? zl(salda.reduce((a, b) => a + b, 0), 0) : "—"}</b>
            </span>
            {onAddAccount && (
              <Button variant="ghost" size="icon-sm" aria-label="Dodaj konto" title="Dodaj konto" onClick={onAddAccount}>
                <Plus aria-hidden="true" className="size-3.5" />
              </Button>
            )}
          </span>
        </div>
        {konta.length === 0 ? (
          <p className={PUSTO}>Żadne konto nie miało jeszcze salda.</p>
        ) : (
          <ul className="m-0 list-none px-6 pt-2 pb-3">
            {konta.map((a) => {
              const wiersz = (
                <>
                  <span aria-hidden="true" className={cn(IKONA, "bg-[#f4f4f5] font-mono text-xs font-medium text-[#3f3f46] uppercase")}>
                    {a.kind === "savings" || !a.bank ? a.name[0] : a.bank.length <= 4 ? a.bank : a.bank[0]}
                  </span>
                  <span className="flex min-w-0 flex-1 flex-col">
                    <b className="truncate text-[13px] leading-[18px] font-medium">{a.name}</b>
                    <span className="truncate text-xs leading-4 text-[#52525b]">
                      {`${a.bank || TYPY[a.kind]}${a.id === data.defaultAccountId ? " · domyślne" : ""}`}
                    </span>
                  </span>
                  {a.balance === null ? (
                    <b className={cn("text-[12.5px] font-medium text-[#2f5239]", onOpenAccount && "underline underline-offset-3")}>Ustaw saldo</b>
                  ) : (
                    <b className={cn(LICZBA, "font-medium")}>
                      <NumberTicker value={a.balance} format={(v) => zl(v)} />
                    </b>
                  )}
                </>
              );
              return (
                <li key={a.id} className="flex h-12 items-center gap-3 border-t border-black/[.07] first:border-t-0">
                  {onOpenAccount ? (
                    <button
                      type="button"
                      aria-label={`${a.name}, ${a.balance === null ? "ustaw saldo" : `saldo ${zl(a.balance)}`}, edytuj`}
                      onClick={() => onOpenAccount(a)}
                      className="-mx-2 flex h-[46px] w-[calc(100%+16px)] flex-none cursor-pointer items-center gap-3 rounded-md border-0 bg-transparent px-2 text-left text-inherit outline-none hover:bg-black/[.04] focus-visible:shadow-focus-inset"
                    >
                      {wiersz}
                    </button>
                  ) : (
                    wiersz
                  )}
                </li>
              );
            })}
          </ul>
        )}
        {zarchiwizowane.length > 0 && (
          <div className="border-t border-black/[.07] px-6 pt-2 pb-3">
            <button
              type="button"
              aria-expanded={archiwum}
              onClick={() => setArchiwum(!archiwum)}
              className="cursor-pointer rounded-sm border-0 bg-transparent px-0 py-1 text-xs leading-4 text-muted-foreground outline-none hover:text-[#18181b] focus-visible:shadow-focus"
            >
              {`Zarchiwizowane (${zarchiwizowane.length})`}
            </button>
            {archiwum && (
              <ul className="m-0 mt-1 list-none p-0">
                {zarchiwizowane.map((a) => (
                  <li key={a.id} className="flex h-10 items-center justify-between gap-3 text-muted-foreground">
                    <span className="truncate text-[13px] leading-[18px]">{a.name}</span>
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={przywracanie}
                      aria-label={`Przywróć konto ${a.name}`}
                      className="border-black/10 bg-white text-[13.5px] text-[#18181b] hover:bg-[#f6f6f6]"
                      onClick={() => void przywroc(a)}
                    >
                      Przywróć
                    </Button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </section>

      {s.over.length > 0 && (
        <section role="status" className={cn(PANEL, "flex gap-3 border-[#f3d0cc] bg-[linear-gradient(180deg,#fff7f6,#fff)] px-6 py-4 [animation-delay:220ms]")}>
          <span aria-hidden="true" className={cn(IKONA, "bg-[#fdecec] text-[#b42318]")}>
            <TriangleAlert className="size-[15px]" />
          </span>
          <div>
            <b className="text-[13.5px] leading-5 font-semibold">{`${s.over.map((o) => o.category.name).join(", ")} ponad limit`}</b>
            <p className="m-0 mt-0.5 text-xs leading-4 text-[#52525b]">
              {`${s.over.map((o) => `o ${zl(o.by)}`).join(", ")}${
                s.past ? ` ${wMiesiacu(data.month)}.` : `, ${doKonca}. Kliknij kwotę limitu, żeby go zmienić.`
              }`}
            </p>
          </div>
        </section>
      )}
    </aside>
  );
}
