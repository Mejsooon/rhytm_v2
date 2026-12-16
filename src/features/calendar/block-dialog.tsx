"use client";

// Okno bloku (web) wg CMCalendar open="newblock": shadcn Dialog z nagłówkiem, przewijaną treścią i stopką.
// Jedno okno na tworzenie i edycję (Kalendarz i Dziś). Kroki: formularz -> zakres (edycja bloku cyklicznego);
// „+ Nowa” otwiera zagnieżdżone okno kategorii nad formularzem. Stan formularza zostaje w tym komponencie,
// więc po powrocie z innego okna pola są nietknięte.
import { useEffect, useRef, useState } from "react";
import { CalendarIcon, ChartLineIcon, ChevronDownIcon } from "lucide-react";
import { Dialog as DialogPrimitive, Popover as PopoverPrimitive } from "radix-ui";
import { toast } from "sonner";

import { DatePicker, TimePicker } from "@/components/controls";
import type { IsoDate } from "@/components/controls/calendar-math";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent } from "@/components/ui/popover";
import { Select, SelectContent, SelectItem, SelectTrigger } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { setBlockTasks, undoBlockTasks, type BlockTasksUndo } from "@/features/projects/block-tasks";
import type { NewCategory } from "@/features/categories/category-dialog";
import type { ProjectOption } from "@/features/projects/load-projects";
import type { StartInsight } from "@/features/today/insight-model";
import type { ActionResult } from "@/lib/action-result";
import { formatClockTime } from "@/lib/time/timezones";
import { cn } from "@/lib/utils";
import { changeOccurrence, createBlock } from "./actions";
import { loadBlockInsight } from "./insight-actions";
import type { BlockProject, CalendarData, CategoryRow } from "./load-calendar";
import { NewCategoryDialog } from "./new-category-dialog";
import type { Recurrence } from "./occurrences";
import { LISTA, OPCJA, POLE_LISTY, ProjectField } from "./project-field";
import { ProjectTaskField, useTaskOptions, zadan } from "./project-task-list";
import { describeRecurrence, repeatsText } from "./recurrence-text";
import { ScopeDialog } from "./scope-dialog";
import {
  ZMIANA_DNIA_NIE_DLA_NASTEPNYCH,
  ZMIANA_DNIA_TYLKO_TYGODNIOWA,
  type BlockPatch,
  type Scope,
} from "./scope";
import { normalizeSeriesStart } from "./series-start";
import { addDays, weekdayOf } from "./view-range";

export type BlockDialogInitial = {
  title: string;
  categoryId: string | null;
  date: IsoDate;
  startMin: number;
  durationMin: number;
  recurrence: Recurrence | null;
  note: string;
  remind: boolean;
  // Projekt, z którym okno się otwiera: obecny projekt bloku albo projekt z „Zaplanuj blok”
  project?: BlockProject | null;
  // Tylko edycja: blok i ORYGINALNA data wystąpienia (blok mógł zostać przesunięty)
  blockId?: string;
  occurrenceDate?: IsoDate;
  // Edycja serii: czy to pierwsze wystąpienie (tylko wtedy „To i następne” może zmienić dzień)
  firstOccurrence?: boolean;
};

type Powtarzanie = "none" | "daily" | "weekdays" | "weekly" | "custom";

const OPCJE_POWTARZANIA: { value: Powtarzanie; label: string }[] = [
  { value: "none", label: "Nie powtarza się" },
  { value: "daily", label: "Codziennie" },
  { value: "weekdays", label: "W dni robocze" },
  { value: "weekly", label: "Co tydzień" },
  { value: "custom", label: "W wybrane dni" },
];
const DNI = ["Pn", "Wt", "Śr", "Cz", "Pt", "Sb", "Nd"];
const DNI_PELNE = ["Poniedziałek", "Wtorek", "Środa", "Czwartek", "Piątek", "Sobota", "Niedziela"];
// Skróty dnia i miesiąca jak dayTxt z makiety („czw. 19 lis”)
const DNI_KROTKO = ["pon.", "wt.", "śr.", "czw.", "pt.", "sob.", "niedz."];
const MIESIACE = ["sty", "lut", "mar", "kwi", "maj", "cze", "lip", "sie", "wrz", "paź", "lis", "gru"];

// Klasy z CMCalendar: .lbl, .chipb, .wdb, .bd-mb, .sel-t.pk, .btn
const LBL = "block font-mono text-[11px] font-normal tracking-[.07em] text-muted-foreground uppercase";
const CHIP =
  "h-[30px] gap-1.5 rounded-[6px] border border-black/10 bg-white px-2.5 text-[13px] font-medium text-[#3f3f46] shadow-xs hover:bg-[#f4f4f5] hover:text-[#3f3f46] focus-visible:ring-0 focus-visible:shadow-focus";
const WD =
  "h-10 w-full min-w-0 rounded-[6px] p-0 text-[13px] font-medium text-[#52525b] transition-colors hover:bg-white hover:text-[#18181b] focus-visible:ring-0 focus-visible:shadow-focus data-[state=on]:bg-[#3f7350] data-[state=on]:font-semibold data-[state=on]:text-white data-[state=on]:shadow-[0_1px_2px_rgba(16,24,40,.15)]";
