"use client";

import { memo, useRef, useState } from "react";
import { ArrowUpDown, Ellipsis, Plus, Search } from "lucide-react";
import { toast } from "sonner";

import { formatDatePl } from "@/components/controls/calendar-math";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { showLimit } from "@/features/plan/limits";
import { SAVE_ERROR, useUndoToast } from "@/features/sport/sport-dialog";
import { SEG, SEG_ITEM } from "@/features/sport/sport-filters";
import type { ActionResult } from "@/lib/action-result";
import { cn } from "@/lib/utils";
import { foldText } from "@/features/pages/table-model";
import { deleteBook, patchBook, restoreBook, undoBook, type BookUndo } from "./book-actions";
import { BookCover } from "./book-cover";
import { NO_AUTHOR, BOOK_STATUS, bookPct, thousands, type Book, type BookStatus, type LearnData } from "./model";
import { Stars } from "./stars";

const STATUSES = Object.keys(BOOK_STATUS) as BookStatus[];
const TABS: [BookStatus | "all", string][] = [["all", "Wszystkie"], ...STATUSES.map((s): [BookStatus, string] => [s, BOOK_STATUS[s].label])];

// Rating and date show only for read books (they also stay after a move to another status)
const rating = (b: Book) => (b.status === "read" ? b.rating : 0);
const finishedOn = (b: Book) => (b.status === "read" ? (b.finishedOn ?? "") : "");
const SORTS = {
  recent: {
    t: "Ostatnio dodane",
    f: (a: Book, b: Book) =>
      STATUSES.indexOf(a.status) - STATUSES.indexOf(b.status) || finishedOn(b).localeCompare(finishedOn(a)) || b.createdAt.localeCompare(a.createdAt),
  },
  title: { t: "Tytuł A–Z", f: (a: Book, b: Book) => a.title.localeCompare(b.title, "pl") },
  rating: { t: "Ocena", f: (a: Book, b: Book) => rating(b) - rating(a) },
  date: { t: "Data przeczytania", f: (a: Book, b: Book) => finishedOn(b).localeCompare(finishedOn(a)) },
};

const MENU =
  "flex flex-col gap-0.5 rounded-[12px] border-[#e4e4e7] p-1.5 shadow-[0_16px_40px_rgba(16,24,40,.16)] data-[state=closed]:pointer-events-none data-[state=open]:[animation:rh-mnin_.18s_cubic-bezier(.16,1,.3,1)_both]!";
const MENU_ITEM = "gap-2.5 rounded-lg px-2 py-1.5 text-[13px] leading-5 font-medium text-foreground focus:bg-[#f4f4f5]";
const TH =
  "h-10 border-b border-black/[.07] bg-[#fafafa] px-2.5 text-left font-mono text-xs font-medium tracking-[.07em] whitespace-nowrap text-muted-foreground uppercase first:pl-6 last:pr-4";
const TD = "h-12 border-t border-black/[.07] px-2.5 py-0 whitespace-nowrap group-first/k:border-t-0 first:pl-6 last:pr-4";
const NUMBER = "font-mono text-[12.5px] tabular-nums";

export function StatusPill({ status }: { status: BookStatus }) {
  const { label, bg, fg } = BOOK_STATUS[status];
  return (
    <span
      className="inline-flex h-5 items-center gap-1.5 rounded-[4px] px-[7px] font-mono text-xs font-medium tracking-[.02em] whitespace-nowrap"
      style={{ background: bg, color: fg }}
    >
      <i aria-hidden="true" className="size-1.5 rounded-[2px] bg-current" />
      {label}
    </span>
  );
}

type Result = ActionResult & { undo?: BookUndo };
type BookActions = {
  change: (b: Book, action: () => Promise<Result>, text: string, undo: (result: Result) => (() => Promise<ActionResult>) | undefined) => Promise<void>;
  onEdit: (b: Book) => void;
  onFinish: (b: Book) => void;
  onRate: (b: Book, n: number) => void;
  onHighlighted?: () => void;
};
type ItemProps = { b: Book; added: boolean; actions: BookActions };
// Hundreds of books: only the changed one renders. `actions` is left out on purpose: they work on refs, state and the
// given book, so the version from an older render does the same.
const unchanged = (a: ItemProps, b: ItemProps) => a.b === b.b && a.added === b.added;

