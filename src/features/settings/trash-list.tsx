"use client";

// Trash: six readouts, module tabs, search and a table from the soonest to disappear. "Przywróć" at once with "Cofnij",
// "Usuń na zawsze" after a question, emptying after typing "OPRÓŻNIJ".
import * as React from "react";
import {
  BookOpen,
  CalendarDays,
  CreditCard,
  Database,
  FileText,
  Folder,
  GraduationCap,
  KeyRound,
  ListChecks,
  MapPin,
  Plane,
  Repeat,
  Rows3,
  Search,
  SquareCheck,
  Ticket,
  Trash2,
  Undo2,
  Utensils,
  Wheat,
  type LucideIcon,
} from "lucide-react";
import { toast } from "sonner";

import { matchesWord } from "@/components/controls";
import { ModuleHeader } from "@/components/shell/module-header";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { deleteProduct, deleteProductForever, restoreProduct } from "@/features/food/product-actions";
import { deleteRecipe, deleteRecipeForever, restoreRecipe } from "@/features/food/recipe-actions";
import { deleteHabit } from "@/features/habits/actions";
import { deleteBook, deleteBookForever, restoreBook } from "@/features/learn/book-actions";
import { changeCourse, deleteCourseForever, restoreCourse } from "@/features/learn/course-actions";
import { deleteTransactions, restoreTransactions } from "@/features/money/actions";
import { MoneyReadouts } from "@/features/money/readouts";
import { deletePage, deletePageForever, deleteRow, deleteRowForever, restorePage, restoreRow } from "@/features/pages/actions";
import { deleteDatabaseForever, restoreDatabase } from "@/features/pages/doc-actions";
import { BLAD_ZAPISU } from "@/features/pages/messages";
import { showLimit } from "@/features/plan/limits";
import { deleteProjectForever, restoreProject } from "@/features/projects/project-actions";
import { deleteTask, deleteTaskForever, restoreTask } from "@/features/projects/task-actions";
import { plPlural } from "@/features/sport/model";
import { FERR, FLD, LBL, INPUT, SportDialog } from "@/features/sport/sport-dialog";
import { deleteBookingForever, deletePointForever, deleteTripForever, restoreBooking, restorePoint, restoreTrip } from "@/features/travel/actions";
import { cn } from "@/lib/utils";
import { BTN_S } from "./section";
import { deleteTransactionForever, deleteTrashItem, emptyTrash, forgetRestore, noteRestore, restoreTrashItem, trashBlock } from "./trash-actions";
import { daysLeft, DAYS_IN_TRASH, filterTrash, leftLabel, TRASH_MODULES, trashTabs, type TrashFilter, type TrashItem, type TrashKind } from "./trash-model";

type Outcome = { ok: boolean; message?: string };
type Action = (id: string) => Promise<Outcome>;

