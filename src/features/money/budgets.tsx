"use client";

// Panel „03 · Budżety kategorii” (CMMoney .cats): kategoria jako filtr tabeli, wydane wobec limitu z paskiem i okienko limitu.
import { useState } from "react";
import Link from "next/link";
import { Pencil, Plus } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NumberTicker } from "@/components/ui/number-ticker";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { MIESIACE_DOP } from "@/features/calendar/pl";
import { plPlural } from "@/features/sport/model";
import { FERR, FLD, LBL, POLE, useSave, useUndoToast } from "@/features/sport/sport-dialog";
import { monthBounds } from "@/features/today/model";
import { cn } from "@/lib/utils";
import { saveLimit, undoLimit } from "./actions";
import { dzienMies, formatZl, liczba, parseAmount, type Category, type MoneyData, type MonthStats } from "./model";

type Wiersz = MonthStats["byCategory"][number];

// Tła kafelków kolorów startowych (CATS0 w makiecie); pozostałe kolory palety mają 10% krycia
const TLA: Record<string, string> = {
  "#3f7350": "#ecf5ee",
  "#a16207": "#fdf6dc",
  "#2643a8": "#eef2fd",
  "#b45309": "#fff4e5",
  "#c2410c": "#fff1e8",
  "#6366f1": "#eef0fe",
  "#0e7490": "#e6f4f7",
  "#71717a": "#f4f4f5",
};
const NAZWA =
  "flex min-w-0 items-center gap-2.5 rounded-md border-0 bg-transparent p-0 pr-7 text-left text-[#18181b] no-underline outline-none focus-visible:shadow-focus";
const ODZNAKA = "ml-auto inline-flex h-[22px] items-center rounded-md px-[9px] font-mono text-[11.5px] font-medium whitespace-nowrap";

