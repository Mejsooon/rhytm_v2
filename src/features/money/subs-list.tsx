"use client";

// Panel „03 · Subskrypcje” (CMMoneySubs .lst): zakładki, szukanie, filtr rodzaju, tabela z sortowaniem albo karty w grupach.
import { useState, type ReactNode } from "react";
import { Calendar, ListFilter, Search } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { SEG, SEG_ITEM } from "@/features/sport/sport-filters";
import { cn } from "@/lib/utils";
import { bezOgonkow } from "@/features/pages/table-model";
import { dzienMies, formatZl, kiedy, liczba, przypomnienie } from "./model";
import { SUB_KINDS, subsTotals, type Subscription } from "./subscriptions";

export type SubsWidok = "tabela" | "karty";
// kind: rodzaj kliknięty w panelu 02; kinds: pola wyboru „Rodzaj”. Łączą się z zakładką i szukaniem.
export type SubsFilter = { tab: "all" | "on" | "soon" | "off"; query: string; kinds: string[]; kind: string | null };
export const BEZ_FILTRA: SubsFilter = { tab: "all", query: "", kinds: [], kind: null };

const ZAKLADKI: [SubsFilter["tab"], string, (s: Subscription) => boolean][] = [
  ["all", "Wszystkie", () => true],
  ["on", "Aktywne", (s) => s.active],
  ["soon", "W 7 dni", (s) => s.soon],
  ["off", "Wstrzymane", (s) => !s.active],
];

// Kwota miesięczna w groszach; null = „—” w tabeli
const naMiesiac = (s: Subscription) => (s.active && s.price !== null ? subsTotals([s]).monthly : null);

// Kolumny z wartością do sortowania; null stoi na końcu w obu kierunkach
const KOLUMNY: { k: string; t: string; klasa?: string; kwota?: boolean; v: (s: Subscription) => string | number | null }[] = [
  { k: "name", t: "Nazwa", v: (s) => s.name },
  { k: "st", t: "Status", klasa: "w-[110px]", v: (s) => (!s.active ? 2 : s.soon ? 0 : 1) },
  { k: "cat", t: "Rodzaj", klasa: "w-[88px] @max-[740px]/lista:hidden @min-[1000px]/lista:w-[140px]", v: (s) => s.kind.label },
  { k: "price", t: "Cena", klasa: "w-[100px] @max-[740px]/lista:w-[80px] @min-[1000px]/lista:w-[150px]", kwota: true, v: (s) => s.price },
  { k: "mon", t: "Mies.", klasa: "w-[82px] @min-[1000px]/lista:w-[130px]", kwota: true, v: naMiesiac },
  { k: "date", t: "Odnowienie", klasa: "w-[150px] pl-2.5 @max-[740px]/lista:w-[102px] @min-[1000px]/lista:w-[200px] @min-[1000px]/lista:pl-6", v: (s) => s.next },
];
const TH =
  "h-10 border-b border-black/[.07] bg-[#fafafa] px-1.5 text-left font-mono text-[11px] font-medium tracking-[.07em] whitespace-nowrap text-muted-foreground uppercase first:pl-6 last:pr-4";
const TD = "h-11 border-t border-black/[.07] px-1.5 py-0 align-middle whitespace-nowrap group-first/s:border-t-0 first:pl-6 last:pr-4";
const KWOTA = "text-right font-mono text-[12.5px]";

const kolory = (rodzaj: string) => SUB_KINDS[rodzaj] ?? SUB_KINDS.Inne;

function Kropka({ rodzaj }: { rodzaj: string }) {
  return <i aria-hidden="true" className="size-2 flex-none rounded-[2px]" style={{ background: kolory(rodzaj).dot }} />;
}

function Inicjaly({ s, className }: { s: Subscription; className: string }) {
  const { bg, fg } = kolory(s.kind.label);
  return (
    <span
      aria-hidden="true"
      className={cn("grid flex-none place-items-center rounded-md font-bold tracking-[-.02em]", className)}
      style={{ background: bg, color: fg }}
    >
      {s.initials}
    </span>
  );
}