// undo: deleting again right after a restore (the 30 days then count from the start). Missing where deleting in the
// module asks for something more (trip: payments, project: blocks). effect: the rest of the sentence "… zniknie ze
// wszystkich urządzeń".
const ACTIONS: Record<TrashKind, { ItemIcon: LucideIcon; restore: Action; revert?: Action; remove: Action; effect: string }> = {
  page: {
    ItemIcon: FileText,
    restore: (id) => restorePage(id, true),
    revert: deletePage,
    remove: deletePageForever,
    effect: "razem z podstronami, bazami danych i ich wierszami",
  },
  database: { ItemIcon: Database, restore: restoreDatabase, remove: deleteDatabaseForever, effect: "razem ze wszystkimi wierszami i ich treścią" },
  row: { ItemIcon: Rows3, restore: (id) => restoreRow(id), revert: (id) => deleteRow(id), remove: deleteRowForever, effect: "razem z podwierszami i treścią" },
  password: { ItemIcon: KeyRound, restore: (id) => restoreRow(id), revert: (id) => deleteRow(id), remove: deleteRowForever, effect: "razem z hasłem i notatką" },
  subscription: { ItemIcon: Repeat, restore: (id) => restoreRow(id), revert: (id) => deleteRow(id), remove: deleteRowForever, effect: "a zapisane płatności zostaną" },
  book: { ItemIcon: BookOpen, restore: restoreBook, revert: deleteBook, remove: deleteBookForever, effect: "" },
  course: {
    ItemIcon: GraduationCap,
    restore: restoreCourse,
    revert: (id) => changeCourse(id, { kind: "delete" }),
    remove: deleteCourseForever,
    effect: "razem z lekcjami i terminami, a czas nauki zostanie",
  },
  project: { ItemIcon: Folder, restore: restoreProject, remove: deleteProjectForever, effect: "razem z kamieniami, zadaniami i dziennikiem, a jego bloki zostaną w Kalendarzu" },
  task: { ItemIcon: SquareCheck, restore: restoreTask, revert: deleteTask, remove: deleteTaskForever, effect: "" },
  trip: {
    ItemIcon: Plane,
    restore: restoreTrip,
    remove: deleteTripForever,
    effect: "razem z planem dni, rezerwacjami i listą do spakowania. Zapłaty, które zostały w Pieniądzach, zostaną",
  },
  point: { ItemIcon: MapPin, restore: restorePoint, remove: deletePointForever, effect: "" },
  booking: { ItemIcon: Ticket, restore: restoreBooking, remove: deleteBookingForever, effect: "razem z kodem" },
  recipe: { ItemIcon: Utensils, restore: restoreRecipe, revert: deleteRecipe, remove: deleteRecipeForever, effect: "a zjedzone posiłki zostaną" },
  product: { ItemIcon: Wheat, restore: restoreProduct, revert: deleteProduct, remove: deleteProductForever, effect: "a zjedzone posiłki zostaną" },
  habit: { ItemIcon: ListChecks, restore: restoreTrashItem, revert: deleteHabit, remove: deleteTrashItem, effect: "razem z odhaczeniami i notatkami" },
  block: { ItemIcon: CalendarDays, restore: restoreTrashItem, revert: trashBlock, remove: deleteTrashItem, effect: "razem z zadaniami" },
  transaction: {
    ItemIcon: CreditCard,
    restore: (id) => restoreTransactions([id]),
    revert: (id) => deleteTransactions([id]),
    remove: deleteTransactionForever,
    effect: "",
  },
};

const itemCount = (n: number) => plPlural(n, "element", "elementy", "elementów");
// Only the word in the right form, because the number stands next to it in a larger font
const wordForm = (n: number, one: string, few: string, many: string) => plPlural(n, one, few, many).replace(/^\S+\s/, "");

function ItemIcon({ item, className }: { item: TrashItem; className?: string }) {
  const { color, background } = TRASH_MODULES[item.module];
  const KindIcon = ACTIONS[item.kind].ItemIcon;
  return (
    <span aria-hidden="true" style={{ color, background }} className={cn("grid size-7 flex-none place-items-center rounded-[6px]", className)}>
      <KindIcon className="size-3.5" />
    </span>
  );
}