export function Budgets({
  data,
  stats: s,
  selected,
  onSelect,
  onEditCategory,
  onAddCategory,
}: {
  data: MoneyData;
  stats: MonthStats;
  // Kategoria, po której filtruje tabela
  selected: string | null;
  onSelect: (id: string | null) => void;
  // Okno kategorii: bez nich ołówek i „+” się nie pokazują
  onEditCategory?: (c: Category) => void;
  onAddCategory?: () => void;
}) {
  const zl = (gr: number, dec?: 0 | 2) => formatZl(gr, data.currency, dec);
  const zLimitem = s.byCategory.filter((c) => c.limit !== null).length;
  // W zamkniętym miesiącu kategoria bez limitu i wydatków nic nie mówi
  const wiersze = s.byCategory.filter((c) => !s.past || c.limit !== null || c.n > 0);

  return (
    <section aria-labelledby="bc-t" className="rounded-[12px] border border-black/[.07] bg-white shadow-xs">
      <div className="flex min-h-14 items-center justify-between gap-3 border-b border-black/[.07] px-6 py-2.5">
        <span id="bc-t" className="kk whitespace-nowrap">
          {":: 03 · "}
          <b>Budżety kategorii</b>
          {zLimitem > 0 ? ` · ${zLimitem - s.over.length} z ${zLimitem} w limicie` : " · bez limitów"}
        </span>
        <span className={cn("inline-flex items-center gap-1.5", onAddCategory && "-mr-2")}>
          {selected !== null && (
            <Button variant="outline" size="sm" className="border-black/10 bg-white text-[13.5px] font-normal hover:bg-[#f6f6f6]" onClick={() => onSelect(null)}>
              Pokaż wszystkie
            </Button>
          )}
          {onAddCategory && (
            <Button variant="ghost" size="icon-sm" aria-label="Dodaj kategorię" title="Dodaj kategorię" onClick={onAddCategory}>
              <Plus aria-hidden="true" className="size-3.5" />
            </Button>
          )}
        </span>
      </div>

      <ul className="m-0 flex list-none flex-col px-3 pt-2 pb-3">
        {wiersze.map((w) => {
          const { category: c, spent, limit, auto } = w;
          const stala = c.system === "fixed";
          const podroze = c.system === "trip";
          const wyjazd = podroze && s.trip && s.trip.paid > 0 ? s.trip : null;
          const miejsca = stala ? 2 : 0;
          const udzial = limit === null ? 0 : spent / limit;
          const ponad = limit !== null && spent > limit;
          const blisko = !stala && !s.past && !ponad && udzial > 0.85;
          const nazwa = (
            <>
              <span aria-hidden="true" className="grid size-[30px] flex-none place-items-center rounded-md" style={{ background: TLA[c.color] ?? `${c.color}1a` }}>
                <i className="size-2 rounded-[2px]" style={{ background: c.color }} />
              </span>
              <span className="flex min-w-0 flex-col">
                <b className="truncate text-[13px] leading-[18px] font-medium">{stala ? `${c.name} →` : c.name}</b>
                <span className="text-xs leading-4 whitespace-nowrap text-[#52525b]">
                  {stala
                    ? `${plPlural(w.n, "odnowienie", "odnowienia", "odnowień")}${s.past ? "" : ` · ${zl(s.fixedLeft)} do ${dzienMies(monthBounds(data.month).to)}`}`
                    : plPlural(w.n, "transakcja", "transakcje", "transakcji")}
                </span>
              </span>
            </>
          );
          return (
            <li
              key={c.id}
              className={cn(
                "group/k relative grid grid-cols-[232px_minmax(0,1fr)] items-center gap-5 rounded-lg px-3 py-2 transition-[background-color,opacity] duration-150 hover:bg-[#fcfcfb]",
                selected === c.id && "bg-[#f6faf7] shadow-[inset_0_0_0_1px_#cfe3d5] hover:bg-[#f6faf7]",
                selected !== null && selected !== c.id && "opacity-50",
              )}
            >
              {stala ? (
                <Link href="/pieniadze/subskrypcje" title="Otwórz subskrypcje" className={cn(NAZWA, "[&_b]:underline-offset-3 hover:[&_b]:underline")}>
                  {nazwa}
                </Link>
              ) : (
                <button type="button" aria-pressed={selected === c.id} className={cn(NAZWA, "cursor-pointer")} onClick={() => onSelect(selected === c.id ? null : c.id)}>
                  {nazwa}
                </button>
              )}
              {onEditCategory && (
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label={`Edytuj kategorię: ${c.name}`}
                  title="Edytuj kategorię"
                  className="absolute top-1/2 left-[216px] -translate-y-1/2 opacity-0 group-hover/k:opacity-100 focus-visible:opacity-100"
                  onClick={() => onEditCategory(c)}
                >
                  <Pencil aria-hidden="true" className="size-3.5" />
                </Button>
              )}
              <div className="flex min-w-0 flex-col gap-1.5">
                <div className="flex h-[22px] items-baseline gap-1.5">
                  <b className="font-mono text-[13.5px] font-medium whitespace-nowrap">
                    <NumberTicker value={spent} format={(v) => zl(v, miejsca)} />
                  </b>
                  {limit !== null && <span className="text-xs leading-4 text-[#52525b]">/</span>}
                  {podroze ? (
                    <span title="Podróże mają budżet wyjazdu zamiast limitu miesiąca" className="whitespace-nowrap text-muted-foreground">
                      bez limitu
                    </span>
                  ) : s.past ? (
                    <span title={`Limit ${MIESIACE_DOP[Number(data.month.slice(5)) - 1]}`} className="whitespace-nowrap text-muted-foreground">
                      {limit === null ? "bez limitu" : zl(limit, miejsca)}
                    </span>
                  ) : (
                    <Limit w={w} currency={data.currency} />
                  )}
                  {limit !== null && (
                    <span className={cn(ODZNAKA, ponad ? "bg-[#fdecec] text-[#b42318]" : blisko ? "bg-[#fdf4d7] text-[#7a5a06]" : "bg-[#f4f4f5] text-[#52525b]")}>
                      {/* Poniżej złotówki z groszami, żeby nie wyszło „+0 zł ponad” */}
                      {ponad
                        ? `+${zl(spent - limit, spent - limit < 100 ? 2 : 0)} ponad`
                        : auto && s.past
                          ? "opłacone"
                          : `${zl(limit - spent, miejsca)} ${auto ? "do odnowień" : "zostało"}`}
                    </span>
                  )}
                  {wyjazd && (
                    <Link
                      href={`/podroze/${wyjazd.id}`}
                      title="Otwórz wyjazd"
                      className={cn(ODZNAKA, "min-w-0 rounded-md bg-[#f4f4f5] text-[#52525b] no-underline outline-none hover:underline focus-visible:shadow-focus")}
                    >
                      <span className="truncate">{wyjazd.title}</span>{" "}
                      <span className="ml-[1ch] flex-none">{`${liczba(wyjazd.paid, 0)} z ${zl(wyjazd.budget, 0)}`}</span>
                    </Link>
                  )}
                </div>
                {wyjazd && (
                  <div aria-hidden="true" className="h-2 overflow-hidden rounded-full bg-black/[.06]">
                    <i
                      className="block h-full rounded-full transition-[width] duration-500 ease-[cubic-bezier(.16,1,.3,1)]"
                      style={{ width: `${Math.min(100, (wyjazd.paid / wyjazd.budget) * 100)}%`, background: wyjazd.paid > wyjazd.budget ? "#d1453b" : c.color }}
                    />
                  </div>
                )}
                {limit !== null && (
                  <div aria-hidden="true" className="relative h-2 overflow-hidden rounded-full bg-black/[.06]">
                    <i
                      className={cn(
                        "block h-full rounded-full transition-[width] duration-500 ease-[cubic-bezier(.16,1,.3,1)]",
                        ponad ? "bg-[#d1453b]" : blisko ? "bg-[#d0a93c]" : "bg-[#3f7350]",
                      )}
                      style={{ width: `${Math.min(100, udzial * 100)}%` }}
                    />
                    {!s.past && <span className="absolute inset-y-0 w-0.5 bg-[#18181b] opacity-45" style={{ left: `${(s.day / s.days) * 100}%` }} />}
                  </div>
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

// Kwota limitu, która otwiera okienko zmiany (.lim, .limp)
function Limit({ w, currency }: { w: Wiersz; currency: string }) {
  const [otwarte, setOtwarte] = useState(false);
  const miejsca = w.category.system === "fixed" ? 2 : 0;
  return (
    <Popover open={otwarte} onOpenChange={setOtwarte}>
      <PopoverTrigger
        title="Zmień limit"
        aria-label={w.limit === null ? `Ustaw limit: ${w.category.name}` : `Limit ${w.category.name}: ${formatZl(w.limit, currency, miejsca)}, zmień`}
        className="-mx-1 cursor-pointer rounded-[5px] border-0 bg-transparent px-1 whitespace-nowrap text-muted-foreground underline decoration-dotted underline-offset-3 outline-none hover:bg-[#f4f4f5] hover:text-[#18181b] focus-visible:shadow-focus"
      >
        {w.limit === null ? (
          "ustaw limit"
        ) : (
          // inline: podkreślenie przycisku nie przechodzi na inline-block
          <NumberTicker className="inline normal-nums" value={w.limit} format={(v) => formatZl(v, currency, miejsca)} />
        )}
      </PopoverTrigger>
      <PopoverContent
        align="start"
        sideOffset={6}
        alignOffset={4}
        aria-label={`Limit: ${w.category.name}`}
        className="w-[220px] rounded-[12px] border-[#e4e4e7] p-3 shadow-[0_16px_40px_rgba(16,24,40,.16)]"
      >
        <LimitForm w={w} currency={currency} onClose={() => setOtwarte(false)} />
      </PopoverContent>
    </Popover>
  );
}

// Osobno, żeby każde otwarcie zaczynało od obowiązującej kwoty
function LimitForm({ w: { category: c, limit, auto }, currency, onClose }: { w: Wiersz; currency: string; onClose: () => void }) {
  // Automatyczny limit zostaje pusty: samo „Zapisz” nie może zamienić go w ręczny
  const [tekst, setTekst] = useState(limit === null || auto ? "" : String(limit / 100).replace(".", ","));
  const [blad, setBlad] = useState<string | null>(null);
  const { pending, save: zapisz } = useSave();
  const undoToast = useUndoToast();
  const bezKwoty = c.system === "fixed" ? "automatyczny" : "bez limitu";

  async function zapiszLimit() {
    const wpisane = tekst.trim() === "" ? null : (parseAmount(tekst) ?? 0);
    if (wpisane !== null && wpisane < 1000) return setBlad(`Podaj kwotę od 10 ${currency}.`);
    // Limit jest w pełnych złotych, jak na ekranie
    const kwota = wpisane === null ? null : Math.round(wpisane / 100) * 100;
    const wynik = await zapisz(() => saveLimit(c.id, kwota));
    if (!wynik) return;
    if (!wynik.ok) return setBlad(wynik.message);
    const before = "before" in wynik ? wynik.before : undefined;
    undoToast(`Limit „${c.name}”: ${kwota === null ? bezKwoty : formatZl(kwota, currency, 0)}`, before && (() => undoLimit(c.id, before)));
    onClose();
  }

  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        void zapiszLimit();
      }}
    >
      <label className={FLD}>
        <span className={cn(LBL, "leading-5")}>Limit miesięczny</span>
        <span className="relative block">
          <Input
            inputMode="decimal"
            autoComplete="off"
            placeholder={bezKwoty}
            value={tekst}
            aria-invalid={blad !== null}
            aria-describedby={blad === null ? undefined : "limit-blad"}
            onChange={(e) => {
              setTekst(e.target.value);
              setBlad(null);
            }}
            className={cn(POLE, "pr-9")}
          />
          <i aria-hidden="true" className="pointer-events-none absolute inset-y-0 right-2.5 flex items-center text-xs text-muted-foreground not-italic">
            {currency}
          </i>
        </span>
      </label>
      {blad !== null && (
        <p id="limit-blad" role="alert" className={cn(FERR, "mt-1")}>
          {blad}
        </p>
      )}
      <div className="mt-1.5 flex justify-between border-t border-[#f0f0f2] pt-2">
        <Button type="button" variant="ghost" size="sm" className="text-[13.5px] font-normal" disabled={pending} onClick={onClose}>
          Anuluj
        </Button>
        <Button type="submit" size="sm" className="text-[13.5px] font-normal" disabled={pending}>
          Zapisz
        </Button>
      </div>
    </form>
  );
}