function Status({ s, className }: { s: Subscription; className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex h-6 items-center gap-1.5 rounded-md px-[7px] text-xs font-medium whitespace-nowrap",
        !s.active ? "bg-[#f4f4f5] text-[#52525b]" : s.soon ? "bg-[#fdf4d7] text-[#7a5a06]" : "bg-[#ecf5ee] text-[#2f5239]",
        className,
      )}
    >
      <i aria-hidden="true" className="size-1.5 rounded-[2px] bg-current" />
      {!s.active ? "Wstrzymana" : s.soon ? "Wkrótce" : "Aktywna"}
    </span>
  );
}

export function SubsList({
  subs,
  kinds,
  currency,
  filter: f,
  onFilter,
  widok,
  onWidok,
  menu,
}: {
  subs: Subscription[];
  // Wszystkie rodzaje do pól wyboru
  kinds: string[];
  currency: string;
  filter: SubsFilter;
  onFilter: (f: SubsFilter) => void;
  widok: SubsWidok;
  onWidok: (w: SubsWidok) => void;
  menu: (sub: Subscription) => ReactNode;
}) {
  const [sort, setSort] = useState({ k: "date", dir: 1 });
  const [rodzajOtwarty, setRodzajOtwarty] = useState(false);

  const fraza = bezOgonkow(f.query.trim());
  const [, , wZakladce] = ZAKLADKI.find(([k]) => k === f.tab)!;
  const pokazane = subs.filter(
    (s) =>
      wZakladce(s) &&
      (fraza === "" || bezOgonkow(s.name).includes(fraza)) &&
      (f.kinds.length === 0 || f.kinds.includes(s.kind.label)) &&
      (f.kind === null || s.kind.label === f.kind),
  );

  const wartosc = KOLUMNY.find((c) => c.k === sort.k)!.v;
  const wiersze = [...pokazane].sort((x, y) => {
    const [a, b] = [wartosc(x), wartosc(y)];
    if (a === null || b === null) return Number(a === null) - Number(b === null);
    return (typeof a === "string" ? a.localeCompare(String(b), "pl") : a - Number(b)) * sort.dir;
  });

  // Karty zawsze od najbliższego odnowienia, bez daty na końcu
  const poDacie = [...pokazane].sort((a, b) => (a.days ?? 1e6) - (b.days ?? 1e6));
  const grupy: [string, Subscription[]][] = [
    ["Odnowienia w 7 dni", poDacie.filter((s) => s.soon && f.tab !== "on")],
    ["Aktywne", poDacie.filter((s) => s.active && (f.tab === "on" || !s.soon))],
    ["Wstrzymane", poDacie.filter((s) => !s.active)],
  ];

  return (
    <section aria-labelledby="ls-t" className="@container/lista min-w-0 rounded-[12px] border border-black/[.07] bg-white shadow-xs">
      <div className="flex min-h-14 items-center justify-between gap-3 border-b border-black/[.07] px-6 py-2.5">
        <span id="ls-t" className="kk whitespace-nowrap">
          {":: 03 · "}
          <b>Subskrypcje</b>
          {` · ${subs.length}`}
        </span>
        <ToggleGroup type="single" aria-label="Widok listy" value={widok} onValueChange={(v) => v && onWidok(v as SubsWidok)} className={SEG}>
          <ToggleGroupItem value="tabela" className={cn(SEG_ITEM, "h-7 px-2.5 text-[13px]")}>
            Tabela
          </ToggleGroupItem>
          <ToggleGroupItem value="karty" className={cn(SEG_ITEM, "h-7 px-2.5 text-[13px]")}>
            Karty
          </ToggleGroupItem>
        </ToggleGroup>
      </div>

      <Tabs value={f.tab} onValueChange={(v) => onFilter({ ...f, tab: v as SubsFilter["tab"] })} className="gap-0">
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 border-b border-black/[.07] px-6 py-3 @min-[740px]/lista:flex-nowrap">
          <TabsList aria-label="Filtr subskrypcji" className="h-auto! flex-none gap-0.5 rounded-[9px] bg-[#f0f0f2]">
            {ZAKLADKI.map(([k, t, pasuje]) => (
              <TabsTrigger
                key={k}
                value={k}
                className="h-7 flex-none cursor-pointer rounded-[7px] border-0 px-2.5 py-0 text-[#52525b] data-[state=active]:shadow-[0_1px_2px_rgba(0,0,0,.08)]!"
              >
                {t}
                <span className="ml-0.5 font-mono text-[11px] text-muted-foreground">{subs.filter(pasuje).length}</span>
              </TabsTrigger>
            ))}
          </TabsList>
          <div className="flex min-w-0 items-center gap-2">
            <label className="flex h-8 w-[170px] min-w-0 items-center gap-1.5 rounded-md border border-black/10 bg-white px-2.5 text-muted-foreground shadow-xs focus-within:border-[#3f7350] focus-within:shadow-[0_0_0_3px_rgba(63,115,80,.15)]">
              <Search aria-hidden="true" className="size-3.5 flex-none" />
              <input
                placeholder="Szukaj"
                aria-label="Szukaj subskrypcji"
                value={f.query}
                onChange={(e) => onFilter({ ...f, query: e.target.value })}
                className="w-full min-w-0 border-0 bg-transparent px-0.5 text-[13px] text-[#18181b] outline-none placeholder:text-muted-foreground"
              />
            </label>
            <Popover open={rodzajOtwarty} onOpenChange={setRodzajOtwarty}>
              <PopoverTrigger asChild>
                <Button
                  size="sm"
                  variant="outline"
                  className={cn(
                    "border-black/10 bg-white text-[13.5px] hover:bg-[#f6f6f6] has-[>svg]:px-3",
                    f.kinds.length > 0 && "border-[#cfe3d5] bg-[#ecf5ee] text-[#2f5239] hover:bg-[#ecf5ee] hover:text-[#2f5239]",
                  )}
                >
                  <ListFilter aria-hidden="true" className="size-3.5" />
                  Rodzaj
                  {f.kinds.length > 0 && (
                    <span className="inline-grid h-[18px] min-w-[18px] place-items-center rounded-[4px] bg-[#3f7350] px-1 font-mono text-[11px] text-white">
                      {f.kinds.length}
                    </span>
                  )}
                </Button>
              </PopoverTrigger>
              <PopoverContent
                align="end"
                sideOffset={6}
                aria-label="Filtr rodzaju"
                className="flex w-60 flex-col gap-0.5 rounded-[12px] border-[#e4e4e7] p-1.5"
              >
                {kinds.map((k) => (
                  <label key={k} className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-[13px] leading-5 hover:bg-[#f4f4f5]">
                    <Checkbox
                      checked={f.kinds.includes(k)}
                      onCheckedChange={(v) => onFilter({ ...f, kinds: v === true ? [...f.kinds, k] : f.kinds.filter((x) => x !== k) })}
                      className="data-[state=checked]:border-[#3f7350] data-[state=checked]:bg-[#3f7350]"
                    />
                    <Kropka rodzaj={k} />
                    <span className="min-w-0 flex-1 truncate">{k}</span>
                    <span className="font-mono text-xs text-[#52525b]">{subs.filter((s) => s.kind.label === k).length}</span>
                  </label>
                ))}
                <div className="mt-1 flex items-center justify-between border-t border-[#f0f0f2] px-2 pt-2 pb-0.5">
                  <Button size="sm" variant="ghost" className="text-[13.5px]" onClick={() => onFilter({ ...f, kinds: [] })}>
                    Wyczyść
                  </Button>
                  <Button size="sm" variant="outline" className="border-black/10 bg-white text-[13.5px]" onClick={() => setRodzajOtwarty(false)}>
                    Gotowe
                  </Button>
                </div>
              </PopoverContent>
            </Popover>
          </div>
        </div>

        <TabsContent value={f.tab}>
          {pokazane.length === 0 ? (
            <div className="flex flex-col items-center gap-1.5 px-6 py-7 text-center">
              <b>{subs.length === 0 ? "Brak subskrypcji" : "Nic nie pasuje"}</b>
              {subs.length > 0 && (
                <>
                  <span className="text-[13px] leading-[18px] text-[#52525b]">Zmień wyszukiwanie albo wyczyść filtr rodzaju.</span>
                  <Button size="sm" variant="outline" className="border-black/10 bg-white text-[13.5px]" onClick={() => onFilter(BEZ_FILTRA)}>
                    Wyczyść filtry
                  </Button>
                </>
              )}
            </div>
          ) : widok === "tabela" ? (
            // W wąskim panelu rodzaj schodzi pod nazwę, a dopiski ceny i daty do drugiej linii
            <div className="overflow-x-auto">
              <table className="w-full min-w-[560px] table-fixed border-collapse text-sm">
                <thead>
                  <tr>
                    {KOLUMNY.map((c) => (
                      <th
                        key={c.k}
                        aria-sort={sort.k !== c.k ? "none" : sort.dir > 0 ? "ascending" : "descending"}
                        className={cn(TH, c.klasa, c.kwota && "text-right")}
                      >
                        <button
                          type="button"
                          onClick={() => setSort({ k: c.k, dir: sort.k === c.k ? -sort.dir : 1 })}
                          className={cn(
                            "relative inline-flex after:absolute after:-inset-1 cursor-pointer items-center gap-1 rounded-sm border-0 bg-transparent p-0 text-inherit uppercase outline-none hover:text-[#18181b] focus-visible:shadow-focus",
                            c.kwota && "flex-row-reverse",
                          )}
                        >
                          {c.kwota ? `${c.t}, ${currency}` : c.t}
                          {sort.k === c.k && (
                            <span aria-hidden="true" className="font-sans text-[#18181b]">
                              {sort.dir > 0 ? "↑" : "↓"}
                            </span>
                          )}
                        </button>
                      </th>
                    ))}
                    <th className={cn(TH, "w-[50px]")}>
                      <span className="sr-only">Akcje</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {wiersze.map((s) => {
                    const miesiecznie = naMiesiac(s);
                    return (
                      <tr key={s.rowId} className={cn("group/s hover:bg-[#fcfcfb]", !s.active && "text-muted-foreground")}>
                        <td className={TD}>
                          <span className="flex min-w-0 items-center gap-2.5">
                            <Inicjaly s={s} className={cn("size-7 text-[11px]", !s.active && "opacity-95")} />
                            <span className="flex min-w-0 flex-col">
                              <b className="truncate leading-5 font-medium" title={s.name}>
                                {s.name}
                              </b>
                              <span className="hidden items-center gap-1.5 text-xs leading-4 text-muted-foreground @max-[740px]/lista:flex">
                                <Kropka rodzaj={s.kind.label} />
                                <span className="truncate">{s.kind.label}</span>
                              </span>
                            </span>
                          </span>
                        </td>
                        <td className={TD}>
                          <Status s={s} />
                        </td>
                        <td className={cn(TD, "text-[13px] @max-[740px]/lista:hidden")}>
                          <span className="flex min-w-0 items-center gap-1.5">
                            <Kropka rodzaj={s.kind.label} />
                            <span className="truncate" title={s.kind.label}>
                              {s.kind.label}
                            </span>
                          </span>
                        </td>
                        {/* „/ rok” schodzi do drugiej linii, gdy się nie mieści */}
                        <td className={cn(TD, KWOTA, "leading-4 whitespace-normal")}>
                          {s.price === null ? "—" : liczba(s.price)}
                          {s.price !== null && s.cycle === "year" && (
                            <span className={cn("text-[11.5px]", s.active && "text-[#52525b]")}>{` /\u00a0rok`}</span>
                          )}
                        </td>
                        <td className={cn(TD, KWOTA)}>{miesiecznie === null ? "—" : liczba(miesiecznie)}</td>
                        <td className={cn(TD, "pl-2.5 font-mono text-[12.5px] @min-[1000px]/lista:pl-6")}>
                          {s.next === null || s.days === null ? (
                            "—"
                          ) : (
                            <>
                              {dzienMies(s.next)}
                              <span className="text-muted-foreground @max-[740px]/lista:hidden"> · </span>
                              <span className="text-muted-foreground @max-[740px]/lista:block">{s.active ? kiedy(s.days) : "wstrzymana"}</span>
                            </>
                          )}
                        </td>
                        <td className={cn(TD, "text-right")}>{menu(s)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="flex flex-col gap-5 px-6 py-4">
              {grupy
                .filter(([, lista]) => lista.length > 0)
                .map(([tytul, lista]) => (
                  <div key={tytul}>
                    <h3 className="kk m-0 mb-2.5 flex items-center gap-2">
                      {tytul}
                      <span className="inline-grid h-5 min-w-5 place-items-center rounded-[4px] bg-[#f4f4f5] px-1.5 text-[#52525b]">{lista.length}</span>
                    </h3>
                    <div className="grid grid-cols-3 gap-2.5 @max-[740px]/lista:grid-cols-2">
                      {lista.map((s) => {
                        const miesiecznie = naMiesiac(s);
                        // Ile cyklu już minęło
                        const minelo = s.active && s.days !== null ? Math.min(100, Math.max(4, (1 - s.days / (s.cycle === "year" ? 365 : 30)) * 100)) : 0;
                        return (
                          <article
                            key={s.rowId}
                            aria-label={s.name}
                            className={cn(
                              "flex min-w-0 animate-[rh-rise_.4s_cubic-bezier(.16,1,.3,1)_both] flex-col gap-3 rounded-[10px] border border-black/[.07] bg-white p-3 shadow-[0_1px_2px_rgba(0,0,0,.04)] transition-[border-color,box-shadow] duration-150 hover:border-[#d4d4d8] hover:shadow-[0_4px_14px_rgba(16,24,40,.06)]",
                              s.soon && "border-[#ecd77d] shadow-[inset_3px_0_0_#e2b53c] hover:border-[#ecd77d] hover:shadow-[inset_3px_0_0_#e2b53c]",
                              !s.active && "bg-[#fafafa]",
                            )}
                          >
                            <div className="flex items-center gap-2">
                              <Inicjaly s={s} className="size-9 text-[13px]" />
                              <span className="flex min-w-0 flex-1 flex-col">
                                <b className={cn("truncate leading-5 font-medium", !s.active && "text-muted-foreground")} title={s.name}>
                                  {s.name}
                                </b>
                                <span className="truncate text-xs leading-4 text-[#52525b]">{s.kind.label}</span>
                              </span>
                              <span className="-mr-1.5 flex-none">{menu(s)}</span>
                            </div>
                            <div className="flex flex-wrap items-baseline gap-x-1 gap-y-1 whitespace-nowrap">
                              <b className={cn("text-[18px] leading-6 font-semibold tracking-[-.02em] tabular-nums", !s.active && "text-muted-foreground")}>
                                {s.price === null ? "—" : formatZl(s.price, currency)}
                              </b>
                              {s.price !== null && <span className="text-xs leading-4 text-[#52525b]">{s.cycle === "year" ? "/ rok" : "/ mies."}</span>}
                              <Status s={s} className="ml-auto h-[22px] self-center px-1.5 text-[11px]" />
                            </div>
                            <div>
                              <div className="mb-1.5 flex justify-between gap-2 text-xs leading-4">
                                <span className="text-[#52525b]">{s.active ? `Odnowienie ${s.next ? dzienMies(s.next) : "—"}` : "Wstrzymana"}</span>
                                {s.active && s.days !== null && <b className="font-medium">{kiedy(s.days)}</b>}
                              </div>
                              <div aria-hidden="true" className="h-1.5 overflow-hidden rounded-full bg-black/[.06]">
                                <i
                                  className={cn("block h-full rounded-full transition-[width] duration-500", s.soon ? "bg-[#e2b53c]" : "bg-[#93bb9e]")}
                                  style={{ width: `${minelo}%` }}
                                />
                              </div>
                            </div>
                            <div className="flex flex-wrap items-center justify-between gap-x-1 border-t border-[#f4f4f5] pt-2.5 text-[11px] leading-4 tracking-[-.01em] whitespace-nowrap text-[#52525b]">
                              <span className={cn("inline-flex items-center gap-1", s.active && s.remind && s.next && "text-[#2f5239]")}>
                                <Calendar aria-hidden="true" className="size-3 flex-none" />
                                {s.active ? przypomnienie(s) : "bez przypomnienia"}
                              </span>
                              <span className="ml-auto">
                                {!s.active
                                  ? "wstrzymana"
                                  : s.cycle === "month"
                                    ? "co miesiąc"
                                    : miesiecznie === null
                                      ? "co rok"
                                      : `≈ ${liczba(miesiecznie)} / mies.`}
                              </span>
                            </div>
                          </article>
                        );
                      })}
                    </div>
                  </div>
                ))}
            </div>
          )}
        </TabsContent>
      </Tabs>
      <p className="m-0 border-t border-black/[.07] px-6 py-3 font-mono text-[11.5px] leading-5 text-muted-foreground">
        {`${pokazane.length} z ${subs.length}${f.kind === null ? "" : ` · rodzaj ${f.kind}`} · suma pokazanych ${formatZl(subsTotals(pokazane).monthly, currency)} / mies.`}
      </p>
    </section>
  );
}
