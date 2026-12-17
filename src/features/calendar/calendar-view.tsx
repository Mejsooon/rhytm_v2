"use client";

// Klientowy korzeń kalendarza: nagłówek z warstwami i wybrany widok.
// Web: tydzień i dzień to siatka godzin, miesiąc to MonthGrid, ?widok=agenda to AgendaView (7 dni tygodnia).
// Kalendarz wypełnia całe okno: strona się nie przewija, przewija się tylko siatka.
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

import { todayIso, type IsoDate } from "@/components/controls/calendar-math";
import type { NewCategory } from "@/features/categories/category-dialog";
import {
  habitItemsByOccurrence,
  type HabitBlockItem,
} from "@/features/habits/block-items";
import { isMinutes } from "@/features/habits/model";
import { nalozZmiane, zapiszDzien, type KolejkaDni } from "@/features/habits/use-habits-store";
import { sportStatus, type SportItem } from "@/features/sport/model";
import { useUndoToast } from "@/features/sport/sport-dialog";
import { movePoint, restoreSkipped, setBookingCalendar, setPointCalendar, undoTrip, type TripResult } from "@/features/travel/actions";
import { isLastTripToast, nextTripToast } from "@/features/travel/use-trip-save";
import { tripDays, tripEvents, type TripData, type TripEvent } from "@/features/travel/model";
import { formatClockTime } from "@/lib/time/timezones";
import type { Json } from "@/types/database";
import { changeOccurrence, loadMoveBusy } from "./actions";
import { AgendaView } from "./agenda-view";
import { BlockDialog, type BlockDialogInitial } from "./block-dialog";
import { BlockPopover } from "./block-popover";
import { CalendarHeader } from "./calendar-header";
import { toast } from "sonner";
import { DOMYSLNE_USTAWIENIA, type CalendarSettings } from "./settings";
import { saveCalendarSettings } from "./settings-actions";
import { DeleteBlockDialog } from "./delete-block-dialog";
import type { DragResult } from "./drag";
import {
  minutesNow,
  type BlockProject,
  type CalendarData,
  type PageDate,
  type RenewalsData,
  type TermItem,
} from "./load-calendar";
import { MonthGrid } from "./month-grid";
import { NewEntryPopover } from "./new-entry-popover";
import { MoveDialog } from "@/features/today/move-dialog";
import { slotShort, type Busy } from "@/features/today/slots-model";
import {
  moveOccurrence,
  restoreOccurrence,
  setBlockStatus,
} from "@/features/today/status-actions";
import {
  buildTodayBlocks,
  POWODY,
  type MissReason,
  type TodayBlock,
} from "@/features/today/status-model";
import { expandOccurrences, type Occurrence } from "./occurrences";
import { repeatsText } from "./recurrence-text";
import { PageDatePopover } from "./page-date-popover";
import { RenewalPopover } from "./renewal-popover";
import { TermPopover } from "./term-popover";
import { TrainingPopover } from "./training-popover";
import { bezDrugiejCzesci, terminDlugo, tripBars, tripBlocks, type SkippedItem, type TripBlock } from "./trip-model";
import { TripPopover } from "./trip-popover";
import { ScopeDialog } from "./scope-dialog";
import {
  planScopeChange,
  ZMIANA_DNIA_NIE_DLA_NASTEPNYCH,
  ZMIANA_DNIA_TYLKO_TYGODNIOWA,
  type BlockPatch,
  type Scope,
} from "./scope";
import { TimeGrid } from "./time-grid";
import { useCalendarStore, type CalendarChange } from "./use-calendar-store";
import { isHiddenByJob, useDeferredDelete } from "./use-deferred-delete";
import { viewRange, weekdayOf, type CalendarView } from "./view-range";

// Krótkie nazwy dni (makieta): toast „przeniesiony na czw. 09:00” i okno zakresu „nowy dzień: czw.”
const DNI_KROTKO = ["", "pon.", "wt.", "śr.", "czw.", "pt.", "sob.", "niedz."];

function godzina(minuty: number): string {
  const h = String(Math.floor(minuty / 60)).padStart(2, "0");
  const m = String(minuty % 60).padStart(2, "0");
  return `${h}:${m}`;
}

// Bez odnowień (stała, żeby tożsamość danych nie zmieniała się co render)
const BEZ_ODNOWIEN: RenewalsData = { items: [], sources: [] };

// Otwarte okno kalendarza; okna nie zmieniają adresu, więc widok i data zostają jak były
type Okno =
  | { typ: "wpis"; date: IsoDate; startMin: number }
  | {
      typ: "blok";
      mode: "create" | "edit";
      initial: BlockDialogInitial;
    }
  | { typ: "usun"; occurrence: Occurrence }
  // Przeciągnięty blok cykliczny czeka na wybór zakresu zmiany
  | { typ: "przeciagniecie"; occurrence: Occurrence; wynik: DragResult };

