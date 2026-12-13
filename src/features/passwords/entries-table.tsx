"use client";

// Tabela wpisów sejfu (CMPasswords .pw-lst): zakładki kategorii, szukanie, siła i problem każdego hasła
import { ChevronDown, Copy, Pencil, Search } from "lucide-react";

import { formatDatePl } from "@/components/controls/calendar-math";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { MENU, POZYCJA } from "@/features/projects/projects-table";
import { cn } from "@/lib/utils";
import {
  categoryTabs,
  filterEntries,
  initials,
  issuesOf,
  problemOf,
  repeatedPrints,
  SCORE_LABELS,
  type Check,
  type Entry,
  type Issue,
  type PasswordsData,
  type Problem,
} from "./model";

export type Filter = { tab: string | null; issue: Issue | null; q: string };

// Siła 0–4: czerwień i pomarańcz tylko dla problemów, zieleń dla bezpiecznego
export const SCORE_COLORS = ["#e4e4e7", "#b42318", "#c2410c", "#93bb9e", "#3f7350"] as const;
// .pw-in: inicjały serwisu
export const INICJALY = "grid size-6 flex-none place-items-center rounded-md border border-black/[.07] bg-[#f4f4f5] text-[10.5px] font-semibold text-[#18181b]";

const FILTRY: Record<Issue, string> = { weak: "słabe", reuse: "powtórzone", old: "stare", notfa: "bez 2FA" };
const PROBLEMY: Record<Problem, [nazwa: string, kolor: string, opis?: string]> = {
  missing: ["brak hasła", "bg-[#fdecec] text-[#b42318]"],
  broken: ["nieczytelne", "bg-[#fdecec] text-[#b42318]", "Hasła nie da się odczytać"],
  weak: ["słabe", "bg-[#fdecec] text-[#b42318]"],
  reuse: ["powtórzone", "bg-[#fff7ed] text-[#c2410c]"],
  old: ["stare", "bg-[#fff7ed] text-[#c2410c]"],
};
const TH =
  "h-10 border-b border-black/[.07] bg-[#fafafa] px-2 text-left font-mono text-[11px] font-medium tracking-[.07em] whitespace-nowrap text-[#71717a] uppercase first:pl-6 last:pr-4";
const TD =
  "h-11 border-t border-black/[.07] px-2 py-0 whitespace-nowrap group-first/w:border-t-0 group-data-[sel=true]/w:bg-[#f3f7f4] first:pl-6 group-data-[sel=true]/w:first:shadow-[inset_3px_0_0_#3f7350] last:pr-4";