export function TrashView({
  items: serverItems,
  restored,
  now,
  timeZone = "Europe/Warsaw",
  loadError = false,
}: {
  items: TrashItem[];
  // Restored this month: how many and what was last
  restored: { count: number; last: string | null };
  // The moment of loading (ISO): days count from it, and "Opróżnij kosz" does not touch what was deleted later
  now: string;
  timeZone?: string;
  loadError?: boolean;
}) {
  // Items restored or deleted in this visit: they disappear at once and come back on an error
  const [hidden, setHidden] = React.useState<ReadonlySet<string>>(new Set());
  // Next keeps the route state, so after new data from the server the same item may come back to the trash
  const [itemsFor, setItemsFor] = React.useState(serverItems);
  if (itemsFor !== serverItems) {
    setItemsFor(serverItems);
    setHidden(new Set());
  }
  const [filter, setFilter] = React.useState<TrashFilter>({ module: "all", logEntry: "" });
  const [deleting, setDeleting] = React.useState<TrashItem | null>(null);
  const [emptying, setEmptying] = React.useState(false);
  // The dialog lies above the route, and Next hides the route with its state, so it is closed here when the screen is
  // left
  React.useLayoutEffect(
    () => () => {
      setDeleting(null);
      setEmptying(false);
    },
    [],
  );

  const items = serverItems.filter((i) => !hidden.has(i.id));
  const tabs = trashTabs(items);
  // A module tab without items disappears, so "Wszystkie" comes back
  const activeModule = tabs.some((tab) => tab.module === filter.module) ? filter.module : "all";
  const visible = filterTrash(items, { ...filter, module: activeModule });
  const insideCount = items.reduce((s, i) => s + i.inside, 0);
  const nowMs = Date.parse(now);
  const daysOf = (i: TrashItem) => daysLeft(i.deletedAt, nowMs);
  const formatDate = (iso: string) => new Intl.DateTimeFormat("pl-PL", { day: "2-digit", month: "2-digit", year: "numeric", timeZone }).format(new Date(iso));

  async function run(i: TrashItem, action: Action) {
    setHidden((prev) => new Set(prev).add(i.id));
    const result = await action(i.id).catch(() => null);
    if (result?.ok) return true;
    setHidden((prev) => new Set([...prev].filter((id) => id !== i.id)));
    // The reason from the server, such as a parent in the trash or a taken name
    if (!showLimit(result)) toast.error(result?.message ?? BLAD_ZAPISU);
    return false;
  }

  async function restore(i: TrashItem) {
    const { restore: action, revert } = ACTIONS[i.kind];
    if (!(await run(i, action))) return;
    const logEntry = noteRestore(i.title).catch(() => ({ id: null }));
    toast.success(
      `Przywrócono „${i.title}” do modułu ${TRASH_MODULES[i.module].name}`,
      revert && {
        action: {
          label: "Cofnij",
          onClick: () =>
            void (async () => {
              const result = await revert(i.id).catch(() => null);
              if (!result?.ok) return toast.error(result?.message ?? BLAD_ZAPISU);
              const { id } = await logEntry;
              if (id) await forgetRestore(id).catch(() => undefined);
            })(),
        },
      },
    );
  }

  const header = (
    <ModuleHeader
      title="Kosz"
      webAction={
        <Button
          variant="outline"
          disabled={items.length === 0}
          className="border-black/10 bg-white text-[#b42318] hover:bg-[#fef2f2] hover:text-[#b42318]"
          onClick={() => setEmptying(true)}
        >
          <Trash2 aria-hidden="true" className="size-3.5" />
          Opróżnij kosz
        </Button>
      }
    />
  );
  if (loadError)
    return (
      <>
        {header}
        <p role="alert" className="m-0 px-7 pt-6 text-[13px] text-[#b42318]">
          Nie udało się wczytać kosza. Odśwież stronę.
        </p>
      </>
    );

  const first = items.at(0);
  const most = [...tabs].sort((a, b) => b.count - a.count).at(0);
  const largest = items.reduce<TrashItem | null>((a, i) => (i.inside > (a?.inside ?? 0) ? i : a), null);
  const soon = items.filter((i) => daysOf(i) <= 3).length;

  return (
    <>
      {header}
      <div className="box-border flex w-full flex-col gap-5 px-7 pt-6 pb-10">
        <div>
          <span className="kk">:: 01 · Kosz · 30 dni</span>
          <h2 className="m-0 mt-1.5 font-[family-name:var(--font-dm-sans)] text-[44px] leading-[46px] font-medium tracking-[-.04em]">
            Kosz<span className="text-[#8a8a86]"> / {itemCount(items.length)}</span>
          </h2>
          <p className="m-0 mt-1.5 text-sm leading-5 text-[#52525b]">Usunięte rzeczy znikają na dobre po 30 dniach.</p>
        </div>

        <MoneyReadouts
          label="Kosz w liczbach"
          items={[
            {
              k: "Elementy",
              v: String(items.length),
              u: wordForm(items.length, "element", "elementy", "elementów"),
              note: soon ? `${soon} ${wordForm(soon, "zniknie", "znikną", "zniknie")} w ciągu 3 dni` : "nic nie znika wkrótce",
              sub: "każdy leży tu do 30 dni",
              tip: { rows: [], note: "Wszystko, co usunięto w ostatnich 30 dniach, ze wszystkich modułów i stron." },
            },
            {
              k: "Najbliższy",
              v: first ? String(daysOf(first)) : "—",
              u: first ? wordForm(daysOf(first), "dzień", "dni", "dni") : "",
              bar: first ? (daysOf(first) / DAYS_IN_TRASH) * 100 : undefined,
              barTone: true,
              note: first?.title ?? "nic nie czeka",
              noteTone: first && daysOf(first) <= 3 ? "down" : undefined,
              alarm: first && daysOf(first) <= 3,
              tip: { rows: [], note: "Ten element zniknie pierwszy. Przywróć go, jeśli jeszcze go potrzebujesz." },
            },
            {
              k: "Z modułów",
              v: String(tabs.length),
              u: wordForm(tabs.length, "moduł", "moduły", "modułów"),
              note: most ? `${TRASH_MODULES[most.module].name} ×${most.count}` : "brak",
              sub: most && "najwięcej z jednego",
              tip: {
                rows: tabs.map((tab) => ({ k: TRASH_MODULES[tab.module].name, v: String(tab.count) })),
                note: "Z ilu modułów pochodzą elementy w koszu.",
              },
            },
            {
              k: "Najstarszy",
              v: first ? formatDate(first.deletedAt).slice(0, 5) : "—",
              u: first ? formatDate(first.deletedAt).slice(6) : "",
              note: first?.title ?? "brak",
              sub: first && `${plPlural(DAYS_IN_TRASH - daysOf(first), "dzień", "dni", "dni")} w koszu`,
              tip: { rows: [], note: "Element, który leży w koszu najdłużej." },
            },
            {
              k: "W środku",
              v: String(insideCount),
              u: wordForm(insideCount, "wpis", "wpisy", "wpisów"),
              note: largest?.title ?? "brak wpisów",
              sub: largest ? `najwięcej: ${largest.inside}` : undefined,
              tip: { rows: [], note: "Wiersze, zadania, odhaczenia i notatki zapisane w usuniętych elementach. Znikną razem z nimi." },
            },
            {
              k: "Przywrócone",
              v: String(restored.count),
              u: wordForm(restored.count, "element", "elementy", "elementów"),
              note: restored.last ?? "jeszcze nic",
              sub: restored.last ? "ostatnio przywrócony" : "w tym miesiącu",
              tip: { rows: [], note: "Ile elementów wróciło z kosza w tym miesiącu." },
            },
          ]}
        />

        <section aria-labelledby="trash-list" className="min-w-0 rounded-[12px] border border-black/[.07] bg-white shadow-xs">
          <div className="flex min-h-14 items-center justify-between gap-3 px-6 py-2.5">
            <span id="trash-list" className="kk">
              :: 02 · <b>Elementy</b> · {items.length}
            </span>
            {items.length > 0 && (
              <span className="relative">
                <Search aria-hidden="true" className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
                <Input
                  type="search"
                  aria-label="Szukaj w koszu"
                  placeholder="Szukaj w koszu"
                  value={filter.logEntry}
                  onChange={(e) => setFilter((f) => ({ ...f, logEntry: e.target.value }))}
                  className={cn(INPUT, "h-8 w-[220px] pl-8 font-sans text-[13px]")}
                />
              </span>
            )}
          </div>
          {items.length === 0 ? (
            <div className="flex flex-col items-center gap-1.5 border-t border-black/[.07] px-6 py-14 text-center">
              <span className="kk">:: kosz · pusty</span>
              <b className="font-[family-name:var(--font-dm-sans)] text-lg font-medium">Nic tu nie leży</b>
              <span className="max-w-[430px] text-[13.5px] leading-5 text-[#52525b]">
                Usunięte nawyki, transakcje, zadania i wiersze stron trafią tutaj na 30 dni. Do tego czasu przywrócisz je jednym kliknięciem.
              </span>
            </div>
          ) : (
            <>
              <div className="flex items-center justify-between gap-3 border-t border-black/[.07] px-6 py-2.5">
                <Tabs value={activeModule} onValueChange={(v) => setFilter((f) => ({ ...f, module: v as TrashFilter["module"] }))}>
                  <TabsList aria-label="Moduł" className="h-auto! flex-wrap justify-start gap-0.5 rounded-[9px] bg-[#f0f0f2]">
                    {[{ module: "all" as const, count: items.length }, ...tabs].map((tab) => (
                      <TabsTrigger key={tab.module} value={tab.module} className="h-7 flex-none rounded-[7px] px-2.5 text-[#52525b]">
                        {tab.module === "all" ? "Wszystkie" : TRASH_MODULES[tab.module].name}
                        <span className="text-[11px] text-muted-foreground tabular-nums">{tab.count}</span>
                      </TabsTrigger>
                    ))}
                  </TabsList>
                </Tabs>
                <span className="kk flex-none">
                  sortuj: <b>najszybciej znikające</b>
                </span>
              </div>
              {visible.length === 0 ? (
                <div className="flex items-center justify-center gap-3 border-t border-black/[.07] px-6 py-10 text-[13.5px] text-[#52525b]">
                  {`Nic nie pasuje do „${filter.logEntry.trim()}”.`}
                  <button
                    type="button"
                    className="cursor-pointer border-0 bg-transparent p-0 font-medium text-foreground underline outline-none focus-visible:shadow-focus"
                    onClick={() => setFilter({ module: "all", logEntry: "" })}
                  >
                    Wyczyść filtry
                  </button>
                </div>
              ) : (
                <>
                  <table className="w-full table-fixed border-collapse border-t border-black/[.07] text-sm">
                    <thead>
                      <tr className="[&>th]:h-10 [&>th]:border-b [&>th]:border-black/[.07] [&>th]:bg-[#fafafa] [&>th]:px-3 [&>th]:text-left [&>th]:font-mono [&>th]:text-[11px] [&>th]:font-medium [&>th]:tracking-[.07em] [&>th]:text-muted-foreground [&>th]:uppercase">
                        <th scope="col" className="pl-6!">
                          Nazwa
                        </th>
                        <th scope="col" className="w-[156px]">
                          Moduł
                        </th>
                        <th scope="col" className="w-[120px]">
                          Usunięto
                        </th>
                        <th scope="col" className="w-[220px]">
                          Znika za
                        </th>
                        <th scope="col" className="w-[176px] pr-6!">
                          <span className="sr-only">Akcje</span>
                        </th>
                      </tr>
                    </thead>
                    <tbody className="[&>tr:first-child>td]:border-t-0">
                      {visible.map((i) => {
                        const { name, color, background } = TRASH_MODULES[i.module];
                        const n = daysOf(i);
                        return (
                          <tr key={i.id} className="hover:bg-[#fcfcfb] [&>td]:h-11 [&>td]:border-t [&>td]:border-black/[.07] [&>td]:px-3 [&>td]:py-1">
                            <td className="pl-6!">
                              <div className="flex min-w-0 items-center gap-3">
                                <ItemIcon item={i} />
                                <div className="flex min-w-0 flex-col">
                                  <b className="truncate leading-[18px] font-medium">{i.title}</b>
                                  <span className="truncate text-xs leading-4 text-muted-foreground">{i.detail}</span>
                                </div>
                              </div>
                            </td>
                            <td>
                              <span style={{ color, background }} className="inline-flex h-6 items-center gap-1.5 rounded-[6px] px-2 text-xs font-medium whitespace-nowrap">
                                <i aria-hidden="true" className="size-1.5 rounded-[2px] bg-current" />
                                {name}
                              </span>
                            </td>
                            <td className="font-mono text-[12.5px] text-[#52525b] tabular-nums">{formatDate(i.deletedAt)}</td>
                            <td>
                              <div className="flex items-center gap-2.5">
                                <span aria-hidden="true" className="h-1.5 w-24 flex-none overflow-hidden rounded-full bg-black/[.06]">
                                  <i
                                    className="block h-full rounded-full"
                                    style={{ width: `${(n / DAYS_IN_TRASH) * 100}%`, background: n <= 3 ? "#dc2626" : n <= 10 ? "#d97706" : "#a1a1aa" }}
                                  />
                                </span>
                                <span className={cn("font-mono text-[12.5px] whitespace-nowrap text-[#52525b] tabular-nums", n <= 3 && "font-medium text-[#b42318]")}>
                                  {leftLabel(n)}
                                </span>
                              </div>
                            </td>
                            <td className="pr-6!">
                              <div className="flex items-center justify-end gap-1">
                                <Button variant="outline" className={BTN_S} aria-label={`Przywróć: ${i.title}`} onClick={() => void restore(i)}>
                                  <Undo2 aria-hidden="true" className="size-3.5" />
                                  Przywróć
                                </Button>
                                <Button
                                  variant="ghost"
                                  size="icon-sm"
                                  aria-label={`Usuń na zawsze: ${i.title}`}
                                  title="Usuń na zawsze"
                                  className="text-[#52525b] hover:bg-[#fef2f2] hover:text-[#b42318]"
                                  onClick={() => setDeleting(i)}
                                >
                                  <Trash2 aria-hidden="true" className="size-3.5" />
                                </Button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                  <div className="flex items-center justify-between gap-3 border-t border-black/[.07] px-6 py-3 text-muted-foreground">
                    <span className="font-mono text-[11.5px]">
                      {visible.length === items.length
                        ? `${itemCount(items.length)} · ${plPlural(insideCount, "wpis", "wpisy", "wpisów")} w środku`
                        : `widoczne ${visible.length} z ${items.length}`}
                    </span>
                    <span className="text-[13px]">przywrócony element wraca na swoje miejsce w module</span>
                  </div>
                </>
              )}
            </>
          )}
        </section>
      </div>

      {deleting && (
        <SportDialog
          alert
          kk=":: kosz · usuń na zawsze"
          title="Usunąć na zawsze?"
          description={`„${deleting.title}” zniknie ze wszystkich urządzeń${ACTIONS[deleting.kind].effect ? `, ${ACTIONS[deleting.kind].effect}` : ""}. Tego nie da się cofnąć.`}
          pending={false}
          onClose={() => setDeleting(null)}
          actions={
            <Button
              variant="destructive"
              className="bg-[#b42318] hover:bg-[#912018]"
              onClick={() => {
                const i = deleting;
                setDeleting(null);
                void run(i, ACTIONS[i.kind].remove).then((ok) => ok && toast.success(`Usunięto na zawsze: „${i.title}”`));
              }}
            >
              Usuń na zawsze
            </Button>
          }
        />
      )}
      {emptying && <EmptyDialog items={items} inside={insideCount} before={now} onClose={() => setEmptying(false)} />}
    </>
  );
}

function EmptyDialog({ items, inside, before, onClose }: { items: TrashItem[]; inside: number; before: string; onClose: () => void }) {
  const [typed, setTyped] = React.useState("");
  const [error, setError] = React.useState("");
  const [pending, setPending] = React.useState(false);
  const id = React.useId();
  const matches = matchesWord(typed, "OPRÓŻNIJ");

  async function empty(e?: React.FormEvent) {
    e?.preventDefault();
    if (pending) return;
    if (!matches) return setError("Wpisz dokładnie słowo OPRÓŻNIJ.");
    setPending(true);
    const result = await emptyTrash(before).catch(() => ({ ok: false as const, message: BLAD_ZAPISU }));
    setPending(false);
    if (!result.ok) return setError(result.message);
    toast.success(`Kosz opróżniony: ${itemCount(items.length)} usunięto na zawsze`);
    onClose();
  }

  return (
    <SportDialog
      narrow
      closable={false}
      kk=":: kosz · opróżnij"
      title="Opróżnić kosz?"
      description={`${itemCount(items.length)} zniknie na zawsze${inside ? `, razem z ${inside} ${inside === 1 ? "wpisem" : "wpisami"} w środku` : ""}. Tego nie da się cofnąć.`}
      pending={pending}
      onClose={onClose}
      actions={
        <Button variant="destructive" className="bg-[#b42318] hover:bg-[#912018]" disabled={!matches || pending} onClick={() => void empty()}>
          Opróżnij kosz
        </Button>
      }
    >
      <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
        {items.slice(0, 3).map((i) => (
          <li key={i.id} className="flex min-w-0 items-center gap-2.5 text-[13px]">
            <ItemIcon item={i} className="size-6" />
            <span className="min-w-0 flex-1 truncate font-medium">{i.title}</span>
            <span className="text-xs text-muted-foreground">{TRASH_MODULES[i.module].name}</span>
          </li>
        ))}
      </ul>
      {items.length > 3 && <span className="text-xs text-muted-foreground">i jeszcze {itemCount(items.length - 3)}</span>}
      <form className={cn(FLD, "mt-1")} onSubmit={(e) => void empty(e)}>
        <label htmlFor={id} className={LBL}>
          Wpisz OPRÓŻNIJ, żeby potwierdzić
        </label>
        <Input
          id={id}
          autoComplete="off"
          value={typed}
          aria-invalid={error !== "" || undefined}
          aria-describedby={error ? `${id}-b` : undefined}
          onChange={(e) => {
            setTyped(e.target.value);
            setError("");
          }}
          className={cn(INPUT, "w-full")}
        />
        {error && (
          <p id={`${id}-b`} role="alert" className={FERR}>
            {error}
          </p>
        )}
      </form>
    </SportDialog>
  );
}