function BookMenu({ b, actions, className }: { b: Book; actions: BookActions; className: string }) {
  return (
    // modal={false}: "Edytuj" and "Przeczytane" open a dialog, and a modal menu would block the clicks under it
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon-sm" aria-label={`Akcje: ${b.title}`} className={cn("flex-none rounded-md text-[#18181b]", className)}>
          <Ellipsis aria-hidden="true" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" sideOffset={6} className={cn(MENU, "w-[220px]")}>
        <DropdownMenuLabel className="px-2.5 pt-1.5 pb-0.5 text-xs leading-4 font-normal text-[#52525b]">Przenieś do</DropdownMenuLabel>
        {STATUSES.filter((s) => s !== b.status).map((s) => (
          <DropdownMenuItem
            key={s}
            className={MENU_ITEM}
            onSelect={() =>
              s === "read"
                ? actions.onFinish(b)
                : void actions.change(
                    b,
                    () => patchBook(b.id, { status: s }),
                    `„${b.title}” → ${BOOK_STATUS[s].label}`,
                    ({ undo }) => undo && (() => undoBook(undo)),
                  )
            }
          >
            <i aria-hidden="true" className="size-2 flex-none rounded-[2px]" style={{ background: BOOK_STATUS[s].dot }} />
            {BOOK_STATUS[s].label}
          </DropdownMenuItem>
        ))}
        <DropdownMenuSeparator className="-mx-1.5 my-1 bg-[#f0f0f2]" />
        <DropdownMenuItem className={MENU_ITEM} onSelect={() => actions.onEdit(b)}>
          Edytuj
        </DropdownMenuItem>
        <DropdownMenuItem
          className={cn(MENU_ITEM, "text-[#b42318] focus:text-[#b42318]")}
          onSelect={() => void actions.change(b, () => deleteBook(b.id), `Usunięto „${b.title}”`, () => () => restoreBook(b.id))}
        >
          Usuń
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

const BookCard = memo(function BookCard({ b, added, actions }: ItemProps) {
  return (
    <article
      aria-label={b.title}
      onAnimationEnd={(e) => e.animationName === "rh-hl" && actions.onHighlighted?.()}
      className={cn(
        "group/bk relative flex min-w-0 flex-col rounded-[8px]",
        // The entrance in both variants: it does not replay after the flash
        added ? "animate-[rh-rise_.4s_cubic-bezier(.16,1,.3,1)_both,rh-hl_1.6s_ease-out]" : "animate-[rh-rise_.4s_cubic-bezier(.16,1,.3,1)_both]",
      )}
    >
      <div className="relative mb-2.5 transition-transform duration-200 ease-[cubic-bezier(.16,1,.3,1)] group-hover/bk:-translate-y-[3px]">
        <div className={cn("flex", b.status === "drop" && "opacity-60 grayscale-[.8]")}>
          <BookCover book={b} size="shelf" />
        </div>
        <BookMenu
          b={b}
          actions={actions}
          className="absolute top-1.5 right-1.5 z-2 size-8 bg-white/92 opacity-0 transition-opacity duration-150 group-hover/bk:opacity-100 hover:bg-white focus-visible:opacity-100 aria-expanded:opacity-100"
        />
      </div>
      {b.status === "now" && (
        <span title={`${bookPct(b) ?? 0}%`} className="-mt-0.5 mb-2.5 block h-2 overflow-hidden rounded-full bg-black/[.06]">
          <i className="block h-full rounded-full bg-[#3f7350] transition-[width] duration-450" style={{ width: `${bookPct(b) ?? 0}%` }} />
        </span>
      )}
      <b className="line-clamp-2 text-[13.5px] leading-[18px] font-semibold break-words" title={b.title}>
        {b.title}
      </b>
      <span className="truncate text-xs leading-4 text-[#52525b]">{b.author || NO_AUTHOR}</span>
      <div className="mt-2 flex flex-wrap items-center gap-1.5">
        <StatusPill status={b.status} />
        {b.status === "read" && <Stars size="md" value={b.rating} onChange={(n) => actions.onRate(b, n)} label={`Ocena: ${b.title}`} />}
      </div>
    </article>
  );
}, unchanged);

const TableRow = memo(function TableRow({ b, added, actions }: ItemProps) {
  return (
    <tr
      onAnimationEnd={(e) => e.animationName === "rh-hl" && actions.onHighlighted?.()}
      className={cn("group/k hover:bg-[#fcfcfb]", added && "animate-[rh-hl_1.6s_ease-out]")}
    >
      <td className={TD}>
        <span className="flex min-w-0 items-center gap-2.5">
          <BookCover book={b} size="row" />
          <b data-title className="min-w-0 truncate font-medium" title={b.title}>
            {b.title}
          </b>
          {/* When space runs out, the author is shortened first */}
          <span className="min-w-0 shrink-[1000] truncate text-xs leading-4 text-[#52525b]">{b.author || NO_AUTHOR}</span>
        </span>
      </td>
      <td className={TD}>
        <StatusPill status={b.status} />
      </td>
      <td className={TD}>
        {b.status === "now" ? (
          <span className="inline-flex items-center gap-2">
            <span aria-hidden="true" className="block h-2 w-[52px] overflow-hidden rounded-full bg-black/[.06]">
              <i className="block h-full rounded-full bg-[#3f7350] transition-[width] duration-450" style={{ width: `${bookPct(b) ?? 0}%` }} />
            </span>
            <span className={NUMBER}>{`${bookPct(b) ?? 0}%`}</span>
          </span>
        ) : (
          <span className={cn(NUMBER, "text-[#52525b]")}>{b.pages ? `${b.pages} str.` : "—"}</span>
        )}
      </td>
      <td className={TD}>
        {b.status === "read" ? (
          <Stars size="sm" value={b.rating} onChange={(n) => actions.onRate(b, n)} label={`Ocena: ${b.title}`} />
        ) : (
          <span className="text-[#52525b]">—</span>
        )}
      </td>
      <td className={cn(TD, NUMBER, "text-[#52525b]")}>
        {finishedOn(b) ? `${formatDatePl(finishedOn(b)).slice(0, 6)}${finishedOn(b).slice(2, 4)}` : "—"}
      </td>
      <td className={cn(TD, "text-right")}>
        <BookMenu b={b} actions={actions} className="align-middle" />
      </td>
    </tr>
  );
}, unchanged);

export function Library({
  data,
  addedId = null,
  onHighlighted,
  onAdd,
  onEdit,
  onFinish,
  onRate,
}: {
  data: LearnData;
  // A book added just now: it shows under "Wszystkie" and flashes
  addedId?: string | null;
  onHighlighted?: () => void;
  onAdd: () => void;
  onEdit: (b: Book) => void;
  onFinish: (b: Book) => void;
  onRate: (b: Book, n: number) => void;
}) {
  const [view, setView] = useState<"shelf" | "table">("shelf");
  const [tab, setTab] = useState<BookStatus | "all">("all");
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState<keyof typeof SORTS>("recent");
  const undoToast = useUndoToast();

  const [previous, setPrevious] = useState(addedId);
  if (addedId !== previous) {
    setPrevious(addedId);
    if (addedId !== null) {
      setTab("all");
      setSort("recent");
      setSearch("");
    }
  }

  const query = foldText(search.trim());
  const shown = data.books
    .filter((b) => (tab === "all" || b.status === tab) && foldText(`${b.title} ${b.author}`).includes(query))
    .sort(SORTS[sort].f);

  // Books being saved: a second click in a closing menu does not save again
  const inFlight = useRef(new Set<string>());
  async function change(b: Book, action: () => Promise<Result>, text: string, undo: (result: Result) => (() => Promise<ActionResult>) | undefined) {
    if (inFlight.current.has(b.id)) return;
    inFlight.current.add(b.id);
    const result = await action().catch(() => null);
    inFlight.current.delete(b.id);
    if (!result?.ok) return void (showLimit(result) || toast.error(result?.message ?? SAVE_ERROR));
    undoToast(text, undo(result));
  }

  const actions: BookActions = { change, onEdit, onFinish, onRate, onHighlighted };

  return (
    <section aria-labelledby="lib-t" className="@container/library min-w-0 rounded-[12px] border border-black/[.07] bg-white shadow-xs">
      <div className="flex min-h-14 flex-wrap items-center justify-between gap-x-3 gap-y-2 border-b border-black/[.07] px-6 py-2.5">
        <h2 id="lib-t" className="kk-13 m-0 font-normal whitespace-nowrap">
          {":: 04 · "}
          <b>Biblioteka</b>
          {" · "}
          <b>{shown.length}</b>
        </h2>
        <div className="flex items-center gap-2">
          <DropdownMenu modal={false}>
            <DropdownMenuTrigger asChild>
              <Button size="sm" variant="outline" className="border-black/10 bg-white text-[13.5px] hover:bg-[#f6f6f6] has-[>svg]:px-3">
                <ArrowUpDown aria-hidden="true" className="size-3.5" />
                {SORTS[sort].t}
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" sideOffset={6} className={cn(MENU, "w-[200px]")}>
              <DropdownMenuRadioGroup value={sort} onValueChange={(v) => setSort(v as keyof typeof SORTS)}>
                {Object.entries(SORTS).map(([k, { t }]) => (
                  <DropdownMenuRadioItem
                    key={k}
                    value={k}
                    // A custom marker instead of the shadcn dot (the first span)
                    className={cn(MENU_ITEM, "group/so data-[state=checked]:bg-[#f4f4f5] [&>span:first-child]:hidden")}
                  >
                    <i aria-hidden="true" className="size-3.5 flex-none rounded-[4px] border-[1.5px] border-[#8a8a86] group-data-[state=checked]/so:border-4 group-data-[state=checked]/so:border-[#3f7350]" />
                    {t}
                  </DropdownMenuRadioItem>
                ))}
              </DropdownMenuRadioGroup>
            </DropdownMenuContent>
          </DropdownMenu>
          <ToggleGroup type="single" aria-label="Widok biblioteki" value={view} onValueChange={(v) => v && setView(v as typeof view)} className={SEG}>
            <ToggleGroupItem value="shelf" className={cn(SEG_ITEM, "h-7 text-[13px]")}>
              Półka
            </ToggleGroupItem>
            <ToggleGroupItem value="table" className={cn(SEG_ITEM, "h-7 text-[13px]")}>
              Tabela
            </ToggleGroupItem>
          </ToggleGroup>
        </div>
      </div>

      <Tabs value={tab} onValueChange={(v) => setTab(v as typeof tab)} className="gap-0">
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 border-b border-black/[.07] px-6 py-3 @min-[740px]/library:flex-nowrap">
          <TabsList aria-label="Status" className="h-auto! flex-none flex-wrap justify-start gap-0.5 rounded-[9px] bg-[#f0f0f2]">
            {TABS.map(([k, t]) => (
              <TabsTrigger
                key={k}
                value={k}
                className="h-7 flex-none cursor-pointer rounded-[7px] border-0 px-[9px] py-0 text-[#52525b] data-[state=active]:shadow-[0_1px_2px_rgba(0,0,0,.08)]!"
              >
                {`${t} `}
                <span className="ml-0.5 font-mono text-xs text-muted-foreground">{k === "all" ? data.books.length : data.books.filter((b) => b.status === k).length}</span>
              </TabsTrigger>
            ))}
          </TabsList>
          <label className="flex h-8 w-[170px] min-w-0 items-center gap-1.5 rounded-md border border-black/10 bg-white px-2.5 text-muted-foreground shadow-xs focus-within:border-[#3f7350] focus-within:shadow-[0_0_0_3px_rgba(63,115,80,.15)]">
            <Search aria-hidden="true" className="size-3.5 flex-none" />
            <input
              placeholder="Tytuł lub autor"
              aria-label="Szukaj książki"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full min-w-0 border-0 bg-transparent px-0.5 text-[13px] text-[#18181b] outline-none placeholder:text-muted-foreground"
            />
          </label>
        </div>

        <TabsContent value={tab}>
          {shown.length === 0 ? (
            <div className="flex flex-col items-center gap-1.5 px-6 py-7 text-center">
              <b>Brak książek</b>
              <span className="text-[13px] leading-[18px] text-[#52525b]">
                {data.books.length === 0 ? "Dodaj pierwszą, a pojawi się tutaj." : "Zmień zakładkę albo wyszukiwanie."}
              </span>
              {data.books.length === 0 && (
                <Button size="sm" variant="outline" className="mt-1 border-black/10 bg-white text-[13.5px]" onClick={onAdd}>
                  <Plus aria-hidden="true" className="size-3.5" />
                  Dodaj książkę
                </Button>
              )}
            </div>
          ) : view === "shelf" ? (
            <div className="grid grid-cols-[repeat(auto-fill,minmax(136px,1fr))] gap-x-5 gap-y-6 px-6 pt-5 pb-6">
              {shown.map((b) => (
                <BookCard key={b.id} b={b} added={b.id === addedId} actions={actions} />
              ))}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[720px] table-fixed border-collapse text-sm">
                <thead>
                  <tr>
                    <th className={TH}>Tytuł</th>
                    <th className={cn(TH, "w-36")}>Status</th>
                    <th className={cn(TH, "w-[116px]")}>Postęp</th>
                    <th className={cn(TH, "w-[116px]")}>Ocena</th>
                    <th className={cn(TH, "w-[88px]")}>Koniec</th>
                    <th className={cn(TH, "w-14")}>
                      <span className="sr-only">Akcje</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {shown.map((b) => (
                    <TableRow key={b.id} b={b} added={b.id === addedId} actions={actions} />
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </TabsContent>
      </Tabs>

      <div className="flex min-h-10 flex-wrap items-center justify-between gap-x-3 border-t border-black/[.07] px-6 font-mono text-xs leading-5 text-muted-foreground">
        <span>{`widoczne ${shown.length} z ${data.books.length} · ${thousands(shown.reduce((a, b) => a + (b.pages ?? 0), 0))} str.`}</span>
        <span>ocena gwiazdkami tylko dla przeczytanych</span>
      </div>
    </section>
  );
}