const PK =
  "h-9 rounded-[6px] border-black/10 px-2.5 text-[13px] font-semibold shadow-none hover:border-[#c4c4cc] aria-expanded:border-[#3f7350] aria-expanded:shadow-[0_0_0_3px_rgba(63,115,80,.15)]";
const BLAD = "border-[#d92d20] shadow-[0_0_0_3px_rgba(217,45,32,.12)]";
const BTN = "h-9 rounded-[6px] border-black/10 bg-white px-4 shadow-xs hover:bg-[#f4f4f5] hover:text-foreground";
const BTN_P = "h-9 rounded-[6px] px-4 hover:bg-[#27272a]";

function naGodzine(minuty: number): string {
  return `${String(Math.floor(minuty / 60)).padStart(2, "0")}:${String(minuty % 60).padStart(2, "0")}`;
}
function zGodziny(wartosc: string): number {
  const [h, m] = wartosc.split(":").map(Number);
  return h * 60 + m;
}

export function BlockDialog({
  mode,
  initial,
  categories,
  projects,
  projectCategoryId = null,
  clock,
  weekStart,
  today,
  onCategoryCreated,
  onSaved,
  onCancel,
  onUndone,
}: {
  mode: "create" | "edit";
  initial: BlockDialogInitial;
  categories: CategoryRow[];
  // Projekty w toku i planowane
  projects: CalendarData["projects"];
  // Zapamiętana kategoria projektów; null = ta o nazwie „Projekty”
  projectCategoryId?: string | null;
  clock: "24" | "12";
  weekStart: "mon" | "sun";
  today: IsoDate;
  // Nowa kategoria z okna „+ Nowa” — rodzic dopisuje ją do danych kalendarza
  onCategoryCreated?: (category: NewCategory) => void;
  onSaved: () => void;
  onCancel: () => void;
  // „Cofnij” w toaście cofnął dodanie albo edycję bloku: rodzic odświeża dane
  onUndone?: () => void;
}) {
  const [krok, setKrok] = useState<"formularz" | "zakres">("formularz");
  const [kategoriaOtwarta, setKategoriaOtwarta] = useState(false);
  const [dzienOtwarty, setDzienOtwarty] = useState(false);
  const [title, setTitle] = useState(initial.title);
  const [categoryId, setCategoryId] = useState(initial.categoryId);
  const [wybranyProjekt, setProjekt] = useState<ProjectOption | null>(initial.project ?? null);
  const [date, setDate] = useState(initial.date);
  const [startMin, setStartMin] = useState(initial.startMin);
  const [endMin, setEndMin] = useState(initial.startMin + initial.durationMin);
  const [note, setNote] = useState(initial.note);
  const [remind, setRemind] = useState(initial.remind);
  // „Więcej opcji”: rozwinięte od razu przy bloku z notatką. Przypomnienie jest włączone domyślnie, więc samo nie rozwija
  const [wiecej, setWiecej] = useState(initial.note !== "");
  const [dodane, setDodane] = useState<NewCategory[]>([]);
  const [pending, setPending] = useState(false);
  const [blad, setBlad] = useState("");
  // Błąd pustego tytułu pokazujemy dopiero po próbie zapisu (jak w makiecie)
  const [probaZapisu, setProbaZapisu] = useState(false);
  // Blokada podwójnego zapisu (dwa szybkie kliknięcia, zanim stan pending się odświeży)
  const zapisuje = useRef(false);
  // Wniosek z 4 tygodni do ostrzeżenia o porze; błąd wczytania = brak ostrzeżenia
  const [wniosek, setWniosek] = useState<StartInsight | null>(null);
  useEffect(() => {
    let aktywne = true;
    loadBlockInsight()
      .then((w) => {
        if (aktywne && w.ok) setWniosek(w.insight);
      })
      .catch(() => {});
    return () => {
      aktywne = false;
    };
  }, []);

  // Powtarzanie: wybór, dni „Wybranych dni” i data końca
  const powtarzanie0: Powtarzanie = initial.recurrence?.freq ?? "none";
  const dni0 = initial.recurrence?.byWeekday ?? [weekdayOf(initial.date)];
  const until0 = initial.recurrence?.until ?? null;
  const [rep, setRep] = useState<Powtarzanie>(powtarzanie0);
  const [dni, setDni] = useState<number[]>(dni0);
  const [until, setUntil] = useState<IsoDate | null>(until0);

  const durationMin = endMin - startMin;
  const recurrence: Recurrence | null =
    rep === "none"
      ? null
      : {
          freq: rep,
          ...(rep === "custom"
            ? { byWeekday: [...dni].sort((a, b) => a - b) }
            : {}),
          ...(until ? { until } : {}),
        };

  // Kategorie do wyboru: bez systemowych, plus dopiero co dodane
  const wybor = [
    ...categories
      .filter((k) => !k.is_system)
      .map((k) => ({ id: k.id, name: k.name, color: k.color })),
    ...dodane.filter((d) => !categories.some((k) => k.id === d.id)),
  ];

  // Obecny projekt bloku zostaje do wyboru, także wstrzymany albo zakończony
  const projekty: ProjectOption[] =
    initial.project && !projects.some((p) => p.id === initial.project?.id) ? [...projects, initial.project] : projects;
  // Pole „Projekt” tylko przy kategorii projektów. Dawny blok z projektem w innej kategorii też je pokazuje, dopóki
  // kategoria się nie zmieni, żeby zwykła edycja nie odpięła projektu; zmiana kategorii na inną odpina go przy zapisie
  // Bez takiej kategorii pole jest zawsze, inaczej nie byłoby jak przypiąć projektu.
  const kategoriaProjektow = (wybor.find((k) => k.id === projectCategoryId) ?? wybor.find((k) => k.name.trim().toLowerCase() === "projekty"))?.id;
  const zProjektem =
    projekty.length > 0 &&
    (kategoriaProjektow === undefined || categoryId === kategoriaProjektow || (Boolean(initial.project) && categoryId === initial.categoryId));
  const projekt = zProjektem ? wybranyProjekt : null;
  const zmienionyProjekt = projekt?.id !== initial.project?.id;

  // Zadania z projektu: null = wybór nietknięty, czyli zadania, które ten termin już ma
  const opcjeZadan = useTaskOptions(
    projekt?.id ?? null,
    initial.blockId ? { blockId: initial.blockId, date: initial.occurrenceDate ?? initial.date } : null,
  );
  const [wybraneZadania, setWybraneZadania] = useState<{ projekt: string; ids: string[] } | null>(null);
  const przypiete = opcjeZadan?.ok ? opcjeZadan.pinned : [];
  const zadania = projekt && wybraneZadania?.projekt === projekt.id ? wybraneZadania.ids : przypiete;
  const zmienioneZadania = opcjeZadan?.ok === true && (zadania.length !== przypiete.length || zadania.some((id) => !przypiete.includes(id)));
  // Miniony blok pamięta swoje zadania, więc listy już nie zmienia
  const poBloku = opcjeZadan?.ok === true && (date < opcjeZadan.today || (date === opcjeZadan.today && endMin <= opcjeZadan.nowMin));

  // „czw. 19 lis” (rok tylko, gdy inny niż dzisiejszy)
  function dzienTekst(d: IsoDate): string {
    const rok = d.slice(0, 4) === today.slice(0, 4) ? "" : ` ${d.slice(0, 4)}`;
    return `${DNI_KROTKO[weekdayOf(d) - 1]} ${Number(d.slice(8))} ${MIESIACE[Number(d.slice(5, 7)) - 1]}${rok}`;
  }
  const godz = (min: number) => formatClockTime(Math.floor(min / 60), min % 60, clock);
  const h = Math.floor(durationMin / 60);
  const m = durationMin % 60;
  const dlugosc = durationMin <= 0 ? "" : `${h ? `${h} h` : ""}${h && m ? " " : ""}${m ? `${m} min` : ""}`;

  const bladTytulu = probaZapisu && title.trim() === "";
  const bladCzasu = durationMin < 15;
  // Ostrzeżenie o porze (CMCalendar hintOn/hintFix), liczone na żywo z godziny startu
  const best = wniosek?.ready && !bladCzasu ? wniosek.best : null;
  const pora: "warn" | "good" | null = !best
    ? null
    : startMin >= 1080 && wniosek?.evening && wniosek.evening.rate < best.rate
      ? "warn"
      : startMin >= best.from * 60 && startMin < best.to * 60
        ? "good"
        : null;
  let bladPol = "";
  if (durationMin <= 0) bladPol = "Godzina „Do” musi być później niż „Od”.";
  else if (bladCzasu) bladPol = "Koniec musi być co najmniej 15 minut po początku.";
  else if (until && until < date)
    bladPol = "Koniec powtarzania nie może być przed początkiem.";
  const mozeZapisac =
    title.trim() !== "" &&
    bladPol === "" &&
    !(rep === "custom" && dni.length === 0) &&
    !pending;

  // Edycja bloku cyklicznego: które pola zmieniono (wyjątek „tylko to wystąpienie” nie przechowuje
  // kategorii, projektu, notatki, przypomnienia ani powtarzania)
  const cykliczny = initial.recurrence !== null;
  const zmienionePowtarzanie =
    rep !== powtarzanie0 ||
    until !== until0 ||
    (rep === "custom" && [...dni].sort().join() !== [...dni0].sort().join());
  const seriaTylko =
    categoryId !== initial.categoryId ||
    zmienionyProjekt ||
    note !== initial.note ||
    remind !== initial.remind ||
    zmienionePowtarzanie;

  // Po zapisie bloku: lista zadań tego terminu i zejście zadań poprzedniego projektu. null = nie było czego zmieniać.
  async function zapiszZadania(blockId: string, dzien: IsoDate): Promise<{ ile: number; undo: BlockTasksUndo } | null> {
    // Inny dzień albo powtarzanie serii usuwa listy dni, które wypadły: przypięte zadania idą na nowy termin
    const ustaw = !poBloku && (zmienioneZadania || (przypiete.length > 0 && (zmienionePowtarzanie || (cykliczny && date !== initial.date))));
    if (!ustaw && !(zmienionyProjekt && initial.blockId && initial.project)) return null;
    const w = await setBlockTasks({ blockId, date: dzien, taskIds: ustaw ? zadania : przypiete, mode: "set" }).catch(() => null);
    if (w?.ok) return { ile: w.added, undo: w.undo };
    toast.error(`Blok zapisany, ale zadania z projektu nie. ${w?.message ?? ""}`.trim());
    return null;
  }

  async function zapiszEdycje(zakres: Scope) {
    // Do akcji idą tylko zmienione pola
    const patch: BlockPatch = {};
    if (title.trim() !== initial.title) patch.title = title.trim();
    if (categoryId !== initial.categoryId) patch.categoryId = categoryId;
    // Bez zmiany nie wysyłamy projektu, żeby zostało jego pochodzenie
    if (zmienionyProjekt) patch.project = projekt && { id: projekt.id, origin: "calendar" };
    if (note !== initial.note) patch.note = note;
    if (remind !== initial.remind) patch.remind = remind;
    if (date !== initial.date) patch.date = date;
    if (startMin !== initial.startMin) patch.startMin = startMin;
    if (durationMin !== initial.durationMin) patch.durationMin = durationMin;
    if (zmienionePowtarzanie) patch.recurrence = recurrence;

    // „Cofnij” tylko tam, gdzie odwrócenie jest proste: blok jednorazowy bez zmiany powtarzania
    // i „Tylko to wystąpienie” (wyjątek). „To i następne” / „Wszystkie” dzielą serię albo usuwają
    // zadania wystąpień spoza serii, więc ich nie cofamy. Poprzednie wartości bierzemy z `initial`.
    const daSieCofnac = (!cykliczny && !zmienionePowtarzanie) || (cykliczny && zakres === "this");
    const wstecz: BlockPatch = {};
    if (patch.title !== undefined) wstecz.title = initial.title;
    if (patch.categoryId !== undefined) wstecz.categoryId = initial.categoryId;
    if (patch.project !== undefined) wstecz.project = initial.project ? { id: initial.project.id, origin: initial.project.origin } : null;
    if (patch.note !== undefined) wstecz.note = initial.note;
    if (patch.remind !== undefined) wstecz.remind = initial.remind;
    if (patch.date !== undefined) wstecz.date = initial.date;
    if (patch.startMin !== undefined) wstecz.startMin = initial.startMin;
    if (patch.durationMin !== undefined) wstecz.durationMin = initial.durationMin;
    // Blok jednorazowy po przesunięciu ma wystąpienie pod nową datą; wyjątek — pod oryginalną
    const dataPoZapisie = cykliczny ? (initial.occurrenceDate ?? initial.date) : date;

    if (zapisuje.current) return;
    zapisuje.current = true;
    setPending(true);
    setBlad("");
    let wynik: Awaited<ReturnType<typeof changeOccurrence>>;
    let przypieteTeraz: Awaited<ReturnType<typeof zapiszZadania>> = null;
    try {
      // Same zadania nie zmieniają bloku
      wynik =
        cykliczny && Object.keys(patch).length === 0
          ? { ok: true }
          : await changeOccurrence({
              blockId: initial.blockId ?? "",
              date: initial.occurrenceDate ?? initial.date,
              scope: zakres,
              patch,
            });
      // „To i następne” przenosi ten termin do nowej serii, a zmiana dnia albo powtarzania zmienia jego datę
      if (wynik.ok) przypieteTeraz = await zapiszZadania(wynik.id ?? initial.blockId ?? "", wynik.date ?? initial.occurrenceDate ?? initial.date);
    } finally {
      zapisuje.current = false;
      setPending(false);
    }
    if (!wynik.ok) {
      // Błąd (np. powtarzanie bez tego dnia) pokazujemy w formularzu, żeby można było poprawić
      setBlad(wynik.message);
      setKrok("formularz");
      return;
    }
    // Ukryta kategoria chowa blok z kalendarza: mówimy, gdzie się podział.
    const ukryta = categories.find((k) => k.id === categoryId && k.hidden);
    const dzienWystapienia = initial.occurrenceDate ?? initial.date;
    const zakresTekst = {
      this: `tylko ${dzienTekst(dzienWystapienia)}`,
      following: `od ${Number(dzienWystapienia.slice(8))} ${MIESIACE[Number(dzienWystapienia.slice(5, 7)) - 1]}`,
      all: "wszystkie wystąpienia",
    }[zakres];
    toast(
      ukryta
        ? `Blok zapisany w ukrytej kategorii „${ukryta.name}”.`
        : `Zapisano „${title.trim()}”${cykliczny ? ` · ${zakresTekst}` : ""}`,
      // Jedno id toastu na blok: nowa edycja zastępuje poprzedni toast, więc stare „Cofnij”
      // nie nadpisze nowszej zmiany. Sonner scala dane toastu o tym samym id, dlatego brak
      // cofnięcia to jawne `action: undefined` (inaczej stare „Cofnij” by zostało)
      {
        id: `edycja-bloku-${initial.blockId ?? ""}`,
        ...(daSieCofnac && (Object.keys(wstecz).length > 0 || przypieteTeraz)
          ? {
              action: {
                label: "Cofnij",
                onClick: () => {
                  // Najpierw zadania: ich wiersze pamiętają termin, na którym blok stoi teraz
                  void (async () => {
                    const oddane = przypieteTeraz ? await undoBlockTasks(przypieteTeraz.undo) : { ok: true as const };
                    if (!oddane.ok || Object.keys(wstecz).length === 0) return oddane;
                    return changeOccurrence({
                      blockId: initial.blockId ?? "",
                      date: dataPoZapisie,
                      scope: cykliczny ? "this" : "all",
                      patch: wstecz,
                    });
                  })().then((w) => {
                    if (w.ok) onUndone?.();
                    else toast.error(w.message);
                  });
                },
              },
            }
          : { action: undefined }),
      },
    );
    onSaved();
  }

  async function zapisz() {
    if (title.trim() === "") {
      setProbaZapisu(true);
      return;
    }
    if (!mozeZapisac) return;
    if (mode === "edit") {
      const samBlok = title.trim() !== initial.title || date !== initial.date || startMin !== initial.startMin || durationMin !== initial.durationMin || seriaTylko;
      if (cykliczny) {
        // Zadania trafiają do jednego terminu, więc bez zmian w bloku nie ma o co pytać
        if (!samBlok && zmienioneZadania) await zapiszEdycje("this");
        else setKrok("zakres");
        return;
      }
      await zapiszEdycje("all");
      return;
    }
    if (zapisuje.current) return;
    zapisuje.current = true;
    setPending(true);
    setBlad("");
    let wynik: ActionResult;
    let przypieteTeraz: Awaited<ReturnType<typeof zapiszZadania>> = null;
    try {
      wynik = await createBlock({
        title: title.trim(),
        categoryId,
        date,
        startMin,
        durationMin,
        recurrence,
        note,
        remind,
        project: projekt
          ? { id: projekt.id, origin: !zmienionyProjekt && initial.project?.origin === "project" ? "project" : "calendar" }
          : undefined,
      });
      if (wynik.ok && wynik.id) przypieteTeraz = await zapiszZadania(wynik.id, normalizeSeriesStart(date, recurrence));
    } finally {
      zapisuje.current = false;
      setPending(false);
    }
    if (!wynik.ok) {
      setBlad(wynik.message);
      return;
    }
    const ukryta = categories.find((k) => k.id === categoryId && k.hidden);
    const id = wynik.id;
    // „Cofnij” usuwa cały nowy blok (seria od swojego pierwszego dnia)
    const seriaOd = normalizeSeriesStart(date, recurrence);
    toast(
      ukryta
        ? `Blok zapisany w ukrytej kategorii „${ukryta.name}”.`
        : `Dodano „${title.trim()}” · ${dzienTekst(date)} ${godz(startMin)}${recurrence ? " · powtarza się" : ""}${projekt ? ` · ${projekt.title}` : ""}${przypieteTeraz ? ` · ${zadan(przypieteTeraz.ile)}` : ""}`,
      id
        ? {
            // Id jak przy edycji: późniejsza edycja zastępuje ten toast, przeciągnięcie i usunięcie go chowają
            id: `edycja-bloku-${id}`,
            action: {
              label: "Cofnij",
              onClick: () => {
                void (async () => {
                  // Przeniesione zadania wracają do swoich bloków, zanim ten zniknie razem z listą
                  const oddane = przypieteTeraz ? await undoBlockTasks(przypieteTeraz.undo) : { ok: true as const };
                  return oddane.ok ? changeOccurrence({ blockId: id, date: seriaOd, scope: "all", delete: true, discard: true }) : oddane;
                })().then((w) => {
                  if (w.ok) onUndone?.();
                  else toast.error(w.message);
                });
              },
            },
          }
        : undefined,
    );
    onSaved();
  }

  if (krok === "zakres" && initial.recurrence) {
    // Opis zmiany jak w makiecie: „„X” powtarza się co tydzień · nowa godzina: 11:00–13:30.”
    const zmiany = [
      date !== initial.date ? `nowy dzień: ${DNI_KROTKO[weekdayOf(date) - 1]}` : null,
      startMin !== initial.startMin || durationMin !== initial.durationMin
        ? `nowa godzina: ${godz(startMin)}–${godz(endMin)}`
        : null,
      title.trim() !== initial.title ? `nowy tytuł: „${title.trim()}”` : null,
      categoryId !== initial.categoryId
        ? `kategoria: ${wybor.find((k) => k.id === categoryId)?.name ?? "bez kategorii"}`
        : null,
      zmienionyProjekt ? (projekt ? `projekt: ${projekt.title}` : "bez projektu") : null,
    ].filter(Boolean);
    return (
      <ScopeDialog
        subtitle={`„${initial.title}” powtarza się ${repeatsText(initial.recurrence)}${zmiany.length ? ` · ${zmiany.join(", ")}` : ""}.`}
        date={initial.occurrenceDate ?? initial.date}
        timeLabel={`${godz(initial.startMin)}–${godz(initial.startMin + initial.durationMin)}`}
        disableThis={
          zmienionyProjekt
            ? "Kategoria, projekt, notatka i przypomnienie zmieniają się dla całej serii."
            : seriaTylko
              ? "Kategoria, notatka i przypomnienie zmieniają się dla całej serii."
              : undefined
        }
        note={
          !zmienionyProjekt
            ? undefined
            : projekt
              ? "„Wszystkie wystąpienia” dolicza do projektu także minione, zrobione bloki."
              : "„Wszystkie wystąpienia” odejmuje od projektu także minione bloki."
        }
        // Inny dzień: seria codzienna i dni robocze tylko „Tylko to”; inne serie „To i następne”
        // tylko na pierwszym wystąpieniu (zasady jak w planScopeChange)
        disableFollowing={
          date === initial.date
            ? undefined
            : rep === "daily" || rep === "weekdays"
              ? ZMIANA_DNIA_TYLKO_TYGODNIOWA
              : !initial.firstOccurrence
                ? ZMIANA_DNIA_NIE_DLA_NASTEPNYCH
                : undefined
        }
        disableAll={
          date !== initial.date && (rep === "daily" || rep === "weekdays")
            ? ZMIANA_DNIA_TYLKO_TYGODNIOWA
            : undefined
        }
        pending={pending}
        error={blad}
        onPick={zapiszEdycje}
        onCancel={() => setKrok("formularz")}
      />
    );
  }

  const [rokD, miesiacD, dzienD] = date.split("-").map(Number);
  const [rokT, miesiacT, dzienT] = today.split("-").map(Number);
  // Wybór dnia w dymku: data lokalna → IsoDate
  function wybierzDzien(d: IsoDate) {
    setDate(d);
    setDzienOtwarty(false);
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onCancel()}>
      <DialogContent className="flex max-h-[calc(100vh-48px)] w-[min(540px,calc(100vw-32px))] flex-col gap-0 rounded-[10px] border-black/[.07] p-0 text-sm shadow-[0_10px_15px_-3px_rgba(0,0,0,.1),0_4px_6px_-4px_rgba(0,0,0,.1)] sm:max-w-none">
        <div className="flex-none px-5 pt-5 pr-14 pb-1">
          <DialogTitle className="m-0 mb-0.5 text-lg leading-6 tracking-[-.01em]">
            {mode === "create" ? "Nowy blok" : "Edytuj blok"}
          </DialogTitle>
          <DialogPrimitive.Description className="m-0 text-[13px] leading-[18px] text-[#52525b]">
            {mode === "create"
              ? "Zarezerwuj czas na jedną rzecz. Zadania dodasz w bloku."
              : cykliczny
                ? "To blok cykliczny — przy zapisie zapytamy, których wystąpień dotyczy zmiana."
                : "Blok jednorazowy."}
          </DialogPrimitive.Description>
        </div>

        <div className="flex min-h-0 flex-col gap-2 overflow-y-auto px-5 py-3.5">
          <div className="mb-1.5 flex flex-col gap-1.5">
            <label className="flex flex-col gap-1.5">
              <span className={LBL}>Tytuł</span>
              <Input
                value={title}
                maxLength={120}
                autoFocus
                placeholder="np. Nauka C#"
                aria-invalid={bladTytulu}
                aria-describedby={bladTytulu ? "blad-tytulu" : undefined}
                onChange={(e) => setTitle(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key !== "Enter" || e.nativeEvent.isComposing) return;
                  e.preventDefault();
                  void zapisz();
                }}
                className={cn("h-9 rounded-[6px] text-sm", bladTytulu && BLAD)}
              />
            </label>
            {bladTytulu && (
              <span id="blad-tytulu" className="text-xs text-[#b42318]">
                Podaj tytuł bloku.
              </span>
            )}
          </div>

          <div className="mb-1.5 flex flex-col gap-1.5">
            <span className={LBL}>Kategoria</span>
            <div className="flex flex-wrap gap-1.5">
              <ToggleGroup
                type="single"
                aria-label="Kategoria"
                value={categoryId ?? ""}
                // Ponowny klik zdejmuje wybór (blok bez kategorii)
                onValueChange={(v) => setCategoryId(v || null)}
                spacing={1.5}
                className="flex-wrap"
              >
                {wybor.map((k) => (
                  <ToggleGroupItem
                    key={k.id}
                    value={k.id}
                    // .chipb.cat: wybrana z ciemną obwódką, tło zostaje białe
                    className={cn(
                      CHIP,
                      "data-[state=on]:border-[#18181b] data-[state=on]:bg-white data-[state=on]:text-[#18181b] data-[state=on]:shadow-[0_0_0_1px_#18181b]",
                    )}
                  >
                    <span aria-hidden="true" className="size-[7px] flex-none rounded-full" style={{ background: k.color }} />
                    {k.name}
                  </ToggleGroupItem>
                ))}
              </ToggleGroup>
              <Button
                type="button"
                variant="outline"
                aria-haspopup="dialog"
                onClick={() => setKategoriaOtwarta(true)}
                className={cn(CHIP, "border-dashed text-[#52525b]")}
              >
                + Nowa
              </Button>
            </div>
          </div>

          {zProjektem && <ProjectField options={projekty} value={projekt} onChange={setProjekt} />}
          {projekt && opcjeZadan?.ok && opcjeZadan.options.length > 0 && !poBloku && (
            <ProjectTaskField
              options={opcjeZadan.options}
              selected={zadania}
              onToggle={(id) => setWybraneZadania({ projekt: projekt.id, ids: zadania.includes(id) ? zadania.filter((x) => x !== id) : [...zadania, id] })}
              series={rep === "none" ? null : mode === "create" ? "Trafią do pierwszego terminu, nie do każdego powtórzenia." : "Trafią tylko do tego terminu, nie do każdego powtórzenia."}
            />
          )}

          <div className="mb-0.5 flex items-end gap-2.5">
            <div className="flex min-w-0 flex-col gap-1.5">
              <span className={LBL}>Dzień</span>
              <Popover open={dzienOtwarty} onOpenChange={setDzienOtwarty}>
                <PopoverPrimitive.Trigger asChild>
                  <Button type="button" variant="outline" aria-label="Dzień" className={cn(PK, "gap-2")}>
                    <CalendarIcon aria-hidden="true" className="size-3.5 text-muted-foreground" />
                    <b className="font-semibold tabular-nums">{dzienTekst(date)}</b>
                    <ChevronDownIcon aria-hidden="true" className="size-3.5 text-muted-foreground" />
                  </Button>
                </PopoverPrimitive.Trigger>
                {/* .mcal: dymek poza obrysem okna (portal), więc nic nie wymusza przewijania */}
                <PopoverContent align="start" aria-label="Wybierz dzień" className="w-auto rounded-[8px] border-black/[.07] p-2.5 shadow-[0_10px_15px_-3px_rgba(0,0,0,.1),0_4px_6px_-4px_rgba(0,0,0,.1)]">
                  <Calendar
                    mode="single"
                    required
                    selected={new Date(rokD, miesiacD - 1, dzienD)}
                    defaultMonth={new Date(rokD, miesiacD - 1, dzienD)}
                    today={new Date(rokT, miesiacT - 1, dzienT)}
                    weekStartsOn={weekStart === "sun" ? 0 : 1}
                    onSelect={(d) =>
                      d &&
                      wybierzDzien(
                        `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}` as IsoDate,
                      )
                    }
                    className="p-0"
                    classNames={{
                      today: "rounded-md shadow-[inset_0_0_0_1px_#3f7350] text-[#2f5239] font-semibold",
                    }}
                  />
                  <div className="mt-2 flex gap-1.5 border-t border-[#f0f0f2] pt-2">
                    <Button type="button" variant="outline" onClick={() => wybierzDzien(today)} className={CHIP}>
                      Dziś
                    </Button>
                    <Button type="button" variant="outline" onClick={() => wybierzDzien(addDays(today, 1))} className={CHIP}>
                      Jutro
                    </Button>
                  </div>
                </PopoverContent>
              </Popover>
            </div>
            <div className="flex flex-col gap-1.5">
              <span className={LBL}>Od</span>
              <TimePicker
                clock={clock}
                ariaLabel="Od"
                minuteStep={15}
                className={PK}
                value={naGodzine(startMin)}
                onChange={(v) => {
                  // Zmiana „od” przesuwa „do”, zachowując czas trwania
                  const nowyStart = zGodziny(v);
                  setStartMin(nowyStart);
                  setEndMin(Math.min(nowyStart + durationMin, 1440));
                }}
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <span className={LBL}>Do</span>
              <TimePicker
                clock={clock}
                ariaLabel="Do"
                minuteStep={15}
                allowEndOfDay
                className={cn(PK, bladCzasu && BLAD)}
                value={naGodzine(endMin)}
                onChange={(v) => setEndMin(zGodziny(v))}
                // Długość bloku w stopce dymku, jak w liście godzin makiety
                footer={(close) => (
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs text-[#52525b] tabular-nums">{dlugosc && `Długość: ${dlugosc}`}</span>
                    <Button type="button" size="sm" onClick={close}>
                      Gotowe
                    </Button>
                  </div>
                )}
              />
            </div>
            <span className="flex h-[38px] items-center text-[13px] whitespace-nowrap text-[#52525b] tabular-nums">
              {dlugosc}
            </span>
          </div>
          {bladPol && (
            <p role="alert" className="m-0 text-xs text-[#b42318]">
              {bladPol}
            </p>
          )}

          {pora && best && (
            // .bhint: bursztynowe ostrzeżenie po 18:00 z przyciskiem albo zielona „Dobra pora”
            <div
              role="status"
              className={cn(
                "flex items-center gap-2 rounded-[8px] border py-2 pr-2 pl-3 text-[13px] leading-[18px] animate-in fade-in-0 slide-in-from-top-1 duration-200 ease-[cubic-bezier(.16,1,.3,1)] motion-reduce:animate-none",
                pora === "warn"
                  ? "border-[#f2e2a6] bg-[#fdf8e4] text-[#5c4605]"
                  : "border-[#dcebe0] bg-[#f6faf7] text-[#2f5239]",
              )}
            >
              <ChartLineIcon aria-hidden="true" className="size-[15px] flex-none" />
              <span className="min-w-0 flex-1">
                {pora === "warn"
                  ? `Bloki po 18:00 kończysz w ${wniosek?.evening?.rate}%, a te między ${best.from} a ${best.to} — w ${best.rate}% (ostatnie 4 tygodnie).`
                  : `Dobra pora: bloki między ${best.from} a ${best.to} kończysz w ${best.rate}% (ostatnie 4 tygodnie).`}
              </span>
              {pora === "warn" && (
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    // Początek najlepszego okna, ta sama długość bloku
                    setStartMin(best.from * 60);
                    setEndMin(Math.min(best.from * 60 + durationMin, 1440));
                  }}
                  className="h-8 rounded-[6px] border-black/10 bg-white px-3 text-[13.5px] text-[#18181b] shadow-xs hover:bg-[#f4f4f5] hover:text-[#18181b]"
                >
                  Ustaw {godz(best.from * 60)}–{godz(Math.min(best.from * 60 + durationMin, 1440))}
                </Button>
              )}
            </div>
          )}

          <div className="mb-1.5 flex flex-col gap-1.5">
            <span className={LBL}>Powtarzanie</span>
            <Select
              value={rep}
              onValueChange={(v) => {
                // Wybrane dni zaczynają od dnia bloku, a edytowana seria od swoich
                if (v === "custom") setDni(powtarzanie0 === "custom" ? dni0 : [weekdayOf(date)]);
                setRep(v as Powtarzanie);
              }}
            >
              <SelectTrigger aria-label={`Powtarzanie: ${OPCJE_POWTARZANIA.find((o) => o.value === rep)?.label}`} className={POLE_LISTY}>
                <span className="min-w-0 flex-1 truncate text-left">{OPCJE_POWTARZANIA.find((o) => o.value === rep)?.label}</span>
              </SelectTrigger>
              <SelectContent position="popper" align="start" sideOffset={2} className={LISTA}>
                {OPCJE_POWTARZANIA.map((o) => (
                  <SelectItem key={o.value} value={o.value} className={OPCJA}>
                    <span>{o.label}</span>
                    {(o.value === "weekdays" || o.value === "weekly") && (
                      <span className="flex-none text-xs font-normal opacity-75">
                        {o.value === "weekdays" ? "pn–pt" : DNI_KROTKO[weekdayOf(date) - 1]}
                      </span>
                    )}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {rep === "custom" && (
              <ToggleGroup
                type="multiple"
                aria-label="Dni tygodnia"
                value={dni.map(String)}
                onValueChange={(v) => setDni(v.map(Number))}
                spacing={1}
                className="mt-1 grid w-full grid-cols-7 rounded-[12px] bg-[#f4f4f5] p-1"
              >
                {DNI.map((nazwa, i) => (
                  <ToggleGroupItem key={nazwa} value={String(i + 1)} aria-label={DNI_PELNE[i]} className={WD}>
                    {nazwa}
                  </ToggleGroupItem>
                ))}
              </ToggleGroup>
            )}
            {rep !== "none" && (
              <>
                <span className="flex items-center gap-1.5">
                  <span className="text-xs text-[#52525b]">do</span>
                  <DatePicker
                    value={until}
                    onChange={setUntil}
                    weekStart={weekStart}
                    today={today}
                    ariaLabel="Powtarzaj do"
                    placeholder="bez końca"
                  />
                </span>
                <span className="text-xs text-[#52525b]">{describeRecurrence(recurrence, date)}</span>
              </>
            )}
          </div>

          {/* .bd-mb: zwinięte pokazuje, co jest w środku */}
          <button
            type="button"
            aria-expanded={wiecej}
            aria-controls="blok-wiecej"
            onClick={() => setWiecej(!wiecej)}
            className="-ml-1.5 inline-flex h-8 flex-none cursor-pointer items-center gap-1.5 self-start rounded-[6px] border-0 bg-transparent pr-2.5 pl-1.5 text-[13.5px] font-medium text-[#3f3f46] outline-none hover:bg-black/[.04] focus-visible:shadow-focus"
          >
            <ChevronDownIcon aria-hidden="true" className={cn("size-3.5 transition-transform duration-200", !wiecej && "-rotate-90")} />
            Więcej opcji
            {!wiecej && <span className="font-normal text-[#52525b]">{[note.trim() && "notatka", remind && "przypomnienie"].filter(Boolean).join(", ")}</span>}
          </button>
          {wiecej && (
            <div id="blok-wiecej" className="flex flex-none flex-col gap-3">
              <label className="flex flex-col gap-1.5">
                <span className={LBL}>
                  Notatka <span className="font-normal text-[#52525b]">opcjonalnie</span>
                </span>
                <Textarea
                  rows={2}
                  value={note}
                  maxLength={2000}
                  placeholder="Np. najpierw migracje, potem UI."
                  onChange={(e) => setNote(e.target.value)}
                  className="min-h-[60px] resize-y rounded-[6px] border-black/10 px-2.5 py-2 text-[13px] leading-5 shadow-xs md:text-[13px]"
                />
              </label>

              {/* .swrow: przełącznik w wierszu-karcie, klik w całą kartę przełącza */}
              <label className="flex w-full cursor-pointer items-center gap-3 rounded-[8px] border border-black/[.07] bg-white px-3 py-2.5">
                <Switch
                  checked={remind}
                  onCheckedChange={setRemind}
                  aria-label="Przypomnienie"
                  className="h-5 w-[34px]"
                />
                <span>
                  <b className="block text-[13px] font-medium">Przypomnij 5 min wcześniej</b>
                  <span className="block text-xs text-[#52525b]">Powiadomienie push przed startem bloku.</span>
                </span>
              </label>
            </div>
          )}
        </div>

        <div className="flex flex-none flex-wrap items-center justify-end gap-2 border-t border-black/[.07] px-5 py-3.5">
          {blad && (
            <p role="alert" className="mr-auto text-xs text-destructive-foreground">
              {blad}
            </p>
          )}
          <Button type="button" variant="outline" onClick={onCancel} className={BTN}>
            Anuluj
          </Button>
          <Button
            type="button"
            disabled={pending || bladPol !== "" || (rep === "custom" && dni.length === 0)}
            onClick={zapisz}
            className={BTN_P}
          >
            {mode === "create" ? "Dodaj blok" : "Zapisz zmiany"}
          </Button>
        </div>

        {kategoriaOtwarta && (
          <NewCategoryDialog
            usedColors={wybor.map((k) => k.color)}
            names={[...categories.map((k) => k.name), ...dodane.map((k) => k.name)]}
            onSaved={(nowa) => {
              setDodane((d) => [...d, nowa]);
              setCategoryId(nowa.id);
              setKategoriaOtwarta(false);
              onCategoryCreated?.(nowa);
            }}
            onCancel={() => setKategoriaOtwarta(false)}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}
