"use client";

// Kosz (CMTrash): sześć liczb, zakładki modułów, szukanie i tabela od najszybciej znikających.
// „Przywróć” od razu i z „Cofnij”, „Usuń na zawsze” po pytaniu, opróżnienie po wpisaniu OPRÓŻNIJ.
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
import { FERR, FLD, LBL, POLE, SportDialog } from "@/features/sport/sport-dialog";
import { deleteBookingForever, deletePointForever, deleteTripForever, restoreBooking, restorePoint, restoreTrip } from "@/features/travel/actions";
import { cn } from "@/lib/utils";
import { BTN_S } from "./section";
import { deleteTransactionForever, deleteTrashItem, emptyTrash, forgetRestore, noteRestore, restoreTrashItem, trashBlock } from "./trash-actions";
import { daysLeft, DNI_W_KOSZU, filterTrash, leftLabel, TRASH_MODULES, trashTabs, type TrashFilter, type TrashItem, type TrashKind } from "./trash-model";

type Wynik = { ok: boolean; message?: string };
type Akcja = (id: string) => Promise<Wynik>;

// cofnij: ponowne usunięcie zaraz po przywróceniu (30 dni liczy się wtedy od nowa). Bez niego, gdy samo usunięcie w module
// pyta o coś jeszcze (wyjazd: zapłaty, projekt: bloki). skutek: ciąg dalszy zdania „… zniknie ze wszystkich urządzeń”.
const AKCJE: Record<TrashKind, { Ikona: LucideIcon; przywroc: Akcja; cofnij?: Akcja; usun: Akcja; skutek: string }> = {
  page: {
    Ikona: FileText,
    przywroc: (id) => restorePage(id, true),
    cofnij: deletePage,
    usun: deletePageForever,
    skutek: "razem z podstronami, bazami danych i ich wierszami",
  },
  database: { Ikona: Database, przywroc: restoreDatabase, usun: deleteDatabaseForever, skutek: "razem ze wszystkimi wierszami i ich treścią" },
  row: { Ikona: Rows3, przywroc: (id) => restoreRow(id), cofnij: (id) => deleteRow(id), usun: deleteRowForever, skutek: "razem z podwierszami i treścią" },
  password: { Ikona: KeyRound, przywroc: (id) => restoreRow(id), cofnij: (id) => deleteRow(id), usun: deleteRowForever, skutek: "razem z hasłem i notatką" },
  subscription: { Ikona: Repeat, przywroc: (id) => restoreRow(id), cofnij: (id) => deleteRow(id), usun: deleteRowForever, skutek: "a zapisane płatności zostaną" },
  book: { Ikona: BookOpen, przywroc: restoreBook, cofnij: deleteBook, usun: deleteBookForever, skutek: "" },
  course: {
    Ikona: GraduationCap,
    przywroc: restoreCourse,
    cofnij: (id) => changeCourse(id, { kind: "delete" }),
    usun: deleteCourseForever,
    skutek: "razem z lekcjami i terminami, a czas nauki zostanie",
  },
  project: { Ikona: Folder, przywroc: restoreProject, usun: deleteProjectForever, skutek: "razem z kamieniami, zadaniami i dziennikiem, a jego bloki zostaną w Kalendarzu" },
  task: { Ikona: SquareCheck, przywroc: restoreTask, cofnij: deleteTask, usun: deleteTaskForever, skutek: "" },
  trip: {
    Ikona: Plane,
    przywroc: restoreTrip,
    usun: deleteTripForever,
    skutek: "razem z planem dni, rezerwacjami i listą do spakowania. Zapłaty, które zostały w Pieniądzach, zostaną",
  },
  point: { Ikona: MapPin, przywroc: restorePoint, usun: deletePointForever, skutek: "" },
  booking: { Ikona: Ticket, przywroc: restoreBooking, usun: deleteBookingForever, skutek: "razem z kodem" },
  recipe: { Ikona: Utensils, przywroc: restoreRecipe, cofnij: deleteRecipe, usun: deleteRecipeForever, skutek: "a zjedzone posiłki zostaną" },
  product: { Ikona: Wheat, przywroc: restoreProduct, cofnij: deleteProduct, usun: deleteProductForever, skutek: "a zjedzone posiłki zostaną" },
  habit: { Ikona: ListChecks, przywroc: restoreTrashItem, cofnij: deleteHabit, usun: deleteTrashItem, skutek: "razem z odhaczeniami i notatkami" },
  block: { Ikona: CalendarDays, przywroc: restoreTrashItem, cofnij: trashBlock, usun: deleteTrashItem, skutek: "razem z zadaniami" },
  transaction: {
    Ikona: CreditCard,
    przywroc: (id) => restoreTransactions([id]),
    cofnij: (id) => deleteTransactions([id]),
    usun: deleteTransactionForever,
    skutek: "",
  },
};