export function EntriesTable({
  data,
  checks,
  failed,
  filter,
  selectedId,
  onFilter,
  onSelect,
  onCopy,
  onRetry,
  onAdd,
  onCategories,
}: {
  data: PasswordsData;
  checks: Record<string, Check>;
  // Analiza haseł się nie udała
  failed: boolean;
  filter: Filter;
  selectedId: string | null;
  onFilter: (f: Partial<Filter>) => void;
  onSelect: (id: string) => void;
  onCopy: (e: Entry) => void;
  onRetry: () => void;
  onAdd: () => void;
  onCategories: () => void;
}) {
  const { entries, today } = data;
  const wiersze = filterEntries(entries, checks, today, filter);
  const powtorzone = repeatedPrints(checks);
  const { top, rest } = categoryTabs(data, filter.tab);
  const nazwy = new Map(data.categories.map((c) => [c.id, c.name]));
  // Kategoria, która straciła ostatni wpis, nie ma zakładki
  const zakladka = top.find((c) => c.id === filter.tab);
  // Filtr, który zależy od haseł, a ich wyników jeszcze nie ma
  const sprawdzamy = filter.issue !== null && filter.issue !== "notfa" && entries.some((e) => !checks[e.id]);

  return (
    <>
      <div className="flex min-h-14 items-center justify-between gap-3 border-b border-black/[.07] px-6 py-2.5">
        <span id="pl-t" className="kk whitespace-nowrap">
          {":: 02 · "}
          <b>Wpisy</b>
          {` · ${entries.length}`}
        </span>
        <label className="flex h-8 w-[220px] min-w-0 items-center gap-1.5 rounded-md border border-black/10 bg-white px-2.5 text-[#71717a] shadow-xs focus-within:border-[#3f7350] focus-within:shadow-[0_0_0_3px_rgba(63,115,80,.15)]">
          <Search aria-hidden="true" className="size-3.5 flex-none" />
          <input
            placeholder="Serwis lub login"
            aria-label="Szukaj serwisu lub loginu"
            autoComplete="off"
            value={filter.q}
            onChange={(e) => onFilter({ q: e.target.value })}
            className="w-full min-w-0 border-0 bg-transparent px-0.5 text-[13px] text-[#18181b] outline-none placeholder:text-[#71717a]"
          />
        </label>
      </div>

      <div className="flex min-h-15 flex-wrap items-center justify-between gap-x-3 gap-y-2 border-b border-black/[.07] px-6 py-3">
        <div className="flex min-w-0 flex-wrap items-center gap-1.5">
          <Tabs value={zakladka?.id ?? "all"} onValueChange={(v) => onFilter({ tab: v === "all" ? null : v })}>
            <TabsList aria-label="Kategoria" className="h-auto! justify-start gap-0.5 rounded-[9px] bg-[#f0f0f2]">
              {[{ id: "all", name: "Wszystkie", n: entries.length }, ...top].map((c) => (
                <TabsTrigger
                  key={c.id}
                  value={c.id}
                  aria-controls="pl-lista"
                  title={c.name}
                  className="h-7 flex-none cursor-pointer gap-1.5 rounded-[7px] border-0 px-2.5 py-0 text-[#52525b] data-[state=active]:shadow-[0_1px_2px_rgba(0,0,0,.08)]!"
                >
                  <span className="max-w-[84px] truncate">{c.name}</span>
                  <span className="font-mono text-[11px] text-[#a1a1aa]">{c.n}</span>
                </TabsTrigger>
              ))}
            </TabsList>
          </Tabs>
          {rest.length > 0 && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline" className="gap-1.5 border-black/10 bg-white hover:bg-[#f6f6f6] has-[>svg]:px-4">
                  Więcej
                  <ChevronDown aria-hidden="true" className="size-3.5" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" sideOffset={6} className={cn(MENU, "w-[200px]")}>
                {rest.map((c) => (
                  <DropdownMenuItem key={c.id} className={cn(POZYCJA, "justify-between")} onSelect={() => onFilter({ tab: c.id })}>
                    <span className="truncate">{c.name}</span>
                    <span className="font-mono text-xs font-normal text-[#52525b]">{c.n}</span>
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
          )}
          <Button variant="ghost" size="icon-sm" aria-label="Edytuj kategorie" title="Edytuj kategorie" className="size-7 flex-none rounded-md text-[#71717a]" onClick={onCategories}>
            <Pencil aria-hidden="true" className="size-3.5" />
          </Button>
        </div>
        {filter.issue ? (
          <span className="flex items-center gap-2">
            <span className="kk">
              {"filtr: "}
              <b>{FILTRY[filter.issue]}</b>
            </span>
            <Button size="xs" variant="outline" className="h-[26px] border-black/10 bg-white text-[12.5px] hover:bg-[#f6f6f6]" onClick={() => onFilter({ issue: null })}>
              Wyczyść
            </Button>
          </span>
        ) : (
          <span className="kk">
            {"sortuj: "}
            <b>serwis a–z</b>
          </span>
        )}
      </div>

      {failed && (
        <div role="alert" className="flex items-center justify-between gap-3 border-b border-black/[.07] px-6 py-2.5 text-[13px] text-[#b42318]">
          Nie udało się sprawdzić haseł.
          <Button size="sm" variant="outline" className="border-black/10 bg-white text-[13.5px] text-[#18181b] hover:bg-[#f6f6f6]" onClick={onRetry}>
            Spróbuj ponownie
          </Button>
        </div>
      )}

      <div id="pl-lista" role="tabpanel" aria-label={zakladka?.name ?? "Wszystkie"}>
        {wiersze.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] table-fixed border-collapse text-sm">
              <thead>
                <tr>
                  <th scope="col" className={TH}>Serwis</th>
                  <th scope="col" className={TH}>Login</th>
                  <th scope="col" className={cn(TH, "w-[92px] @min-[1000px]/wpisy:w-[16%]")}>Kategoria</th>
                  <th scope="col" className={cn(TH, "w-16 @min-[1000px]/wpisy:w-[10%]")}>Siła</th>
                  <th scope="col" className={cn(TH, "w-[116px] @min-[1000px]/wpisy:w-[14%]")}>Problem</th>
                  <th scope="col" className={cn(TH, "w-24 text-right")}>Zmienione</th>
                  <th scope="col" className={cn(TH, "w-12")}>
                    <span className="sr-only">Kopiuj</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {wiersze.map((e) => {
                  const c = checks[e.id];
                  const problem = problemOf(e, checks, today, powtorzone);
                  const nazwa = e.service || "Bez nazwy";
                  return (
                    // Klik w dowolne miejsce wiersza; z klawiatury wybiera przycisk z nazwą
                    <tr key={e.id} data-sel={e.id === selectedId} onClick={() => onSelect(e.id)} className="group/w cursor-pointer transition-colors duration-150 hover:bg-[#fcfcfb]">
                      <td className={TD}>
                        <button
                          type="button"
                          aria-pressed={e.id === selectedId}
                          title={nazwa}
                          className="group/n flex max-w-full min-w-0 cursor-pointer items-center gap-2.5 rounded-sm border-0 bg-transparent p-0 text-left text-[#18181b] outline-none focus-visible:shadow-focus"
                        >
                          <span aria-hidden="true" className={INICJALY}>
                            {initials(e.service)}
                          </span>
                          <b className="truncate font-medium underline-offset-3 group-hover/n:underline">{nazwa}</b>
                        </button>
                      </td>
                      <td className={TD}>
                        <span title={e.login} className="block truncate font-mono text-[12.5px] text-[#3f3f46]">
                          {e.login || "—"}
                        </span>
                      </td>
                      <td className={TD}>
                        <span title={nazwy.get(e.categoryId)} className="block truncate text-[13px] text-[#52525b]">
                          {nazwy.get(e.categoryId)}
                        </span>
                      </td>
                      <td className={TD}>
                        <span role="img" aria-label={`Siła: ${c && c.state !== "broken" ? SCORE_LABELS[c.score] : "nieznana"}`} className="inline-flex gap-[3px] align-middle">
                          {[1, 2, 3, 4].map((i) => (
                            <i key={i} className="block h-1 w-2 rounded-[2px] transition-colors duration-300" style={{ background: c && i <= c.score ? SCORE_COLORS[c.score] : "#ececef" }} />
                          ))}
                        </span>
                      </td>
                      <td className={TD}>
                        {problem ? (
                          <span title={PROBLEMY[problem][2]} className={cn("inline-flex h-[22px] items-center gap-1.5 rounded-md px-[7px] text-xs font-medium", PROBLEMY[problem][1])}>
                            <i aria-hidden="true" className="size-1.5 flex-none rounded-[1px] bg-current" />
                            {PROBLEMY[problem][0]}
                          </span>
                        ) : (
                          <span className="font-mono text-xs text-[#a1a1aa]">—</span>
                        )}
                      </td>
                      <td className={cn(TD, "text-right font-mono text-[12.5px] tabular-nums", issuesOf(e, checks, today, powtorzone).old && "text-[#c2410c]")}>
                        {formatDatePl(e.changed)}
                      </td>
                      <td className={TD}>
                        <span className="flex justify-end">
                          <Button
                            variant="ghost"
                            size="icon-sm"
                            aria-label={`Kopiuj hasło: ${nazwa}`}
                            title="Kopiuj hasło"
                            disabled={!e.password || problem === "missing" || problem === "broken"}
                            className="size-7 rounded-md text-[#18181b]"
                            onClick={(ev) => {
                              ev.stopPropagation();
                              onCopy(e);
                            }}
                          >
                            <Copy aria-hidden="true" className="size-3.5" />
                          </Button>
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : sprawdzamy ? (
          !failed && <p className="m-0 px-6 py-7 text-center text-sm font-medium">Sprawdzamy hasła</p>
        ) : (
          <div className="flex flex-col items-center gap-1.5 px-6 py-7 text-center">
            <b>Brak haseł</b>
            {entries.length > 0 ? (
              <span className="text-[13px] leading-[18px] text-[#52525b]">Zmień filtr albo wyszukiwanie.</span>
            ) : (
              <Button size="sm" variant="outline" className="mt-1 border-black/10 bg-white text-[13.5px]" onClick={onAdd}>
                Dodaj hasło
              </Button>
            )}
          </div>
        )}
      </div>

      <p className="m-0 border-t border-black/[.07] px-6 py-3 font-mono text-[11.5px] leading-5 text-[#8a8a86]">
        {`${wiersze.length} z ${entries.length} · hasła i notatki nie są przeszukiwane`}
      </p>
    </>
  );
}