export function CalendarView({
  view,
  date,
  today: dzisSerwera,
  nowMinutes: terazSerwera,
  data: daneSerwera,
  newBlock = null,
  renewals: odnowieniaSerwera = BEZ_ODNOWIEN,
  terms: terminy = [],
  pageDates: datyStron = [],
  settings = DOMYSLNE_USTAWIENIA,
  agenda = false,
}: {
  view: CalendarView;
  date: IsoDate;
  today: IsoDate;
  // Aktualna godzina w strefie profilu, liczona na serwerze; użyją jej widoki z linią „teraz”
  nowMinutes: number;
  data: CalendarData;
  // ?nowy=blok&data&godzina&tytul albo ?projekt=<id> (z projektem i kategorią) — okno nowego bloku otwarte od razu
  newBlock?: { date: IsoDate; startMin: number; title: string; categoryId?: string | null; project?: BlockProject } | null;
  // Odnowienia subskrypcji z loadRenewals (dzień, tydzień, miesiąc)
  renewals?: RenewalsData;
  // Terminy kursów z loadTerms: zawsze widoczne, niezależnie od warstwy „Odnowienia”
  terms?: TermItem[];
  // Daty ze Stron z loadPageDates (warstwa „Strony”)
  pageDates?: PageDate[];
  // Ustawienia i warstwy z profilu
  settings?: CalendarSettings;
  // ?widok=agenda (zakładka „Agenda”); `view` daje wtedy zakres danych i krok strzałek
  agenda?: boolean;
}) {
  const router = useRouter();
  // Warstwy przełączają się od razu; nowe dane z serwera (Activity trzyma stan trasy) je zastępują
  const [warstwy, setWarstwy] = useState(settings);
  const [warstwyDla, setWarstwyDla] = useState(settings);
  if (warstwyDla !== settings) {
    setWarstwyDla(settings);
    setWarstwy(settings);
  }
  // `wartosc` podaje „Cofnij” po „Ukryj odnowienia” i „Ukryj daty ze Stron” (domknięcie toastu widzi stare warstwy)
  async function przelaczWarstwe(
    pole: "showSport" | "showRenewals" | "showPages",
    wartosc = !warstwy[pole],
  ) {
    setWarstwy((w) => ({ ...w, [pole]: wartosc }));
    let udane = false;
    try {
      udane = (await saveCalendarSettings({ [pole]: wartosc })).ok;
    } catch {}
    if (!udane) {
      setWarstwy((w) => ({ ...w, [pole]: !wartosc }));
      toast.error("Nie udało się zapisać. Spróbuj ponownie.");
    }
  }
  // „Ukryj…” w dymku: wpis, na który wróciłby fokus, znika razem z warstwą, więc fokus bierze jej przełącznik w nagłówku
  function ukryjWarstwe(pole: "showRenewals" | "showPages", nazwa: string) {
    setOdnowienie(null);
    void przelaczWarstwe(pole, false);
    toast(`Ukryto warstwę „${nazwa}”`, { action: { label: "Cofnij", onClick: () => void przelaczWarstwe(pole, true) } });
    window.setTimeout(() => document.querySelector<HTMLElement>(`[role="switch"][aria-label="${nazwa}"]`)?.focus());
  }
  // Odnowienia siedzą w danych magazynu, żeby przełączanie źródła było optymistyczne jak kategorie
  const wejscie = useMemo(
    () => ({ ...daneSerwera, renewals: odnowieniaSerwera }),
    [daneSerwera, odnowieniaSerwera],
  );
  const { data, applyOptimistic } = useCalendarStore(wejscie);
  // Usunięcie bloku z „Cofnij” przez 5 s: blok znika od razu, akcja rusza po czasie
  const odroczone = useDeferredDelete({
    commit: (j) => changeOccurrence({ blockId: j.blockId, date: j.date, scope: j.scope, delete: true }),
  });
  const { weekStart } = data.profile;

  // Zegar: start z wartości serwera (bez rozjazdu hydracji), potem co minutę w strefie profilu.
  // Po północy „dziś” przechodzi na nowy dzień. Nowe wartości z serwera zastępują zegar.
  const [zegar, setZegar] = useState({
    today: dzisSerwera,
    nowMinutes: terazSerwera,
  });
  const [zegarDla, setZegarDla] = useState(`${dzisSerwera}|${terazSerwera}`);
  if (zegarDla !== `${dzisSerwera}|${terazSerwera}`) {
    setZegarDla(`${dzisSerwera}|${terazSerwera}`);
    setZegar({ today: dzisSerwera, nowMinutes: terazSerwera });
  }
  const strefa = data.profile.timezone;
  useEffect(() => {
    const id = window.setInterval(() => {
      setZegar({ today: todayIso(strefa), nowMinutes: minutesNow(strefa) });
    }, 60_000);
    return () => window.clearInterval(id);
  }, [strefa]);
  const { today, nowMinutes } = zegar;
  // Agenda to 7 dni widocznego tygodnia; inne widoki wg view-range
  const zakres = useMemo(
    () => viewRange(agenda ? "tydzien" : view, date, weekStart),
    [agenda, view, date, weekStart],
  );

  // Wybrany blok: klucz wystąpienia i element, przy którym otwiera się dymek
  const [wybrany, setWybrany] = useState<string | null>(null);
  // Otwarte odnowienie, termin kursu, data ze Stron albo wpis wyjazdu (klucze się nie krzyżują): klucz i kliknięty wpis (kotwica dymku)
  const [odnowienie, setOdnowienie] = useState<{
    key: string;
    anchor: HTMLElement;
  } | null>(null);
  // Przejście na inną stronę (np. „Otwórz wyjazd”) zamyka dymki: <Activity> trzyma opuszczony ekran razem ze stanem
  useLayoutEffect(
    () => () => {
      setWybrany(null);
      setOdnowienie(null);
    },
    [],
  );
  // Okno nowego wpisu / bloku / kategorii / usuwania (naraz tylko jedno) i kotwica dymku „Nowy wpis”
  const [okno, setOkno] = useState<Okno | null>(null);
  const [kotwicaWpisu, setKotwicaWpisu] = useState<HTMLElement | null>(null);
  // Miejsce, w którym blok stoi po puszczeniu, zanim zapis się skończy (albo „Anuluj” go cofnie)
  // Blok w oknie „Zostaw albo przenieś” (z „Niezrobione” w dymku)
  // busy: zajęte terminy z serwera (dziś..dziś+6, wszystkie kategorie), wczytane przy otwarciu okna
  const [przenoszony, setPrzenoszony] = useState<{ block: TodayBlock; busy: Busy[] } | null>(null);
  const [podgladBloku, setPodgladBloku] = useState<
    ({ key: string } & DragResult) | null
  >(null);
  // Nowe dane serwera (np. po podziale serii) zastępują podgląd (stan ustawiany w renderze)
  const [daneDla, setDaneDla] = useState(daneSerwera);
  if (daneDla !== daneSerwera) {
    setDaneDla(daneSerwera);
    setPodgladBloku(null);
  }
  // Zmiana widoku albo dnia zamyka dymek (stan ustawiany w renderze, jak w store)
  const [widokDla, setWidokDla] = useState(`${view}|${date}|${agenda}`);
  if (widokDla !== `${view}|${date}|${agenda}`) {
    setWidokDla(`${view}|${date}|${agenda}`);
    setWybrany(null);
    setOdnowienie(null);
    setOkno((o) => (o?.typ === "wpis" ? null : o));
  }

  const wystapienia = useMemo(
    () =>
      expandOccurrences(data.blocks, data.exceptions, zakres.from, zakres.to),
    [data.blocks, data.exceptions, zakres.from, zakres.to],
  );

  const ukryte = useMemo(
    () => new Set(data.categories.filter((k) => k.hidden).map((k) => k.id)),
    [data.categories],
  );
  // Stała tożsamość między renderami (zależność statusów poniżej)
  const widoczne = useMemo(
    () =>
      wystapienia.filter(
        (o) =>
          (!o.categoryId || !ukryte.has(o.categoryId)) &&
          !odroczone.hidden.some((j) => isHiddenByJob(o, j)),
      ),
    [wystapienia, ukryte, odroczone.hidden],
  );
  // Nawyki w widocznych wystąpieniach, zawsze z bieżących odhaczeń
  const nawykiBlokow = useMemo(
    () =>
      habitItemsByOccurrence({
        occurrences: widoczne,
        habits: data.habits?.habits ?? [],
        checks: data.habits?.checks ?? new Map(),
        today,
        weekStart,
      }),
    [widoczne, data.habits, today, weekStart],
  );
  // Status każdego widocznego wystąpienia (jak w Dziś), po kluczu `blockId:origDate`.
  // Siatka dostaje go jako prop `statuses`, dymek bloku jako odznakę.
  const statusy = useMemo(
    () =>
      new Map(
        buildTodayBlocks({
          occurrences: widoczne,
          tasks: data.tasks,
          statuses: data.statuses,
          today,
          nowMin: nowMinutes,
          since: data.statusSince,
          habitItems: nawykiBlokow,
        }).map((b) => [b.key, b]),
      ),
    [widoczne, data.tasks, data.statuses, today, nowMinutes, data.statusSince, nawykiBlokow],
  );
  // Warstwa „Treningi” chowa tylko wpisy z modułu Sport, nie bloki
  const treningi = warstwy.showSport ? data.sport : [];

  // Odnowienia widocznych źródeł (ukrycie źródła chowa je bez ponownego wczytania)
  const zrodla = data.renewals?.sources ?? [];
  const pokazaneZrodla = new Set(
    zrodla.filter((z) => z.shown).map((z) => z.fieldId),
  );
  const odnowienia = (data.renewals?.items ?? []).filter(
    (i) => warstwy.showRenewals && pokazaneZrodla.has(i.fieldId),
  );
  const otwarteOdnowienie = odnowienie
    ? odnowienia.find((i) => i.key === odnowienie.key)
    : undefined;
  // Wyjazdy: wpisy w zakresie i zajęcia, które pomijają (bez ukrytych kategorii i wyłączonej warstwy „Treningi”)
  const wyjazdy = data.trips;
  const wpisyWyjazdow = useMemo(
    () => wyjazdy?.trips.flatMap((t) => tripEvents(t, zakres.from, zakres.to, wyjazdy.context)) ?? [],
    [wyjazdy, zakres.from, zakres.to],
  );
  const paskiWyjazdow = wpisyWyjazdow.filter((e) => e.kind === "bar");
  const zaplac = wpisyWyjazdow.filter((e) => e.kind === "due");
  const blokiWyjazdow = tripBlocks(wpisyWyjazdow);
  const pominiete = Object.entries(wyjazdy?.skips ?? {}).flatMap(([tripId, lista]) =>
    lista.flatMap((s): SkippedItem[] => {
      const [rodzaj, id] = s.key.split(":");
      const training = rodzaj === "t";
      const kategoria = data.blocks.find((b) => b.id === id)?.category_id;
      if (training ? !warstwy.showSport : kategoria && ukryte.has(kategoria)) return [];
      return [{ ...s, tripId, training, durationMin: s.endMin - s.startMin, categoryName: data.categories.find((k) => k.id === kategoria)?.name ?? null }];
    }),
  );
  // Wyjazdy z odsłoniętymi pominiętymi zajęciami („Pokaż pominięte” w dymku paska)
  const [odsloniete, setOdsloniete] = useState<string[]>([]);
  const pokazanePominiete = pominiete.filter((s) => odsloniete.includes(s.tripId) && s.date >= zakres.from && s.date <= zakres.to);
  // W agendzie klucz paska ma dopisany dzień („trip:<id>|<data>”)
  const kluczWyjazdu = odnowienie?.key.split("|")[0];
  const otwartyWpis = wpisyWyjazdow.find((e) => e.key === kluczWyjazdu);
  const otwartyPominiety = pokazanePominiete.find((s) => s.key === kluczWyjazdu);
  const wyjazdDymku = wyjazdy?.trips.find((t) => t.trip.id === (otwartyWpis ?? otwartyPominiety)?.tripId);
  // Odnowienie zniknęło (ukryte źródło, nowe dane): dymek się zamyka i nie wraca po ponownym pokazaniu
  const otwartyTermin = odnowienie
    ? terminy.find((t) => t.key === odnowienie.key)
    : undefined;
  const daty = warstwy.showPages ? datyStron : [];
  const otwartaData = odnowienie && daty.find((p) => p.key === odnowienie.key);
  if (odnowienie && !otwarteOdnowienie && !otwartyTermin && !otwartaData && !wyjazdDymku) setOdnowienie(null);

  // Klik w odnowienie: zamyka dymek bloku i „Nowy wpis”; ponowny klik w ten sam wpis zamyka dymek
  function kliknieteOdnowienie(item: { key: string }, anchor: HTMLElement) {
    setWybrany(null);
    setOkno((o) => (o?.typ === "wpis" ? null : o));
    setOdnowienie((w) =>
      w?.key === item.key ? null : { key: item.key, anchor },
    );
  }

  // Wpis wyjazdu kliknięty w miesiącu: link prowadzi do tygodnia i tam otwiera się jego dymek (jak w makiecie)
  const poPrzejsciu = useRef<string | null>(null);
  useEffect(() => {
    const klucz = poPrzejsciu.current;
    if (klucz === null || view === "miesiac") return;
    poPrzejsciu.current = null;
    const wpis = document.querySelector<HTMLElement>(`[data-trip-key="${klucz}"]`);
    if (!wpis) return;
    wpis.scrollIntoView?.({ block: "center" });
    setOdnowienie({ key: klucz, anchor: wpis });
  }, [view, date]);

  // Zapisy wyjazdów idą po kolei, a toast jest jeden: „Cofnij” oddaje cały wyjazd sprzed ostatniej zmiany
  const undoToast = useUndoToast();
  const kolejkaWyjazdow = useRef<Promise<unknown>>(Promise.resolve());
  async function zapiszWyjazd(tekst: string, zmiana: CalendarChange, akcja: () => Promise<TripResult>) {
    const wKolejce = <T,>(zapis: () => Promise<T>): Promise<T> => {
      const wynik = kolejkaWyjazdow.current.then(zapis);
      kolejkaWyjazdow.current = wynik.catch(() => null);
      return wynik;
    };
    setOdnowienie(null);
    const idToastu = nextTripToast();
    let undo: Json | undefined;
    const udane = await applyOptimistic(
      zmiana,
      () =>
        wKolejce(async () => {
          const w = await akcja();
          if (w.ok) undo = w.undo;
          return w;
        }),
      true,
    );
    if (udane && isLastTripToast(idToastu)) undoToast(tekst, undo === undefined ? undefined : async () => (isLastTripToast(idToastu) ? wKolejce(() => undoTrip(undo!)) : { ok: true }), undefined, idToastu);
  }
  const zmienWyjazd =
    (tripId: string, zmiana: (t: TripData) => TripData): CalendarChange =>
    (d) =>
      d.trips ? { ...d, trips: { ...d.trips, trips: d.trips.trips.map((t) => (t.trip.id === tripId ? zmiana(t) : t)) } } : d;

  // Przeciągnięty punkt planu zapisuje się w planie (r. 22); godziny lotu i biletu zmienia się w rezerwacji
  function przeciagnietyWyjazd(e: TripBlock, wynik: DragResult) {
    setOdnowienie(null);
    const { pointId } = e;
    if (!pointId) {
      toast(e.kind === "flight" ? "Godziny lotu zmienisz w rezerwacji." : "Godziny zmienisz w rezerwacji.");
      return;
    }
    if (wynik.date === e.date && wynik.startMin === e.startMin && wynik.durationMin === e.durationMin) return;
    const wyjazd = wyjazdy?.trips.find((t) => t.trip.id === e.tripId);
    if (!wyjazd) return;
    const { trip } = wyjazd;
    const dzien = tripDays(trip).find((d) => d.date === wynik.date);
    if (!dzien) {
      toast(`Punkt planu musi zostać w dniach wyjazdu, ${terminDlugo({ date: trip.start, endDate: trip.end })}.`);
      return;
    }
    const to = { day: dzien.day, startMin: wynik.startMin, endMin: wynik.startMin + wynik.durationMin };
    const zegarowo = (min: number) => formatClockTime(Math.floor(min / 60), min % 60, data.profile.clock);
    const przesuniety = wynik.date !== e.date || wynik.startMin !== e.startMin;
    void zapiszWyjazd(
      `„${e.title}” · ${przesuniety ? `${DNI_KROTKO[weekdayOf(wynik.date)]} ` : ""}${zegarowo(to.startMin)}–${zegarowo(to.endMin)} · w planie wyjazdu też`,
      zmienWyjazd(trip.id, (t) => ({ ...t, points: t.points.map((p) => (p.id === pointId ? { ...p, ...to } : p)) })),
      () => movePoint(trip.id, pointId, to),
    );
  }

  // „Usuń z Kalendarza”: punkt zostaje w planie, rezerwacja w wyjeździe
  function usunZKalendarza(e: TripEvent) {
    const { tripId, pointId, bookingId } = e;
    if (pointId) {
      void zapiszWyjazd(
        "Usunięto z Kalendarza. Punkt zostaje w planie wyjazdu.",
        zmienWyjazd(tripId, (t) => ({ ...t, points: t.points.map((p) => (p.id === pointId ? { ...p, inCalendar: false } : p)) })),
        () => setPointCalendar(tripId, pointId, false),
      );
    } else if (bookingId) {
      const lot = wyjazdy?.trips.flatMap((t) => t.bookings).find((b) => b.id === bookingId);
      void zapiszWyjazd(
        // Rezerwacja w dwie strony ma jeden przełącznik, więc znikają oba loty
        `Usunięto z Kalendarza. ${e.kind !== "flight" ? "Rezerwacja zostaje w wyjeździe." : lot?.date2 ? "Oba loty zostają w rezerwacjach." : "Lot zostaje w rezerwacjach."}`,
        zmienWyjazd(tripId, (t) => ({ ...t, bookings: t.bookings.map((b) => (b.id === bookingId ? { ...b, inCalendar: false } : b)) })),
        () => setBookingCalendar(tripId, bookingId, false),
      );
    }
  }

  // Wystąpienie wraca z danymi serwera (zdejmuje je baza), więc na ekranie nic nie zgadujemy
  function przywrocPominiety(s: SkippedItem) {
    void zapiszWyjazd(
      `„${s.title}” wraca do planu · ${DNI_KROTKO[weekdayOf(s.date)]} ${s.date.slice(8)}.${s.date.slice(5, 7)}`,
      (d) => d,
      () => restoreSkipped(s.tripId, s.key),
    );
  }

  // Nowa kategoria od razu trafia do danych, żeby była od razu w menu „Kategorie”. To wiersz zastępczy
  // (user_id i position przybliżone): po zapisie akcja odświeża stronę i dane z serwera z tym samym
  // id zastępują go prawdziwym wierszem.
  function dodajKategorie(nowa: NewCategory) {
    void applyOptimistic(
      (d) =>
        d.categories.some((k) => k.id === nowa.id)
          ? d
          : {
              ...d,
              categories: [
                ...d.categories,
                {
                  id: nowa.id,
                  name: nowa.name,
                  color: nowa.color,
                  hidden: false,
                  is_system: false,
                  position:
                    Math.max(0, ...d.categories.map((k) => k.position)) + 1,
                  user_id: d.categories[0]?.user_id ?? "",
                  created_at: null,
                },
              ],
            },
      async () => ({ ok: true }),
    );
  }

  // Na siatce blok czekający na zakres albo zapis stoi już na nowym miejscu
  const naSiatce = podgladBloku
    ? widoczne.map((o) =>
        o.key === podgladBloku.key
          ? {
              ...o,
              date: podgladBloku.date,
              startMin: podgladBloku.startMin,
              durationMin: podgladBloku.durationMin,
            }
          : o,
      )
    : widoczne;

  // Start serii zawsze należy do serii, więc pierwsze wystąpienie ma datę startu bloku
  function pierwszeWystapienie(o: Occurrence): boolean {
    return (
      data.blocks.find((b) => b.id === o.blockId)?.start_local.slice(0, 10) ===
      o.key.slice(o.blockId.length + 1)
    );
  }

  // Zapis przesunięcia/rozciągnięcia: blok od razu stoi na nowym miejscu, błąd cofa i daje toast
  function zapiszPrzeciagniecie(
    o: Occurrence,
    zakres: Scope,
    wynik: DragResult,
  ) {
    // Przeciągnięcie nie ma własnego toastu: chowamy „Cofnij” po wcześniejszej edycji tego bloku
    // (id jak w BlockDialog), żeby nie nadpisało nowego położenia
    toast.dismiss(`edycja-bloku-${o.blockId}`);
    // Oryginalna data wystąpienia siedzi w kluczu (blok mógł zostać przesunięty)
    const dataOryginalna = o.key.slice(o.blockId.length + 1);
    const patch: BlockPatch = {};
    if (wynik.date !== o.date) patch.date = wynik.date;
    if (wynik.startMin !== o.startMin) patch.startMin = wynik.startMin;
    if (wynik.durationMin !== o.durationMin)
      patch.durationMin = wynik.durationMin;

    // Optymistyczna zmiana z tego samego planu, który wykona akcja; podział serii
    // zostaje do odświeżenia danych (do tego czasu blok trzyma podgląd)
    const blok = data.blocks.find((b) => b.id === o.blockId);
    const plan = blok
      ? planScopeChange({ block: blok, occurrence: o, scope: zakres, patch })
      : null;
    const zmiana: CalendarChange = (d) => {
      if (plan?.kind === "updateBlock") {
        const p = plan.patch;
        // Jednorazowy blok na inny dzień: status i zadania idą za nim (jak w actions.ts)
        const staraData = blok?.start_local.slice(0, 10);
        const przeniesiony =
          !o.recurring && !!p.date && !!staraData && p.date !== staraData;
        return {
          ...d,
          statuses: przeniesiony
            ? d.statuses.map((w) =>
                w.blockId === o.blockId && w.date === staraData
                  ? { ...w, date: p.date! }
                  : w,
              )
            : d.statuses,
          tasks: przeniesiony
            ? d.tasks.map((z) =>
                z.block_id === o.blockId
                  ? { ...z, occurrence_date: p.date!, due_date: p.date! }
                  : z,
              )
            : d.tasks,
          blocks: d.blocks.map((b) =>
            b.id !== o.blockId
              ? b
              : {
                  ...b,
                  start_local: `${p.date ?? b.start_local.slice(0, 10)}T${
                    p.startMin === undefined
                      ? b.start_local.slice(11, 19)
                      : `${godzina(p.startMin)}:00`
                  }`,
                  duration_min: p.durationMin ?? b.duration_min,
                  // Seria własna przesunięta na inny dzień ma obrócone dni tygodnia
                  recurrence:
                    p.recurrence === undefined ? b.recurrence : p.recurrence,
                },
          ),
        };
      }
      if (plan?.kind === "deleteException") {
        return {
          ...d,
          exceptions: d.exceptions.filter(
            (w) => !(w.block_id === o.blockId && w.occurrence_date === plan.date),
          ),
        };
      }
      if (plan?.kind === "upsertException") {
        return {
          ...d,
          exceptions: [
            ...d.exceptions.filter(
              (w) =>
                !(
                  w.block_id === plan.row.block_id &&
                  w.occurrence_date === plan.row.occurrence_date
                ),
            ),
            { ...plan.row, trip_id: null },
          ],
        };
      }
      return d;
    };

    return applyOptimistic(zmiana, () =>
      changeOccurrence({
        blockId: o.blockId,
        date: dataOryginalna,
        scope: zakres,
        patch,
      }),
    ).then((udane) => {
      // Podział serii nie ma zmiany optymistycznej: podgląd zostaje do nowych danych serwera
      if (!udane || plan?.kind !== "split") setPodgladBloku(null);
      return udane;
    });
  }

  // Puszczony blok: bez zmiany nic się nie dzieje, jednorazowy zapisuje się od razu,
  // cykliczny najpierw pyta o zakres (podgląd zostaje na nowym miejscu)
  function przeciagnietyBlok(o: Occurrence, wynik: DragResult) {
    setWybrany(null);
    if (
      wynik.date === o.date &&
      wynik.startMin === o.startMin &&
      wynik.durationMin === o.durationMin
    )
      return;
    if (!o.recurring) {
      // Otwarty dymek „Nowy wpis” zamyka się razem z ruchem
      setOkno((w) => (w?.typ === "wpis" ? null : w));
      // Blok jednorazowy ma klucz z bieżącą datą: po przeniesieniu to `blockId:nowa data`
      const przeniesiony: Occurrence = {
        ...o,
        ...wynik,
        key: `${o.blockId}:${wynik.date}`,
      };
      void zapiszPrzeciagniecie(o, "all", wynik).then((udane) => {
        if (!udane) return;
        // Id jak w BlockDialog: kolejna edycja, przeciągnięcie albo usunięcie tego bloku chowa „Cofnij”
        // Uchwyt rozciągania zmienia tylko koniec: toast mówi o nowej godzinie końca
        const koniec = wynik.startMin + wynik.durationMin;
        toast(
          wynik.date === o.date && wynik.startMin === o.startMin
            ? `„${o.title}” do ${formatClockTime(Math.floor(koniec / 60), koniec % 60, data.profile.clock)}`
            : `„${o.title}” przeniesiony na ${DNI_KROTKO[weekdayOf(wynik.date)]} ${formatClockTime(Math.floor(wynik.startMin / 60), wynik.startMin % 60, data.profile.clock)}`,
          {
            id: `edycja-bloku-${o.blockId}`,
            action: {
              label: "Cofnij",
              onClick: () =>
                void zapiszPrzeciagniecie(przeniesiony, "all", {
                  date: o.date,
                  startMin: o.startMin,
                  durationMin: o.durationMin,
                }),
            },
          },
        );
      });
      return;
    }
    setPodgladBloku({ key: o.key, ...wynik });
    setOkno({ typ: "przeciagniecie", occurrence: o, wynik });
  }

  // Przeciągnięty zakres na pustej siatce otwiera okno nowego bloku z tym zakresem
  function przeciagnietyZakres(zakres: DragResult) {
    setWybrany(null);
    setOkno({
      typ: "blok",
      mode: "create",
      initial: {
        title: "",
        categoryId: null,
        date: zakres.date,
        startMin: zakres.startMin,
        durationMin: zakres.durationMin,
        recurrence: null,
        note: "",
        remind: true,
      },
    });
  }

  const wybraneWystapienie = wybrany
    ? widoczne.find((o) => o.key === wybrany)
    : undefined;
  // Wystąpienie zniknęło (ukryta kategoria, usunięty blok): wybór się czyści,
  // więc dymek nie wraca po ponownym pokazaniu kategorii
  // Ten sam wybór obejmuje trening (klucz s:… albo t:…): dymek treningu otwiera się przy jego wpisie
  const wybranyTrening = wybrany
    ? treningi.find((i) => i.key === wybrany)
    : undefined;
  if (wybrany && !wybraneWystapienie && !wybranyTrening) setWybrany(null);

  // Klik w trening: zamyka dymek odnowienia i „Nowy wpis”; ponowny klik w ten sam wpis zamyka dymek
  function kliknietyTrening(item: SportItem, e: React.MouseEvent) {
    // Ctrl/⌘/Shift/Alt + klik zostaje zwykłym linkiem (nowa karta)
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    setOdnowienie(null);
    setOkno((o) => (o?.typ === "wpis" ? null : o));
    setWybrany((w) => (w === item.key ? null : item.key));
  }

  // Edycja i usuwanie bloku z dymku
  function edytuj(o: Occurrence) {
    setWybrany(null);
    setOkno({
      typ: "blok",
      mode: "edit",
      initial: {
        title: o.title,
        categoryId: o.categoryId,
        date: o.date,
        startMin: o.startMin,
        durationMin: o.durationMin,
        recurrence: o.recurrence,
        note: o.note ?? "",
        remind: o.remind,
        project: data.blockProjects.get(o.blockId),
        blockId: o.blockId,
        // Oryginalna data wystąpienia siedzi w kluczu (blok mógł zostać przesunięty)
        occurrenceDate: o.key.slice(o.blockId.length + 1),
        firstOccurrence: pierwszeWystapienie(o),
      },
    });
  }

  function usunBlok(o: Occurrence) {
    setWybrany(null);
    setOkno({ typ: "usun", occurrence: o });
  }

  // ?nowy=blok i ?projekt=: okno nowego bloku otwiera się raz na dany adres (Next 16 Activity trzyma trasę
  // w pamięci, więc ref zeruje się dopiero, gdy parametry znikną z adresu). 
  const obsluzonyNowyBlok = useRef<string | null>(null);
  useEffect(() => {
    if (newBlock === null) {
      obsluzonyNowyBlok.current = null;
      return;
    }
    // Godzina i dzień przy ?projekt= liczą się od teraz, więc nie mogą otwierać okna od nowa
    const klucz = newBlock.project?.id ?? `${newBlock.date}|${newBlock.startMin}|${newBlock.title}`;
    if (obsluzonyNowyBlok.current === klucz) return;
    obsluzonyNowyBlok.current = klucz;
    setWybrany(null);
    setOkno({
      typ: "blok",
      mode: "create",
      initial: {
        title: newBlock.title,
        categoryId: newBlock.categoryId ?? null,
        date: newBlock.date,
        startMin: newBlock.startMin,
        // Blok nie przechodzi przez północ
        durationMin: Math.min(warstwy.blockMin, 1440 - newBlock.startMin),
        recurrence: null,
        note: "",
        // Z projektu bez przypomnienia, jak w makiecie
        remind: !newBlock.project,
        project: newBlock.project,
      },
    });
  }, [newBlock, warstwy.blockMin]);

  // Zamknięcie okna bloku (zapis albo anulowanie). Gdy adres ma ?nowy=blok albo ?projekt=, znikają z niego
  // nowy, godzina, tytul i projekt; widok i data zostają (kalendarz zostaje na dniu nowego bloku).
  function zamknijOknoBloku() {
    setOkno(null);
    if (newBlock === null) return;
    const parametry = new URLSearchParams(window.location.search);
    parametry.delete("nowy");
    parametry.delete("godzina");
    parametry.delete("tytul");
    parametry.delete("projekt");
    const reszta = parametry.toString();
    router.replace(`/kalendarz${reszta ? `?${reszta}` : ""}`, {
      scroll: false,
    });
  }

  // Dymki w dwóch dolnych wierszach siatki miesiąca wyrównują się do dołu komórki i rosną w górę
  const wyrownanie = (dzien: IsoDate) =>
    view === "miesiac" && zakres.days.indexOf(dzien) >= 28 ? "end" : "start";

  const siatka = (
    <TimeGrid
      days={zakres.days}
      occurrences={naSiatce}
      sport={treningi}
      categories={data.categories}
      statuses={statusy}
      clock={data.profile.clock}
      currency={data.profile.currency}
      today={today}
      nowMinutes={nowMinutes}
      variant={view === "dzien" ? "day" : "week"}
      blockMin={warstwy.blockMin}
      timeZone={data.profile.timezone}
      selectedKey={wybrany}
      // Ponowny klik w ten sam blok zamyka dymek; blok zamyka dymek odnowienia
      onBlockClick={(key) => {
        setOdnowienie(null);
        setWybrany((w) => (w === key ? null : key));
      }}
      renewals={odnowienia}
      terms={terminy}
      openRenewalKey={odnowienie?.key ?? null}
      onRenewalClick={kliknieteOdnowienie}
      onTermClick={kliknieteOdnowienie}
      pageDates={daty}
      onPageDateClick={kliknieteOdnowienie}
      openSportKey={wybranyTrening?.key ?? null}
      onSportClick={kliknietyTrening}
      activeSlot={okno?.typ === "wpis" ? okno : null}
      onSlotAnchor={setKotwicaWpisu}
      tripBars={tripBars(paskiWyjazdow, wyjazdy?.trips ?? [], zakres.days, data.profile.timezone)}
      tripBlocks={blokiWyjazdow}
      tripDues={zaplac}
      skipped={pokazanePominiete}
      onTripClick={kliknieteOdnowienie}
      onTripDrag={przeciagnietyWyjazd}
      onRangeDrag={przeciagnietyZakres}
      onBlockDrag={przeciagnietyBlok}
      // Klik w ten sam slot zamyka dymek, w inny przenosi go
      onSlotClick={(dzien, startMin) => {
        setWybrany(null);
        setOdnowienie(null);
        setOkno((o) =>
          o?.typ === "wpis" && o.date === dzien && o.startMin === startMin
            ? null
            : { typ: "wpis", date: dzien, startMin },
        );
      }}
    />
  );

  // Usunięcie z „Cofnij”: blok znika od razu, akcja rusza po 5 s (dymek, arkusz szczegółów i arkusz edycji)
  function planujUsuniecie(o: Occurrence, zakres: Scope) {
    const oryginalna = o.key.slice(o.blockId.length + 1) as IsoDate;
    const dzien = `${oryginalna.slice(8, 10)}.${oryginalna.slice(5, 7)}`;
    odroczone.schedule(
      { id: `${o.key}:${zakres}:${Date.now()}`, blockId: o.blockId, date: oryginalna, scope: zakres },
      zakres === "all" && !o.recurrence
        ? `Usunięto „${o.title}”`
        : zakres === "all"
          ? `Usunięto wszystkie „${o.title}”`
          : zakres === "following"
            ? `Usunięto „${o.title}” od ${dzien}`
            : `Usunięto „${o.title}” z ${dzien}`,
    );
  }

  // Dziś (w widoku dnia: wybrany dzień) i najbliższa pełna godzina, 60 min; po 23:00 zostaje 23:00
  function nowyBlokDzis() {
    setWybrany(null);
    const start = Math.min((Math.floor(nowMinutes / 60) + 1) * 60, 23 * 60);
    setOkno({
      typ: "blok",
      mode: "create",
      initial: {
        title: "",
        categoryId: null,
        date: view === "dzien" ? date : today,
        startMin: start,
        durationMin: Math.min(warstwy.blockMin, 1440 - start),
        recurrence: null,
        note: "",
        remind: true,
      },
    });
  }

  // Statusy jak na Dziś (today-view): optymistycznie, toast 6 s z „Cofnij”, potem świeże dane
  const BLAD_ZAPISU = "Nie udało się zapisać. Spróbuj ponownie.";
  function oglos(tekst: string, cofnij: (() => void) | null) {
    if (cofnij) toast(tekst, { duration: 6000, action: { label: "Cofnij", onClick: cofnij } });
    else toast(tekst, { duration: 6000 });
  }
  function poCofnieciu(w: { ok: boolean; message?: string } | null) {
    if (!w?.ok) toast.error(w?.message ?? BLAD_ZAPISU);
    router.refresh();
  }
  // Wiersz statusu sprzed zmiany (do „Cofnij”)
  function poprzedni(b: TodayBlock) {
    const w = data.statuses.find((s) => s.blockId === b.blockId && s.date === b.origDate);
    return w ? { status: w.status, reason: w.reason, decidedAt: w.decidedAt, moves: w.moves, movedAt: w.movedAt } : null;
  }
  async function zapiszStatus(b: TodayBlock, status: "done" | "missed" | "partial" | null, reason: MissReason | null) {
    const decidedAt = status === null ? null : new Date().toISOString();
    const udane = await applyOptimistic(
      (d) => ({
        ...d,
        statuses: [
          ...d.statuses.filter((w) => !(w.blockId === b.blockId && w.date === b.origDate)),
          { blockId: b.blockId, date: b.origDate, status, reason, moves: b.moves, movedAt: b.movedAt, decidedAt },
        ],
      }),
      () => setBlockStatus({ blockId: b.blockId, date: b.origDate, status, reason }),
    );
    if (udane) router.refresh();
    return udane;
  }
  // Odhaczenie nawyku (albo jego ilość) na dzień wystąpienia; wygrywa ostatni klik
  const kolejkaNawykow = useRef<KolejkaDni>(new Map());
  async function zmienNawyk({ habit, date: dzien, done }: HabitBlockItem, ilosc?: number) {
    const cel = habit.goalQty ?? 0;
    const zmiana = {
      habitId: habit.id,
      date: dzien,
      done: ilosc === undefined ? !done : ilosc >= cel,
      // Minuty ponad cel też się zapisują
      qty: ilosc === undefined ? null : isMinutes(habit.goalUnit ?? null) ? ilosc : Math.min(ilosc, cel),
    };
    const udane = await applyOptimistic(
      (d) => (d.habits ? { ...d, habits: { ...d.habits, ...nalozZmiane(d.habits, zmiana) } } : d),
      () => zapiszDzien(kolejkaNawykow.current, zmiana),
      true,
    );
    // Pasek boczny ma własne liczby nawyków
    if (udane) router.refresh();
  }
  // „Zrobione” w dymku bloku „Do potwierdzenia”
  async function potwierdz(b: TodayBlock) {
    const prev = poprzedni(b);
    if (!(await zapiszStatus(b, "done", null))) return;
    oglos(`„${b.title}” — zrobione`, () => void zapiszStatus(b, prev?.status ?? null, prev?.reason ?? null));
  }
  // „Zostaw jako niezrobiony” z okna: bez optymizmu, błąd zostawia okno otwarte
  async function zostaw(b: TodayBlock, reason: MissReason | null) {
    const prev = poprzedni(b);
    const wynik = await setBlockStatus({ blockId: b.blockId, date: b.origDate, status: "missed", reason }).catch(() => null);
    if (!wynik?.ok) {
      toast.error(wynik?.message ?? BLAD_ZAPISU, { action: { label: "Ponów", onClick: () => void zostaw(b, reason) } });
      return;
    }
    setPrzenoszony(null);
    oglos(
      `„${b.title}” niezrobione${reason ? ` · ${POWODY[reason].toLowerCase()}` : ""}`,
      () => void zapiszStatus(b, prev?.status ?? null, prev?.reason ?? null),
    );
    router.refresh();
  }
  // Przeniesienie z okna; „Cofnij” tylko dla całego bloku (stary termin ze starym statusem)
  async function przenies(b: TodayBlock, to: { date: IsoDate; startMin: number }, scope: "all" | "rest") {
    const prev = poprzedni(b);
    // Wystąpienie serii zachowuje klucz, blok jednorazowy dostaje nową datę
    const seria = wystapienia.find((o) => o.key === b.key)?.recurring ?? false;
    const wynik = await moveOccurrence({ blockId: b.blockId, date: b.origDate, to, scope }).catch(() => null);
    if (!wynik?.ok) {
      toast.error(wynik?.message ?? BLAD_ZAPISU, { action: { label: "Ponów", onClick: () => void przenies(b, to, scope) } });
      return;
    }
    setPrzenoszony(null);
    oglos(
      `„${b.title}” przeniesione na ${slotShort(to.date, to.startMin, today, data.profile.clock)}`,
      scope === "all"
        ? () =>
            void restoreOccurrence({
              blockId: b.blockId,
              date: seria ? b.origDate : to.date,
              to: { date: b.day, startMin: b.startMin, durationMin: b.durationMin },
              status: prev,
            })
              .catch(() => null)
              .then(poCofnieciu)
        : null,
    );
    router.refresh();
  }
  // „Niezrobione”: okno otwiera się dopiero z zajętymi terminami z serwera (propozycje sięgają dziś+6)
  async function otworzPrzeniesienie(b: TodayBlock) {
    const wynik = await loadMoveBusy(b.key).catch(() => null);
    if (!wynik?.ok) {
      toast.error("Nie udało się wczytać kalendarza. Spróbuj ponownie.");
      return;
    }
    setPrzenoszony({ block: b, busy: wynik.busy });
  }

  return (
    <>
      <div className="flex min-h-0 flex-col h-dvh bg-white">
        <CalendarHeader
          view={view}
          date={date}
          today={today}
          weekStart={weekStart}
          agenda={agenda}
          showSport={warstwy.showSport}
          showRenewals={warstwy.showRenewals}
          showPages={warstwy.showPages}
          onToggleSport={() => void przelaczWarstwe("showSport")}
          onToggleRenewals={() => void przelaczWarstwe("showRenewals")}
          onTogglePages={() => void przelaczWarstwe("showPages")}
          onNewBlock={nowyBlokDzis}
        />
        {/* Web (.page): siatka wypełnia resztę okna, pod nią podpowiedź z makiety */}
        <div className="flex min-h-0 flex-1 flex-col gap-3.5 px-7 pb-8">
        <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        {agenda && (
          <AgendaView
            days={zakres.days}
            occurrences={widoczne}
            sport={treningi}
            renewals={odnowienia}
            terms={terminy}
            categories={data.categories}
            tasks={data.tasks}
            statuses={statusy}
            today={today}
            nowMinutes={nowMinutes}
            clock={data.profile.clock}
            currency={data.profile.currency}
            selectedKey={wybrany}
            openRenewalKey={odnowienie?.key ?? null}
            openSportKey={wybranyTrening?.key ?? null}
            onSportClick={kliknietyTrening}
            // Ten sam dymek co w tygodniu; ponowny klik w ten sam wiersz zamyka dymek
            onBlockClick={(key) => {
              setOdnowienie(null);
              setWybrany((w) => (w === key ? null : key));
            }}
            onRenewalClick={kliknieteOdnowienie}
            onTermClick={kliknieteOdnowienie}
            pageDates={daty}
            onPageDateClick={kliknieteOdnowienie}
            tripBars={paskiWyjazdow}
            tripBlocks={bezDrugiejCzesci(blokiWyjazdow, zakres.from)}
            tripDues={zaplac}
            skipped={pokazanePominiete}
            onTripClick={kliknieteOdnowienie}
          />
        )}
        {!agenda && view !== "miesiac" && (
          // Karta siatki (.cal): zaokrąglona ramka, przewija się tylko jej wnętrze
          <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-[12px] border border-black/[.07] bg-card shadow-[0_1px_2px_rgba(0,0,0,.05)]">
            {siatka}
          </div>
        )}
        {!agenda && view === "miesiac" && (
          <>
            <div className="min-h-0 flex-1 overflow-y-auto">
              <MonthGrid
                days={zakres.days}
                month0={Number(date.slice(5, 7)) - 1}
                occurrences={widoczne}
                sport={treningi}
                categories={data.categories}
                statuses={statusy}
                today={today}
                nowMinutes={nowMinutes}
                clock={data.profile.clock}
                currency={data.profile.currency}
                activeEntryKey={wybrany}
                activeDay={okno?.typ === "wpis" ? okno.date : null}
                // Ponowny klik w ten sam wpis zamyka dymek; wpis zamyka też „Nowy wpis”
                weekNumbers={warstwy.weekNumbers}
                onEntryClick={(key) => {
                  setOdnowienie(null);
                  setOkno((o) => (o?.typ === "wpis" ? null : o));
                  setWybrany((w) => (w === key ? null : key));
                }}
                // „+N więcej” przechodzi do dnia, więc otwarte dymki znikają
                onMoreClick={() => {
                  setWybrany(null);
                  setOdnowienie(null);
                  setOkno((o) => (o?.typ === "wpis" ? null : o));
                }}
                renewals={odnowienia}
                terms={terminy}
                openRenewalKey={odnowienie?.key ?? null}
                onRenewalClick={kliknieteOdnowienie}
                onTermClick={kliknieteOdnowienie}
                pageDates={daty}
                onPageDateClick={kliknieteOdnowienie}
                tripBars={paskiWyjazdow}
                tripBlocks={bezDrugiejCzesci(blokiWyjazdow, zakres.from)}
                tripDues={zaplac}
                skipped={pokazanePominiete}
                onTripClick={(key) => {
                  poPrzejsciu.current = key;
                }}
                openSportKey={wybranyTrening?.key ?? null}
                onSportClick={kliknietyTrening}
                // Klik w komórkę: „Nowy wpis” z tym dniem i 09:00; ponowny klik zamyka
                onDayClick={(dzien, kotwica) => {
                  setWybrany(null);
                  setOdnowienie(null);
                  setKotwicaWpisu(kotwica);
                  setOkno((o) =>
                    o?.typ === "wpis" && o.date === dzien
                      ? null
                      : { typ: "wpis", date: dzien, startMin: 540 },
                  );
                }}
              />
            </div>
          </>
        )}
        </div>
        {/* Podpowiedź z makiety (tylko przy siatce) i informacja o ukrytych kategoriach (web nie ma ich filtrów) */}
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-xs text-muted-foreground">
          {!agenda && (
            <p className="m-0">
              {paskiWyjazdow.length > 0 && view !== "miesiac"
                ? "Bloki z wyjazdu: przeciągnij, żeby zmienić godzinę, albo złap dolną krawędź, żeby zmienić długość. Plan wyjazdu zmieni się razem z nimi."
                : "Przeciągnij blok, żeby zmienić dzień lub godzinę (blok cykliczny zapyta o zakres). Kliknij puste pole, żeby dodać blok."}
            </p>
          )}
          {ukryte.size > 0 && (
            <p className="m-0">
              {`Ukryte kategorie: ${ukryte.size} · `}
              <Link href="/ustawienia/kalendarz" className="font-medium text-foreground underline underline-offset-2">
                Pokaż w ustawieniach
              </Link>
            </p>
          )}
        </div>
        </div>
      </div>
      {wybrany && wybraneWystapienie && (
        <BlockPopover
          // Klucz: przejście z bloku na blok otwiera dymek od nowa, z animacją wejścia (makieta)
          key={wybraneWystapienie.key}
          occurrence={wybraneWystapienie}
          tasks={data.tasks}
          habits={nawykiBlokow.get(wybraneWystapienie.key) ?? []}
          progress={data.habits?.progress ?? []}
          onToggleHabit={(n, ilosc) => void zmienNawyk(n, ilosc)}
          category={data.categories.find(
            (k) => k.id === wybraneWystapienie.categoryId,
          )}
          project={data.blockProjects.get(wybraneWystapienie.blockId)}
          projectTasks={data.projectTasks}
          clock={data.profile.clock}
          status={statusy.get(wybraneWystapienie.key)?.status ?? "planned"}
          onConfirm={() => {
            const b = statusy.get(wybraneWystapienie.key);
            if (b) void potwierdz(b);
          }}
          onMissed={() => {
            const b = statusy.get(wybraneWystapienie.key);
            setWybrany(null);
            if (b) void otworzPrzeniesienie(b);
          }}
          align={wyrownanie(wybraneWystapienie.date)}
          // Wiersze agendy są na całą szerokość karty: dymek pod wierszem
          side={agenda ? "bottom" : "right"}
          applyOptimistic={applyOptimistic}
          onEdit={() => edytuj(wybraneWystapienie)}
          // Web: blok jednorazowy znika od razu (toast z „Cofnij”), cykliczny pyta o zakres
          onDelete={() => {
            if (wybraneWystapienie.recurrence) usunBlok(wybraneWystapienie);
            else {
              setWybrany(null);
              // „Cofnij” po wcześniejszej edycji tego bloku nie ma już czego cofać
              toast.dismiss(`edycja-bloku-${wybraneWystapienie.blockId}`);
              planujUsuniecie(wybraneWystapienie, "all");
              // Blok, na który wróciłby fokus, zniknął: fokus na „Cofnij” w najnowszym toaście
              // (sonner montuje go po chwili, najnowszy ma data-index 0)
              window.setTimeout(() =>
                document
                  .querySelector<HTMLElement>(
                    '[data-sonner-toast][data-index="0"] [data-button]',
                  )
                  ?.focus(),
              );
            }
          }}
          // Zamyka tylko własny wybór: spóźnione zamknięcie po kliku w inny wpis nie kasuje nowego dymku
          onClose={() => setWybrany((w) => (w === wybraneWystapienie.key ? null : w))}
        />
      )}
      {wybranyTrening && (
        <TrainingPopover
          // Klucz: przejście z treningu na trening otwiera dymek od nowa, z animacją wejścia
          key={wybranyTrening.key}
          item={wybranyTrening}
          status={sportStatus(wybranyTrening, { today, nowMin: nowMinutes })}
          anchor={document.querySelector<HTMLElement>(
            `[data-sport-key="${wybranyTrening.key}"]`,
          )}
          clock={data.profile.clock}
          align={wyrownanie(wybranyTrening.date)}
          // Wiersze agendy są na całą szerokość karty: dymek pod wierszem
          side={agenda ? "bottom" : "right"}
          onClose={() => setWybrany((w) => (w === wybranyTrening.key ? null : w))}
        />
      )}
      {przenoszony && (
        <MoveDialog
          block={przenoszony.block}
          busy={przenoszony.busy}
          today={today}
          nowMin={nowMinutes}
          clock={data.profile.clock}
          categoryName={data.categories.find((k) => k.id === przenoszony.block.categoryId)?.name ?? null}
          onLeave={(reason) => zostaw(przenoszony.block, reason)}
          onMove={(to, scope) => przenies(przenoszony.block, to, scope)}
          onClose={() => setPrzenoszony(null)}
        />
      )}
      {odnowienie && otwarteOdnowienie && (
        <RenewalPopover
          key={otwarteOdnowienie.key}
          item={otwarteOdnowienie}
          anchor={odnowienie.anchor}
          today={today}
          currency={data.profile.currency}
          // Tydzień i dzień: pod wpisem (makieta); miesiąc: obok wpisu, jak dymek bloku
          side={view === "miesiac" ? "right" : "bottom"}
          align={
            view === "miesiac" ? wyrownanie(otwarteOdnowienie.date) : "center"
          }
          onClose={() => setOdnowienie(null)}
          onHide={() => ukryjWarstwe("showRenewals", "Odnowienia")}
        />
      )}
      {odnowienie && otwartyTermin && (
        <TermPopover
          key={otwartyTermin.key}
          item={otwartyTermin}
          anchor={odnowienie.anchor}
          today={today}
          clock={data.profile.clock}
          side={view === "miesiac" ? "right" : "bottom"}
          align={view === "miesiac" ? wyrownanie(otwartyTermin.date) : "center"}
          // Zamknięcie spóźnione (klik w inny termin już otworzył następny dymek) nie zamyka nowego
          onClose={() => setOdnowienie((w) => (w?.key === otwartyTermin.key ? null : w))}
        />
      )}
      {odnowienie && otwartaData && (
        <PageDatePopover
          key={otwartaData.key}
          item={otwartaData}
          anchor={odnowienie.anchor}
          today={today}
          side={view === "miesiac" ? "right" : "bottom"}
          align={view === "miesiac" ? wyrownanie(otwartaData.date) : "center"}
          onClose={() => setOdnowienie((w) => (w?.key === otwartaData.key ? null : w))}
          onHide={() => ukryjWarstwe("showPages", "Strony")}
        />
      )}
      {odnowienie && wyjazdy && wyjazdDymku && (otwartyWpis || otwartyPominiety) && (
        <TripPopover
          key={odnowienie.key}
          item={otwartyWpis ? { typ: "wpis", event: otwartyWpis } : { typ: "pominiety", skip: otwartyPominiety! }}
          data={wyjazdDymku}
          context={wyjazdy.context}
          skippedCount={pominiete.filter((s) => s.tripId === wyjazdDymku.trip.id).length}
          skippedShown={odsloniete.includes(wyjazdDymku.trip.id)}
          onToggleSkipped={() => {
            const { id } = wyjazdDymku.trip;
            setOdnowienie(null);
            setOdsloniete((w) => (w.includes(id) ? w.filter((x) => x !== id) : [...w, id]));
          }}
          onRemove={usunZKalendarza}
          onRestore={przywrocPominiety}
          anchor={odnowienie.anchor}
          // Pasek, „Zapłać” i wiersze agendy: pod wpisem; wpisy w siatce: obok
          side={agenda || otwartyWpis?.startMin === null ? "bottom" : "right"}
          onClose={() => setOdnowienie((w) => (w?.key === odnowienie.key ? null : w))}
        />
      )}
      {okno?.typ === "wpis" && (
        <NewEntryPopover
          anchor={kotwicaWpisu}
          date={okno.date}
          startMin={okno.startMin}
          clock={data.profile.clock}
          align={wyrownanie(okno.date)}
          onBlock={() =>
            setOkno({
              typ: "blok",
              mode: "create",
              initial: {
                title: "",
                categoryId: null,
                date: okno.date,
                startMin: okno.startMin,
                // Blok nie przechodzi przez północ
                durationMin: Math.min(warstwy.blockMin, 1440 - okno.startMin),
                recurrence: null,
                note: "",
                remind: true,
              },
            })
          }
          onClose={() => setOkno(null)}
        />
      )}
      {okno?.typ === "blok" && (
        <BlockDialog
          mode={okno.mode}
          initial={okno.initial}
          categories={data.categories}
          projects={data.projects}
          projectCategoryId={data.projectCategoryId}
          clock={data.profile.clock}
          weekStart={weekStart}
          today={today}
          onCategoryCreated={dodajKategorie}
          onSaved={zamknijOknoBloku}
          onCancel={zamknijOknoBloku}
          // „Cofnij” w toaście: siatka od razu pobiera świeże dane
          onUndone={() => router.refresh()}
        />
      )}
      {okno?.typ === "przeciagniecie" && (
        <ScopeDialog
          intent="move"
          // Opis jak w makiecie: „„X” powtarza się co tydzień · nowa godzina: 11:00–13:30.”
          subtitle={`${[
            `„${okno.occurrence.title}” powtarza się ${okno.occurrence.recurrence ? repeatsText(okno.occurrence.recurrence) : "co tydzień"}`,
            okno.wynik.date !== okno.occurrence.date
              ? `nowy dzień: ${DNI_KROTKO[weekdayOf(okno.wynik.date)]}`
              : null,
            `nowa godzina: ${formatClockTime(Math.floor(okno.wynik.startMin / 60), okno.wynik.startMin % 60, data.profile.clock)}–${formatClockTime(Math.floor((okno.wynik.startMin + okno.wynik.durationMin) / 60), (okno.wynik.startMin + okno.wynik.durationMin) % 60, data.profile.clock)}`,
          ]
            .filter(Boolean)
            .join(" · ")}.`}
          date={okno.occurrence.key.slice(okno.occurrence.blockId.length + 1)}
          timeLabel={`${formatClockTime(Math.floor(okno.occurrence.startMin / 60), okno.occurrence.startMin % 60, data.profile.clock)}–${formatClockTime(Math.floor((okno.occurrence.startMin + okno.occurrence.durationMin) / 60), (okno.occurrence.startMin + okno.occurrence.durationMin) % 60, data.profile.clock)}`}
          // Inny dzień: seria codzienna i dni robocze tylko „Tylko to”; inne serie „To i następne”
          // tylko na pierwszym wystąpieniu (zasady jak w planScopeChange)
          disableFollowing={
            okno.wynik.date === okno.occurrence.date
              ? undefined
              : okno.occurrence.recurrence?.freq === "daily" ||
                  okno.occurrence.recurrence?.freq === "weekdays"
                ? ZMIANA_DNIA_TYLKO_TYGODNIOWA
                : !pierwszeWystapienie(okno.occurrence)
                  ? ZMIANA_DNIA_NIE_DLA_NASTEPNYCH
                  : undefined
          }
          disableAll={
            okno.wynik.date !== okno.occurrence.date &&
            (okno.occurrence.recurrence?.freq === "daily" ||
              okno.occurrence.recurrence?.freq === "weekdays")
              ? ZMIANA_DNIA_TYLKO_TYGODNIOWA
              : undefined
          }
          onPick={(zakres) => {
            setOkno(null);
            zapiszPrzeciagniecie(okno.occurrence, zakres, okno.wynik);
          }}
          onCancel={() => {
            setOkno(null);
            setPodgladBloku(null);
          }}
        />
      )}
      {okno?.typ === "usun" && (
        <DeleteBlockDialog
          occurrence={okno.occurrence}
          clock={data.profile.clock}
          onDeleted={() => setOkno(null)}
          onCancel={() => setOkno(null)}
          onSchedule={(zakres) => planujUsuniecie(okno.occurrence, zakres)}
        />
      )}
    </>
  );
}