const elementy = (n: number) => plPlural(n, "element", "elementy", "elementów");
// Samo słowo w dobrej formie, bo liczba stoi obok większym pismem
const slowo = (n: number, jeden: string, kilka: string, wiele: string) => plPlural(n, jeden, kilka, wiele).replace(/^\S+\s/, "");

function Ikona({ item, className }: { item: TrashItem; className?: string }) {
  const { color, background } = TRASH_MODULES[item.module];
  const I = AKCJE[item.kind].Ikona;
  return (
    <span aria-hidden="true" style={{ color, background }} className={cn("grid size-7 flex-none place-items-center rounded-[6px]", className)}>
      <I className="size-3.5" />
    </span>
  );
}

export function TrashView({
  items: zSerwera,
  restored,
  now,
  timeZone = "Europe/Warsaw",
  loadError = false,
}: {
  items: TrashItem[];
  // Przywrócone w tym miesiącu: ile i co ostatnio
  restored: { count: number; last: string | null };
  // Chwila wczytania (ISO): od niej liczą się dni, a „Opróżnij kosz” nie rusza tego, co usunięto później
  now: string;
  timeZone?: string;
  loadError?: boolean;
}) {
  // Pozycje przywrócone albo usunięte w tej wizycie: znikają od razu, przy błędzie wracają
  const [zdjete, setZdjete] = React.useState<ReadonlySet<string>>(new Set());
  // Next zachowuje stan trasy, więc po nowych danych z serwera ta sama pozycja może wrócić do Kosza
  const [dla, setDla] = React.useState(zSerwera);
  if (dla !== zSerwera) {
    setDla(zSerwera);
    setZdjete(new Set());
  }
  const [filtr, setFiltr] = React.useState<TrashFilter>({ module: "all", query: "" });
  const [usuwana, setUsuwana] = React.useState<TrashItem | null>(null);
  const [oproznianie, setOproznianie] = React.useState(false);
  // Okno leży nad trasą, a Next chowa trasę razem ze stanem, więc przy wyjściu zamykamy je sami
  React.useLayoutEffect(
    () => () => {
      setUsuwana(null);
      setOproznianie(false);
    },
    [],
  );

  const items = zSerwera.filter((i) => !zdjete.has(i.id));
  const zakladki = trashTabs(items);
  // Zakładka modułu bez pozycji znika, więc wraca „Wszystkie”
  const modul = zakladki.some((z) => z.module === filtr.module) ? filtr.module : "all";
  const widoczne = filterTrash(items, { ...filtr, module: modul });
  const wSrodku = items.reduce((s, i) => s + i.inside, 0);
  const teraz = Date.parse(now);
  const dni = (i: TrashItem) => daysLeft(i.deletedAt, teraz);
  const data = (iso: string) => new Intl.DateTimeFormat("pl-PL", { day: "2-digit", month: "2-digit", year: "numeric", timeZone }).format(new Date(iso));

  async function wykonaj(i: TrashItem, akcja: Akcja) {
    setZdjete((z) => new Set(z).add(i.id));
    const w = await akcja(i.id).catch(() => null);
    if (w?.ok) return true;
    setZdjete((z) => new Set([...z].filter((id) => id !== i.id)));
    // Powód z serwera, np. nadrzędny w Koszu albo zajęta nazwa
    if (!showLimit(w)) toast.error(w?.message ?? BLAD_ZAPISU);
    return false;
  }

  async function przywroc(i: TrashItem) {
    const { przywroc: akcja, cofnij } = AKCJE[i.kind];
    if (!(await wykonaj(i, akcja))) return;
    const wpis = noteRestore(i.title).catch(() => ({ id: null }));
    toast.success(
      `Przywrócono „${i.title}” do modułu ${TRASH_MODULES[i.module].name}`,
      cofnij && {
        action: {
          label: "Cofnij",
          onClick: () =>
            void (async () => {
              const w = await cofnij(i.id).catch(() => null);
              if (!w?.ok) return toast.error(w?.message ?? BLAD_ZAPISU);
              const { id } = await wpis;
              if (id) await forgetRestore(id).catch(() => undefined);
            })(),
        },
      },
    );
  }

  const naglowek = (
    <ModuleHeader
      title="Kosz"
      webAction={
        <Button
          variant="outline"
          disabled={items.length === 0}
          className="border-black/10 bg-white text-[#b42318] hover:bg-[#fef2f2] hover:text-[#b42318]"
          onClick={() => setOproznianie(true)}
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
        {naglowek}
        <p role="alert" className="m-0 px-7 pt-6 text-[13px] text-[#b42318]">
          Nie udało się wczytać kosza. Odśwież stronę.
        </p>
      </>
    );

  const pierwszy = items.at(0);
  const najwiecej = [...zakladki].sort((a, b) => b.count - a.count).at(0);
  const najwiekszy = items.reduce<TrashItem | null>((a, i) => (i.inside > (a?.inside ?? 0) ? i : a), null);
  const wkrotce = items.filter((i) => dni(i) <= 3).length;

  return (
    <>
      {naglowek}
      <div className="box-border flex w-full flex-col gap-5 px-7 pt-6 pb-10">
        <div>
          <span className="kk">:: 01 · Kosz · 30 dni</span>
          <h2 className="m-0 mt-1.5 font-[family-name:var(--font-dm-sans)] text-[44px] leading-[46px] font-medium tracking-[-.04em]">
            Kosz<span className="text-[#8a8a86]"> / {elementy(items.length)}</span>
          </h2>
          <p className="m-0 mt-1.5 text-sm leading-5 text-[#52525b]">Usunięte rzeczy znikają na dobre po 30 dniach.</p>
        </div>

        <MoneyReadouts
          label="Kosz w liczbach"
          items={[
            {
              k: "Elementy",
              v: String(items.length),
              u: slowo(items.length, "element", "elementy", "elementów"),
              note: wkrotce ? `${wkrotce} ${slowo(wkrotce, "zniknie", "znikną", "zniknie")} w ciągu 3 dni` : "nic nie znika wkrótce",
              sub: "każdy leży tu do 30 dni",
              tip: { rows: [], note: "Wszystko, co usunięto w ostatnich 30 dniach, ze wszystkich modułów i stron." },
            },
            {
              k: "Najbliższy",
              v: pierwszy ? String(dni(pierwszy)) : "—",
              u: pierwszy ? slowo(dni(pierwszy), "dzień", "dni", "dni") : "",
              bar: pierwszy ? (dni(pierwszy) / DNI_W_KOSZU) * 100 : undefined,
              barTone: true,
              note: pierwszy?.title ?? "nic nie czeka",
              noteTone: pierwszy && dni(pierwszy) <= 3 ? "down" : undefined,
              alarm: pierwszy && dni(pierwszy) <= 3,
              tip: { rows: [], note: "Ten element zniknie pierwszy. Przywróć go, jeśli jeszcze go potrzebujesz." },
            },
            {
              k: "Z modułów",
              v: String(zakladki.length),
              u: slowo(zakladki.length, "moduł", "moduły", "modułów"),
              note: najwiecej ? `${TRASH_MODULES[najwiecej.module].name} ×${najwiecej.count}` : "brak",
              sub: najwiecej && "najwięcej z jednego",
              tip: {
                rows: zakladki.map((z) => ({ k: TRASH_MODULES[z.module].name, v: String(z.count) })),
                note: "Z ilu modułów pochodzą elementy w koszu.",
              },
            },
            {
              k: "Najstarszy",
              v: pierwszy ? data(pierwszy.deletedAt).slice(0, 5) : "—",
              u: pierwszy ? data(pierwszy.deletedAt).slice(6) : "",
              note: pierwszy?.title ?? "brak",
              sub: pierwszy && `${plPlural(DNI_W_KOSZU - dni(pierwszy), "dzień", "dni", "dni")} w koszu`,
              tip: { rows: [], note: "Element, który leży w koszu najdłużej." },
            },
            {
              k: "W środku",
              v: String(wSrodku),
              u: slowo(wSrodku, "wpis", "wpisy", "wpisów"),
              note: najwiekszy?.title ?? "brak wpisów",
              sub: najwiekszy ? `najwięcej: ${najwiekszy.inside}` : undefined,
              tip: { rows: [], note: "Wiersze, zadania, odhaczenia i notatki zapisane w usuniętych elementach. Znikną razem z nimi." },
            },
            {
              k: "Przywrócone",
              v: String(restored.count),
              u: slowo(restored.count, "element", "elementy", "elementów"),
              note: restored.last ?? "jeszcze nic",
              sub: restored.last ? "ostatnio przywrócony" : "w tym miesiącu",
              tip: { rows: [], note: "Ile elementów wróciło z kosza w tym miesiącu." },
            },
          ]}
        />

        <section aria-labelledby="kosz-lista" className="min-w-0 rounded-[12px] border border-black/[.07] bg-white shadow-xs">
          <div className="flex min-h-14 items-center justify-between gap-3 px-6 py-2.5">
            <span id="kosz-lista" className="kk">
              :: 02 · <b>Elementy</b> · {items.length}
            </span>
            {items.length > 0 && (
              <span className="relative">
                <Search aria-hidden="true" className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
                <Input
                  type="search"
                  aria-label="Szukaj w koszu"
                  placeholder="Szukaj w koszu"
                  value={filtr.query}
                  onChange={(e) => setFiltr((f) => ({ ...f, query: e.target.value }))}
                  className={cn(POLE, "h-8 w-[220px] pl-8 font-sans text-[13px]")}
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
                <Tabs value={modul} onValueChange={(v) => setFiltr((f) => ({ ...f, module: v as TrashFilter["module"] }))}>
                  <TabsList aria-label="Moduł" className="h-auto! flex-wrap justify-start gap-0.5 rounded-[9px] bg-[#f0f0f2]">
                    {[{ module: "all" as const, count: items.length }, ...zakladki].map((z) => (
                      <TabsTrigger key={z.module} value={z.module} className="h-7 flex-none rounded-[7px] px-2.5 text-[#52525b]">
                        {z.module === "all" ? "Wszystkie" : TRASH_MODULES[z.module].name}
                        <span className="text-[11px] text-muted-foreground tabular-nums">{z.count}</span>
                      </TabsTrigger>
                    ))}
                  </TabsList>
                </Tabs>
                <span className="kk flex-none">
                  sortuj: <b>najszybciej znikające</b>
                </span>
              </div>
              {widoczne.length === 0 ? (
                <div className="flex items-center justify-center gap-3 border-t border-black/[.07] px-6 py-10 text-[13.5px] text-[#52525b]">
                  {`Nic nie pasuje do „${filtr.query.trim()}”.`}
                  <button
                    type="button"
                    className="cursor-pointer border-0 bg-transparent p-0 font-medium text-foreground underline outline-none focus-visible:shadow-focus"
                    onClick={() => setFiltr({ module: "all", query: "" })}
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
                      {widoczne.map((i) => {
                        const { name, color, background } = TRASH_MODULES[i.module];
                        const n = dni(i);
                        return (
                          <tr key={i.id} className="hover:bg-[#fcfcfb] [&>td]:h-11 [&>td]:border-t [&>td]:border-black/[.07] [&>td]:px-3 [&>td]:py-1">
                            <td className="pl-6!">
                              <div className="flex min-w-0 items-center gap-3">
                                <Ikona item={i} />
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
                            <td className="font-mono text-[12.5px] text-[#52525b] tabular-nums">{data(i.deletedAt)}</td>
                            <td>
                              <div className="flex items-center gap-2.5">
                                <span aria-hidden="true" className="h-1.5 w-24 flex-none overflow-hidden rounded-full bg-black/[.06]">
                                  <i
                                    className="block h-full rounded-full"
                                    style={{ width: `${(n / DNI_W_KOSZU) * 100}%`, background: n <= 3 ? "#dc2626" : n <= 10 ? "#d97706" : "#a1a1aa" }}
                                  />
                                </span>
                                <span className={cn("font-mono text-[12.5px] whitespace-nowrap text-[#52525b] tabular-nums", n <= 3 && "font-medium text-[#b42318]")}>
                                  {leftLabel(n)}
                                </span>
                              </div>
                            </td>
                            <td className="pr-6!">
                              <div className="flex items-center justify-end gap-1">
                                <Button variant="outline" className={BTN_S} aria-label={`Przywróć: ${i.title}`} onClick={() => void przywroc(i)}>
                                  <Undo2 aria-hidden="true" className="size-3.5" />
                                  Przywróć
                                </Button>
                                <Button
                                  variant="ghost"
                                  size="icon-sm"
                                  aria-label={`Usuń na zawsze: ${i.title}`}
                                  title="Usuń na zawsze"
                                  className="text-[#52525b] hover:bg-[#fef2f2] hover:text-[#b42318]"
                                  onClick={() => setUsuwana(i)}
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
                      {widoczne.length === items.length
                        ? `${elementy(items.length)} · ${plPlural(wSrodku, "wpis", "wpisy", "wpisów")} w środku`
                        : `widoczne ${widoczne.length} z ${items.length}`}
                    </span>
                    <span className="text-[13px]">przywrócony element wraca na swoje miejsce w module</span>
                  </div>
                </>
              )}
            </>
          )}
        </section>
      </div>

      {usuwana && (
        <SportDialog
          alert
          kk=":: kosz · usuń na zawsze"
          title="Usunąć na zawsze?"
          description={`„${usuwana.title}” zniknie ze wszystkich urządzeń${AKCJE[usuwana.kind].skutek ? `, ${AKCJE[usuwana.kind].skutek}` : ""}. Tego nie da się cofnąć.`}
          pending={false}
          onClose={() => setUsuwana(null)}
          actions={
            <Button
              variant="destructive"
              className="bg-[#b42318] hover:bg-[#912018]"
              onClick={() => {
                const i = usuwana;
                setUsuwana(null);
                void wykonaj(i, AKCJE[i.kind].usun).then((ok) => ok && toast.success(`Usunięto na zawsze: „${i.title}”`));
              }}
            >
              Usuń na zawsze
            </Button>
          }
        />
      )}
      {oproznianie && <EmptyDialog items={items} inside={wSrodku} before={now} onClose={() => setOproznianie(false)} />}
    </>
  );
}

function EmptyDialog({ items, inside, before, onClose }: { items: TrashItem[]; inside: number; before: string; onClose: () => void }) {
  const [wpisane, setWpisane] = React.useState("");
  const [blad, setBlad] = React.useState("");
  const [pending, setPending] = React.useState(false);
  const id = React.useId();
  const zgodne = matchesWord(wpisane, "OPRÓŻNIJ");

  async function oproznij(e?: React.FormEvent) {
    e?.preventDefault();
    if (pending) return;
    if (!zgodne) return setBlad("Wpisz dokładnie słowo OPRÓŻNIJ.");
    setPending(true);
    const w = await emptyTrash(before).catch(() => ({ ok: false as const, message: BLAD_ZAPISU }));
    setPending(false);
    if (!w.ok) return setBlad(w.message);
    toast.success(`Kosz opróżniony: ${elementy(items.length)} usunięto na zawsze`);
    onClose();
  }

  return (
    <SportDialog
      narrow
      closable={false}
      kk=":: kosz · opróżnij"
      title="Opróżnić kosz?"
      description={`${elementy(items.length)} zniknie na zawsze${inside ? `, razem z ${inside} ${inside === 1 ? "wpisem" : "wpisami"} w środku` : ""}. Tego nie da się cofnąć.`}
      pending={pending}
      onClose={onClose}
      actions={
        <Button variant="destructive" className="bg-[#b42318] hover:bg-[#912018]" disabled={!zgodne || pending} onClick={() => void oproznij()}>
          Opróżnij kosz
        </Button>
      }
    >
      <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
        {items.slice(0, 3).map((i) => (
          <li key={i.id} className="flex min-w-0 items-center gap-2.5 text-[13px]">
            <Ikona item={i} className="size-6" />
            <span className="min-w-0 flex-1 truncate font-medium">{i.title}</span>
            <span className="text-xs text-muted-foreground">{TRASH_MODULES[i.module].name}</span>
          </li>
        ))}
      </ul>
      {items.length > 3 && <span className="text-xs text-muted-foreground">i jeszcze {elementy(items.length - 3)}</span>}
      <form className={cn(FLD, "mt-1")} onSubmit={(e) => void oproznij(e)}>
        <label htmlFor={id} className={LBL}>
          Wpisz OPRÓŻNIJ, żeby potwierdzić
        </label>
        <Input
          id={id}
          autoComplete="off"
          value={wpisane}
          aria-invalid={blad !== "" || undefined}
          aria-describedby={blad ? `${id}-b` : undefined}
          onChange={(e) => {
            setWpisane(e.target.value);
            setBlad("");
          }}
          className={cn(POLE, "w-full")}
        />
        {blad && (
          <p id={`${id}-b`} role="alert" className={FERR}>
            {blad}
          </p>
        )}
      </form>
    </SportDialog>
  );
}
