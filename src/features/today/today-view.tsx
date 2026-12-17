"use client";

// Ekran Dziś wg „Rhytm Data Design” (CMTodayFlow, CMEmptyToday; spec makiety §1–6): pasek górny, nagłówek
// „:: 01 · Dziś” z „Podsumuj dzień N”, sześć kart odczytu, „02 · Przebieg dnia” z belką trybu (wieczór, dzień
// wolny), poniżej tydzień, nawyki, wniosek, sen i odnowienie. Statusy i zadania zmieniają się optymistycznie;
// każda akcja ma toast z „Cofnij”.
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CalendarDays, Clock, Plus } from "lucide-react";
import { toast } from "sonner";

import { todayIso, type IsoDate } from "@/components/controls/calendar-math";
import { Button } from "@/components/ui/button";
import { ModuleHeader } from "@/components/shell/module-header";
import type { BlockDialogInitial } from "@/features/calendar/block-dialog";
import { minutesNow } from "@/features/calendar/load-calendar";
import { DNI_PELNE } from "@/features/calendar/pl";
import { addDays, isoWeekNumber, weekdayOf } from "@/features/calendar/view-range";
import { changeEntries, undoEntries } from "@/features/food/entry-actions";
import { habitItemsByOccurrence, type HabitBlockItem } from "@/features/habits/block-items";
import { isMinutes } from "@/features/habits/model";
import { openGymLog } from "@/features/sport/gym-actions";
import { sportStatus } from "@/features/sport/model";
import { toggleTask } from "@/features/tasks/actions";
import { awayTimezone } from "@/features/travel/model";
import { formatClockTime, timezoneOptions } from "@/lib/time/timezones";
import { cn } from "@/lib/utils";
import { DayFlow, przedCzasem } from "./day-flow";
import { DaySummaryDialog, type MealChoice } from "./day-summary-dialog";
import { FinishDialog, type FinishChoice } from "./finish-dialog";
import { FirstSteps } from "./first-steps";
import { dayCounts, finishTargets, flowBar, flowMode, flowRows, lgSum, templateBlocks } from "./flow-model";
import { EveningBanner, FreeDayBanner } from "./free-day";
import type { TodayData } from "./load-today";
import { MoveDialog } from "./move-dialog";
import { takeQuickRequest, type QuickAction } from "./quick-request";
import { Readouts } from "./readouts";
import { ReminderPrompt } from "./reminder-prompt";
import type { Busy, Proposal } from "./slots-model";
import { slotShort } from "./slots-model";
import {
  extendOccurrence,
  finishBlock,
  moveOccurrence,
  restoreOccurrence,
  saveDaySummary,
  setBlockStatus,
  undoFinishBlock,
  type PrevStatus,
} from "./status-actions";
import { buildTodayBlocks, POWODY, type MissReason, type TodayBlock } from "./status-model";
import { AddButton, AddDialogs, type AddWindow } from "./today-add";
import { TripDayCard } from "./trip-card";
import { useTodayStore } from "./use-today-store";
import { TodayLower } from "./today-lower";

const BLAD_ZAPISU = "Nie udało się zapisać. Spróbuj ponownie.";
const BEZ_CZESCIOWO = "Zapisano jako zrobiony (częściowo będzie dostępne po aktualizacji)";
// .btn z makiety CMTodayFlow (36 px, promień 6, obwódka 10%, cień xs) na shadcn Button
const BTN_OBW = "h-9 rounded-md border-black/10 bg-white px-4 shadow-xs hover:bg-[#f6f6f6] hover:text-foreground has-[>svg]:px-3.5";
const BTN_P = "h-9 rounded-md px-4 shadow-none hover:bg-primary/90 has-[>svg]:px-3.5";
const MIESIACE_KROTKO = ["sty", "lut", "mar", "kwi", "maj", "cze", "lip", "sie", "wrz", "paź", "lis", "gru"];

export function TodayView({
  data: daneSerwera,
  name,
  openOnLoad = null,
}: {
  data: TodayData;
  name: string;
  // ?szybko=… (⌘K, skróty, ekran Szukaj): od razu otwiera okno
  openOnLoad?: QuickAction | null;
}) {
  const router = useRouter();
  // Dane z optymistycznymi zmianami: statusy bloków, zadania i odhaczenia nawyków zmieniają od razu cały ekran
  const { data, wToku, applyOptimistic, saveHabit } = useTodayStore(daneSerwera);
  const { profile, today, trip } = data;
  const { timezone } = profile;
  const wWyjezdzie = trip?.trip.mode === "on";

  // Jeden zegar dla całego ekranu: start z wartości serwera (ten sam HTML przy hydratacji), potem na początku
  // każdej pełnej minuty w strefie ekranu; nowa wartość z serwera (odświeżenie) zastępuje zegar.
  // Po północy dane są z wczoraj → jedno odświeżenie strony. Sekundy odlicza sam „Przebieg dnia”.
  const [teraz, setTeraz] = useState(data.nowMin);
  const [terazDla, setTerazDla] = useState(data.nowMin);
  if (terazDla !== data.nowMin) {
    setTerazDla(data.nowMin);
    setTeraz(data.nowMin);
  }
  useEffect(() => {
    const tik = () => {
      // Nowy dzień: tylko odświeżenie; zegar zostaje na wczoraj, żeby wczorajsze bloki nie stały się przyszłymi
      // Wylot albo lądowanie: ekran przechodzi na czas drugiego miejsca
      if (todayIso(timezone) !== today || (trip && awayTimezone(trip.trip.data, new Date(), trip.context.timezone) !== trip.trip.timezone)) {
        router.refresh();
        return;
      }
      setTeraz(minutesNow(timezone));
    };
    let interwal: number | undefined;
    const start = window.setTimeout(
      () => {
        tik();
        interwal = window.setInterval(tik, 60_000);
      },
      60_000 - (Date.now() % 60_000),
    );
    return () => {
      window.clearTimeout(start);
      window.clearInterval(interwal);
    };
  }, [timezone, today, trip, router]);
  // Okno dodawania otwarte z menu, skrótu albo adresu
  const [okno, setOkno] = useState<AddWindow>(null);
  // Otwarte okno nowego bloku (dane startowe) albo null
  const [nowyBlok, setNowyBlok] = useState<BlockDialogInitial | null>(null);
  // Otwarte okno nowego nawyku
  const [nowyNawyk, setNowyNawyk] = useState(false);
  // Okno „Zostaw albo przenieś” (blok i ewentualny własny termin z „Zaproponuj termin”) i okno „Podsumuj dzień”
  const [przenoszony, setPrzenoszony] = useState<{ block: TodayBlock; own?: { date: IsoDate; startMin: number } } | null>(null);
  // (po częściowym zapisie okno zostaje z samą częścią do ponowienia)
  const [podsumowanie, setPodsumowanie] = useState<"all" | "blocks" | "meals" | null>(null);
  // Okno „Zakończyć „{blok}”?”: blok, niezrobione zadania i nawyki z chwili otwarcia, sekundy do końca
  const [konczony, setKonczony] = useState<{
    block: TodayBlock;
    tasks: TodayData["tasks"];
    habits: HabitBlockItem[];
    total: number;
    leftSec: number;
  } | null>(null);
  // Dopiski w „co dalej” po akcji z tej sesji („2 zadania → jutro”), po kluczu wystąpienia
  const [dopiski, setDopiski] = useState<Record<string, string>>({});
  // „Później” w trybie „koniec bloku”: klucze bloków, o które zapytamy ponownie (do przeładowania strony)
  const [pozniej, setPozniej] = useState<string[]>([]);
  // Rutyny oznaczone automatycznie w tej sesji: klucz wystąpienia → status sprzed (odznaczenie pozycji go przywraca).
  // Ref, nie stan: odznaczenie może przyjść, zanim zapis „zrobione” wróci z serwera.
  const autoRutyny = useRef(new Map<string, PrevStatus | null>());
  // Zakończone zapisy odhaczeń: bloki do sprawdzenia i czy coś nowo odhaczono; `sprawdzone` = ile już przerobiono
  const [poZapisie, setPoZapisie] = useState<{ klucze: string[]; nowe: boolean }[]>([]);
  const sprawdzone = useRef(0);
  // Bloki z nowym odhaczeniem, które czekają na koniec zapisu innej pozycji
  const swiezoOdhaczone = useRef(new Set<string>());
  // Numer „Zakończ” dla bloku i bieżące bloki: „Ponów” ze starego zakończenia nie wznawia dawnego wyboru
  const numerKonca = useRef(new Map<string, number>());
  const biezaceBloki = useRef<TodayBlock[]>([]);

  // „Nowy blok”: dziś, najbliższa pełna godzina (najpóźniej 23:00), 60 min — jak w kalendarzu.
  // Dzień i godzina liczone w chwili kliknięcia, w strefie profilu (strona mogła być otwarta długo).
  function otworzNowyBlok(start: number | null = null) {
    const teraz = minutesNow(profile.timezone);
    setNowyBlok({
      title: "",
      categoryId: null,
      date: todayIso(profile.timezone),
      startMin: Math.min(start ?? (Math.floor(teraz / 60) + 1) * 60, 23 * 60),
      durationMin: 60,
      recurrence: null,
      note: "",
      remind: true,
    });
  }

  // Wpis pustego treningu, który właśnie się skończył (menu zamyka się przy kliknięciu, więc nie ma jak kliknąć dwa razy)
  async function wpiszTrening() {
    const wynik = await openGymLog({ date: todayIso(timezone) }).catch(() => null);
    if (wynik?.ok && wynik.id) router.push(`/sport/trening/${wynik.id}`);
    else toast.error(wynik && !wynik.ok ? wynik.message : BLAD_ZAPISU);
  }

  // Zegar i miasto (pasek górny; w trakcie wyjazdu cel z różnicą czasu), zakres tygodnia z linkiem do kalendarza
  const miasto = trip?.trip.away
    ? [trip.trip.data.trip.title, trip.shift].filter(Boolean).join(", ")
    : (timezoneOptions(new Date(), timezone).find((o) => o.value === timezone)?.city ?? timezone.split("/").pop()!.replace(/_/g, " "));
  const zegar = `${String(Math.floor(teraz / 60)).padStart(2, "0")}:${String(teraz % 60).padStart(2, "0")}`;

  // ?szybko=…: otwieramy okno (także gdy widok już działa), a potem czyścimy adres, żeby odświeżenie
  // ani „wstecz” nie otwierały go drugi raz.
  useEffect(() => {
    if (!openOnLoad) return;
    const prosba = takeQuickRequest();
    /* eslint-disable react-hooks/set-state-in-effect -- otwarcie okna jest reakcją na parametr adresu */
    if (openOnLoad === "blok") {
      otworzNowyBlok();
    } else if (openOnLoad === "dodaj") {
      // Szybkie dodawanie to okno powłoki (QuickAddHost), z tekstem z okna szukania. Po bieżącym kroku,
      // bo przy pełnym ładowaniu strony efekt powłoki (nasłuch) rusza po efektach ekranu
      window.setTimeout(() => window.dispatchEvent(new CustomEvent("rhytm:quick-add", { detail: { text: prosba ?? "" } })));
    } else if (openOnLoad === "aktywnosc" || openOnLoad === "bieg" || openOnLoad === "sen") {
      setOkno(openOnLoad);
    } else if (openOnLoad === "nawyk") {
      setNowyNawyk(true);
    } else if (prosba !== null) {
      // Trening zapisuje się od razu, więc tylko na prośbę z aplikacji, nie z samego adresu
      void wpiszTrening();
    }
    /* eslint-enable react-hooks/set-state-in-effect */
    router.replace("/dzis");
    // otworzNowyBlok i wpiszTrening czytają tylko strefę profilu i zawsze aktualny zegar
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openOnLoad]);

  // Krok z listy „Pierwsze kroki” bez własnej strony otwiera okno na Dziś
  function otworzKrok(krok: "blok" | "nawyk" | "sen") {
    if (krok === "blok") otworzNowyBlok();
    else if (krok === "sen") setOkno("sen");
    else setNowyNawyk(true);
  }

  // Lista „Pierwsze kroki” i układ nowego konta (CMEmptyToday): lista widoczna i nic jeszcze nie zrobione
  const listaKrokow =
    !data.firstSteps.hidden && !Object.values(data.firstSteps.done).every(Boolean);
  const noweKonto = listaKrokow && !data.hasStats;

  const dzien = weekdayOf(today);
  const koniecTygodnia = addDays(data.weekStartDate, 6);
  const zakresTygodnia = `${Number(data.weekStartDate.slice(8))}–${Number(koniecTygodnia.slice(8))} ${MIESIACE_KROTKO[Number(koniecTygodnia.slice(5, 7)) - 1]}`;
  const dzienTygodnia = Math.round((Date.parse(today) - Date.parse(data.weekStartDate)) / 86_400_000) + 1;
  const godz = (min: number) => formatClockTime(Math.floor(min / 60) % 24, min % 60, profile.clock);

  // Nawyki w blokach z wczoraj i z dziś, liczone z optymistycznych odhaczeń, więc tabela i blok zmieniają się razem
  const nawykiBlokow = habitItemsByOccurrence({
    occurrences: data.occurrences.filter((o) => o.date === today || o.date === addDays(today, -1)),
    habits: data.habits,
    checks: data.checks,
    today,
    weekStart: profile.weekStart,
  });
  // Statusy wystąpień z (optymistycznych) statusów i zadań, na bieżącym zegarze
  const bloki = buildTodayBlocks({
    occurrences: data.occurrences,
    tasks: data.tasks,
    statuses: data.statuses,
    today,
    nowMin: teraz,
    since: data.statusSince,
    habitItems: nawykiBlokow,
  });
  useEffect(() => {
    biezaceBloki.current = bloki;
  });
  const liczby = dayCounts(bloki, today);
  const tryb = flowMode({
    blocks: bloki,
    today,
    nowMin: teraz,
    isNew: noweKonto,
    confirmAsk: profile.confirmAsk,
    eveningSummary: profile.eveningSummary,
    eveningSummaryMin: profile.eveningSummaryMin,
    meals: data.meals.length,
    onTrip: wWyjezdzie,
  });
  // Posiłki potwierdza się dopiero wieczorem
  const posilki = tryb.mode === "evening" ? data.meals : [];
  const doDecyzji = liczby.pending + posilki.length;
  const wiersze = flowRows({
    blocks: bloki,
    categories: data.categories,
    habits: data.habits,
    checks: data.checks,
    weekStart: profile.weekStart,
    habitItems: nawykiBlokow,
    sleepLogs: data.sleepLogs,
    sleepGoalMin: profile.sleepGoalMin,
    sleepBedtime: profile.sleepBedtime,
    today,
    nowMin: teraz,
    timezone,
    clock: profile.clock,
    mode: tryb.mode,
    endedKey: tryb.endedKey && !pozniej.includes(tryb.endedKey) ? tryb.endedKey : null,
    trip,
  }).map((r) => (pozniej.includes(r.key) && r.state === "pending" ? { ...r, next: "potwierdź później" } : r));

  // Zajęte terminy do propozycji: inne wystąpienia bloków, treningi i dzisiejsze bloki wyjazdu
  const zajete: Busy[] = [
    ...data.occurrences
      .filter((o) => o.key !== przenoszony?.block.key)
      .map((o) => ({ day: o.date, startMin: o.startMin, endMin: o.startMin + o.durationMin })),
    ...data.sportItems
      .filter((i) => sportStatus(i, { today, nowMin: teraz }) !== "missed")
      .map((i) => ({ day: i.date, startMin: i.startMin, endMin: i.startMin + i.durationMin })),
    ...(trip?.events ?? []).flatMap((e) => (e.startMin === null || e.endMin === null ? [] : { day: e.date, startMin: e.startMin, endMin: e.endMin })),
  ];

  // Dzień ułożony w onboardingu: plan idzie przed „Pierwszymi krokami”
  const ulozony = noweKonto && liczby.total > 0;
  const pierwszy = bloki.filter((b) => b.day === today && b.status === "planned").sort((a, b) => a.startMin - b.startMin)[0];
  const jutro = data.occurrences.filter((o) => o.date === addDays(today, 1)).sort((a, b) => a.startMin - b.startMin)[0];
  const nr = (n: number) => `0${n + (noweKonto ? 1 : 0)}`;

  // Toast Dziś (6 s) z „Cofnij”, gdy się da
  function oglos(tekst: string, cofnij: (() => void) | null) {
    if (cofnij) toast(tekst, { duration: 6000, action: { label: "Cofnij", onClick: cofnij } });
    else toast(tekst, { duration: 6000 });
  }
  // Wynik „Cofnij”: błąd jako toast, potem świeże dane
  function poCofnieciu(w: { ok: boolean; message?: string } | null) {
    if (!w?.ok) toast.error(w?.message ?? BLAD_ZAPISU);
    router.refresh();
  }
  // Wiersz statusu sprzed zmiany (do „Cofnij”)
  function poprzedni(b: TodayBlock): PrevStatus | null {
    const w = data.statuses.find((s) => s.blockId === b.blockId && s.date === b.origDate);
    return w ? { status: w.status, reason: w.reason, decidedAt: w.decidedAt, moves: w.moves, movedAt: w.movedAt } : null;
  }

  // Status wystąpienia od razu na ekranie; błąd cofa zmianę z toastem (useTodayStore)
  function zapiszStatus(
    b: TodayBlock,
    status: "done" | "partial" | "missed" | null,
    reason: MissReason | null,
    poPonowieniu?: () => void,
    ponow?: () => void,
  ) {
    const decidedAt = status === null ? null : new Date().toISOString();
    return applyOptimistic(
      (d) => ({
        ...d,
        statuses: [
          ...d.statuses.filter((w) => !(w.blockId === b.blockId && w.date === b.origDate)),
          { blockId: b.blockId, date: b.origDate, status, reason, moves: b.moves, movedAt: b.movedAt, decidedAt },
        ],
      }),
      () => setBlockStatus({ blockId: b.blockId, date: b.origDate, status, reason }),
      poPonowieniu,
      { powtarzalna: true, ponow },
    );
  }

  // ✓ przy bloku do potwierdzenia albo „Pomiń blok” z menu „⋯”
  async function naStatus(b: TodayBlock, status: "done" | "missed") {
    const prev = poprzedni(b);
    const tekst =
      status === "missed" ? `${b.title} · pominięty` : `${b.title}${b.day < today ? " (wczoraj)" : ""} · zrobione`;
    const poSukcesie = () => oglos(tekst, () => void zapiszStatus(b, prev?.status ?? null, prev?.reason ?? null));
    if (!(await zapiszStatus(b, status, null, poSukcesie))) return;
    poSukcesie();
  }

  // Zapis odhaczenia zadania albo nawyku; po nim (też po „Ponów”) efekt poniżej sprawdza rutyny `klucze`
  async function odhacz(
    { klucze, nowe }: { klucze: string[]; nowe: boolean },
    zapis: (ponow: (aktualne: boolean) => void) => Promise<boolean>,
  ) {
    const ok = await zapis((aktualne) => {
      if (aktualne) void odhacz({ klucze, nowe }, zapis);
    });
    setPoZapisie((p) => [...p, { klucze, nowe: ok && nowe }]);
  }
  // Ustawienie „Rutyny oznaczaj automatycznie”: gdy w trwającym albo czekającym bloku cyklicznym nie ma już otwartej
  // pozycji, dostaje „zrobione” z toastem i „Cofnij”; otwarta pozycja zdejmuje ten status. Liczy się stan po zapisie,
  // nie z chwili kliknięcia, więc efekt: widzi już cofnięte błędy i nowsze kliknięcia.
  useEffect(() => {
    const nowe = poZapisie.slice(sprawdzone.current);
    sprawdzone.current = poZapisie.length;
    const mapa = autoRutyny.current;
    for (const b of bloki.filter((x) => nowe.some((p) => p.klucze.includes(x.key)))) {
      if (nowe.some((p) => p.nowe && p.klucze.includes(b.key))) swiezoOdhaczone.current.add(b.key);
      const pozycje = [
        ...data.tasks.filter((t) => t.block_id === b.blockId && t.occurrence_date === b.origDate).map((t) => t.id),
        ...(nawykiBlokow.get(b.key) ?? []).map((n) => `${n.habit.id}|${n.date}`),
      ];
      // Inna pozycja jeszcze się zapisuje: sprawdzi jej koniec
      if (pozycje.some((p) => wToku.has(p))) continue;
      const odhaczono = swiezoOdhaczone.current.delete(b.key);
      const otwarte = b.tasksTotal - b.tasksDone + b.habitsTotal - b.habitsDone;
      if (otwarte > 0 && mapa.has(b.key)) {
        const prev = mapa.get(b.key);
        mapa.delete(b.key);
        // Inną decyzję (np. z Kalendarza) zostawiamy
        if (b.status !== "missed" && b.status !== "partial") void zapiszStatus(b, prev?.status ?? null, prev?.reason ?? null);
      } else if (
        odhaczono &&
        otwarte === 0 &&
        profile.autoRoutines &&
        (b.status === "running" || b.status === "pending") &&
        data.occurrences.some((o) => o.key === b.key && o.recurring)
      ) {
        void oznaczRutyne(b);
      }
    }
    // Tylko po zapisie; reszta wartości jest z tego samego renderu
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [poZapisie]);
  async function oznaczRutyne(b: TodayBlock) {
    const mapa = autoRutyny.current;
    const prev = poprzedni(b);
    // Wpis przed zapisem: odznaczenie w trakcie zapisu też zdejmie status
    mapa.set(b.key, prev);
    const ok = await zapiszStatus(b, "done", null, undefined, () =>
      // „Ponów” sprawdza blok od nowa: od błędu mogło się coś odznaczyć
      setPoZapisie((p) => [...p, { klucze: [b.key], nowe: true }]),
    );
    if (!ok) {
      mapa.delete(b.key);
      return;
    }
    // Odznaczone w trakcie zapisu: status już cofnięty, bez toastu
    if (!mapa.has(b.key)) return;
    oglos(`${b.title}${b.day < today ? " (wczoraj)" : ""} · zrobione automatycznie`, () => {
      mapa.delete(b.key);
      void zapiszStatus(b, prev?.status ?? null, prev?.reason ?? null);
    });
  }

  function odhaczZadanie(taskId: string, done: boolean) {
    const t = data.tasks.find((z) => z.id === taskId);
    void odhacz(
      { klucze: t?.block_id ? [`${t.block_id}:${t.occurrence_date}`] : [], nowe: done && !t?.done },
      (ponow) => zapiszZadanie(taskId, done, ponow),
    );
  }
  function zapiszZadanie(id: string, done: boolean, ponow?: (aktualne: boolean) => void) {
    return applyOptimistic(
      (d) => ({ ...d, tasks: d.tasks.map((t) => (t.id === id ? { ...t, done } : t)) }),
      () => toggleTask({ id, done }),
      undefined,
      { powtarzalna: true, pozycja: id, ponow },
    );
  }

  // Odhaczenie nawyku z tabeli, wiersza albo bloku; klik odwraca to, co widać, qty = wpisana ilość
  function odhaczNawyk(habitId: string, date: IsoDate, qty?: number) {
    const nawyk = data.habits.find((h) => h.id === habitId);
    const cel = nawyk?.goalQty ?? 0;
    // Minuty ponad cel też się zapisują
    const ilosc = qty === undefined ? null : isMinutes(nawyk?.goalUnit ?? null) ? qty : Math.min(qty, cel);
    const bylo = data.checks.get(habitId)?.has(date) ?? false;
    const done = qty === undefined ? !bylo : qty >= cel;
    const klucze = [...nawykiBlokow].filter(([, n]) => n.some((x) => x.habit.id === habitId && x.date === date)).map(([k]) => k);
    void odhacz({ klucze, nowe: done && !bylo }, (ponow) =>
      saveHabit(habitId, date, { done, qty: ilosc }, ponow),
    );
  }

  // „Zakończ”: wszystkie zadania i nawyki zrobione → od razu, inaczej okno „Zakończyć…?”
  function zakoncz(b: TodayBlock, leftSec: number) {
    numerKonca.current.set(b.key, (numerKonca.current.get(b.key) ?? 0) + 1);
    const zadania = data.tasks.filter((t) => t.block_id === b.blockId && t.occurrence_date === b.origDate);
    const niezrobione = zadania.filter((t) => !t.done);
    const nawyki = (nawykiBlokow.get(b.key) ?? []).filter((n) => !n.done);
    if (niezrobione.length + nawyki.length === 0) {
      void zapiszKoniec(b, "done", null, `${b.title} · zrobione, ${przedCzasem(leftSec)}`, null);
    } else {
      setKonczony({ block: b, tasks: niezrobione, habits: nawyki, total: zadania.length, leftSec });
    }
  }

  // Czy „Ponów” może jeszcze wznowić to zakończenie: blok bez decyzji i bez nowszego „Zakończ”
  function wznawialne(b: TodayBlock) {
    const numer = numerKonca.current.get(b.key);
    return () => {
      const status = biezaceBloki.current.find((x) => x.key === b.key)?.status;
      return numerKonca.current.get(b.key) === numer && (status === "running" || status === "pending");
    };
  }

  // finishBlock z optymistycznym statusem; „Cofnij” → undoFinishBlock
  async function zapiszKoniec(
    b: TodayBlock,
    status: "done" | "partial" | "missed",
    rest: Parameters<typeof finishBlock>[0]["rest"],
    tekst: string,
    dopisek: string | null,
    // „Cofnij” odznacza też to, co odhaczono w oknie „Zakończyć…?”
    cofnijOdhaczenia?: () => void,
  ) {
    const mozna = wznawialne(b);
    // Pudełko na wynik akcji z wnętrza applyOptimistic
    const wynik: { v: Awaited<ReturnType<typeof finishBlock>> | null } = { v: null };
    // Reszta po udanym zapisie: dopisek, toast z „Cofnij”
    const poSukcesie = () => {
      const w = wynik.v;
      if (!w?.ok) return;
      if (dopisek) setDopiski((d) => ({ ...d, [b.key]: dopisek }));
      if (w.fallback) toast(BEZ_CZESCIOWO);
      oglos(tekst, () => {
        setDopiski((d) => {
          const reszta = { ...d };
          delete reszta[b.key];
          return reszta;
        });
        cofnijOdhaczenia?.();
        void undoFinishBlock({ blockId: b.blockId, date: b.origDate, undo: w.undo }).catch(() => null).then(poCofnieciu);
      });
      if (rest) router.refresh();
    };
    const udane = await applyOptimistic(
      (d) => ({
        ...d,
        statuses: [
          ...d.statuses.filter((w) => !(w.blockId === b.blockId && w.date === b.origDate)),
          { blockId: b.blockId, date: b.origDate, status, reason: null, moves: b.moves, movedAt: b.movedAt, decidedAt: new Date().toISOString() },
        ],
      }),
      async () => (wynik.v = await finishBlock({ blockId: b.blockId, date: b.origDate, status, rest })),
      undefined,
      {
        powtarzalna: true,
        ponow: () => {
          if (mozna()) void zapiszKoniec(b, status, rest, tekst, dopisek, cofnijOdhaczenia);
        },
      },
    );
    if (!udane) return;
    poSukcesie();
  }

  // Zatwierdzenie okna „Zakończyć…?”: najpierw zadania i nawyki odhaczone w oknie, potem status i reszta zadań
  async function zakonczZOkna(c: FinishChoice) {
    if (!konczony) return;
    const { block: b, tasks: niezrobione, habits } = konczony;
    const mozna = wznawialne(b);
    setKonczony(null);
    const nawyki = habits
      .filter((n) => c.checkedHabits.includes(n.habit.id))
      .map((n) => ({
        id: n.habit.id,
        date: n.date,
        // Odhaczenie kasuje częściową ilość, więc „Cofnij” musi ją oddać
        qty: data.progress?.find((p) => p.habitId === n.habit.id && p.date === n.date)?.qty ?? null,
      }));
    const odhaczenia = [
      ...c.checked.map((id) => (ponow: (aktualne: boolean) => void) => zapiszZadanie(id, true, ponow)),
      ...nawyki.map((n) => (ponow: (aktualne: boolean) => void) => saveHabit(n.id, n.date, { done: true, qty: null }, ponow)),
    ];
    // Odhaczenia od i-tego; błąd zostawia „Ponów”, który dokończa resztę i kończy blok
    async function odhaczaj(od: number): Promise<void> {
      for (let i = od; i < odhaczenia.length; i++) {
        const ok = await odhaczenia[i]((aktualne) => {
          // Pozycja kliknięta później zostaje, jak jest; dalej idzie reszta
          if (mozna()) void odhaczaj(aktualne ? i : i + 1);
        });
        if (!ok) return;
      }
      await zakonczBlok();
    }
    async function zakonczBlok() {
      const n = niezrobione.length - c.checked.length;
      const cele = finishTargets({
        occurrences: data.occurrences,
        current: { key: b.key, blockId: b.blockId, categoryId: b.categoryId },
        today,
        nowMin: teraz,
      });
      const cel = c.rest === "tomorrow" ? cele.tomorrow : c.rest === "next" ? cele.next : null;
      const rest = n === 0 ? null : c.rest === "drop" ? ({ kind: "delete" } as const) : cel ? ({ kind: "move", to: { blockId: cel.blockId, date: cel.date } } as const) : null;
      const zadan = n === 1 ? "1 zadanie" : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 10 || n % 100 >= 20) ? `${n} zadania` : `${n} zadań`;
      const dopisek =
        n === 0 ? null : c.rest === "drop" ? `${zadan} usunięte` : cel ? `${zadan} → ${cel.day === addDays(today, 1) ? "jutro" : DNI_PELNE[weekdayOf(cel.day)].toLowerCase()}` : null;
      const jako = { partial: "częściowo zrobiony", done: "zrobiony", missed: "niezrobiony" }[c.status];
      await zapiszKoniec(b, c.status, rest, `${b.title} · ${jako}${dopisek ? ` · ${dopisek}` : ""}`, dopisek, () => {
        for (const id of c.checked) void zapiszZadanie(id, false);
        for (const n of nawyki) void saveHabit(n.id, n.date, { done: false, qty: n.qty });
      });
    }
    await odhaczaj(0);
  }

  // „Przedłuż o 15 min” (tylko to wystąpienie); „Cofnij” przywraca termin
  async function przedluz(b: TodayBlock) {
    const w = await extendOccurrence({ blockId: b.blockId, date: b.origDate }).catch(() => null);
    if (!w?.ok) {
      toast.error(w?.message ?? BLAD_ZAPISU, { action: { label: "Ponów", onClick: () => void przedluz(b) } });
      return;
    }
    oglos(`${b.title} · przedłużony do ${godz(b.startMin + b.durationMin + 15)}`, () =>
      void restoreOccurrence({ blockId: b.blockId, date: b.origDate, to: w.undo }).catch(() => null).then(poCofnieciu),
    );
    router.refresh();
  }

  // Szybkie „Przenieś” z wiersza: cały blok na wybraną propozycję; „Cofnij” wraca na stary termin ze starym statusem
  async function przeniesSzybko(b: TodayBlock, p: Proposal) {
    const prev = poprzedni(b);
    const w = await moveOccurrence({ blockId: b.blockId, date: b.origDate, to: { date: p.date, startMin: p.startMin }, scope: "all" }).catch(
      () => null,
    );
    if (!w?.ok) {
      toast.error(w?.message ?? BLAD_ZAPISU, { action: { label: "Ponów", onClick: () => void przeniesSzybko(b, p) } });
      return;
    }
    // Wystąpienie serii zachowuje klucz, blok jednorazowy dostaje nową datę
    const seria = data.occurrences.find((o) => o.key === b.key)?.recurring ?? false;
    oglos(`${b.title} → ${p.short}`, () =>
      void restoreOccurrence({
        blockId: b.blockId,
        date: seria ? b.origDate : p.date,
        to: { date: b.day, startMin: b.startMin, durationMin: b.durationMin },
        status: prev,
      })
        .catch(() => null)
        .then(poCofnieciu),
    );
    router.refresh();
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

  // Przeniesienie z okna: bez optymizmu, błąd zostawia okno otwarte. „Cofnij” tylko dla całego bloku
  // (wraca na stary termin ze starym statusem); same niezrobione zadania nie mają akcji odwrotnej.
  async function przenies(b: TodayBlock, to: { date: IsoDate; startMin: number }, scope: "all" | "rest") {
    const prev = poprzedni(b);
    const seria = data.occurrences.find((o) => o.key === b.key)?.recurring ?? false;
    const wynik = await moveOccurrence({ blockId: b.blockId, date: b.origDate, to, scope }).catch(() => null);
    if (!wynik?.ok) {
      toast.error(wynik?.message ?? BLAD_ZAPISU, { action: { label: "Ponów", onClick: () => void przenies(b, to, scope) } });
      return;
    }
    setPrzenoszony(null);
    oglos(
      `„${b.title}” przeniesione na ${slotShort(to.date, to.startMin, today, profile.clock)}`,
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

  // „Podsumuj dzień”: bloki i posiłki osobnymi zapisami, toast z „Cofnij” (statusy, przeniesienia i posiłki), odświeżenie.
  // Gdy jeden się nie uda, udany zostaje, a okno czeka na ponowienie reszty.
  async function zapiszPodsumowanie(wszystkie: Parameters<typeof saveDaySummary>[0]["items"], wybrane: MealChoice[]) {
    const [zapisBlokow, zapisPosilkow] = await Promise.all([
      wszystkie.length ? saveDaySummary({ items: wszystkie }).catch(() => null) : null,
      wybrane.length ? changeEntries(wybrane.map((m) => ({ op: "status", ...m }))).catch(() => null) : null,
    ]);
    const bladBlokow = wszystkie.length > 0 && !zapisBlokow?.ok ? (zapisBlokow?.message ?? BLAD_ZAPISU) : null;
    const bladPosilkow = wybrane.length > 0 && !zapisPosilkow?.ok ? (zapisPosilkow?.message ?? BLAD_ZAPISU) : null;
    const items = bladBlokow ? [] : wszystkie;
    const zapisanePosilki = zapisPosilkow?.ok ? wybrane : [];
    if (items.length + zapisanePosilki.length === 0) {
      toast.error(bladBlokow ?? bladPosilkow);
      return;
    }
    setPodsumowanie(bladBlokow ? "blocks" : bladPosilkow ? "meals" : null);
    const ile = (s: string) => items.filter((i) => i.status === s).length;
    const czesci = ([["done", "zrobione"], ["move", "przeniesione"], ["missed", "niezrobione"]] as const)
      .filter(([s]) => ile(s) > 0)
      .map(([s, t]) => `${ile(s)} ${t}`);
    for (const [s, t] of [["eaten", "posiłki zjedzone"], ["skipped", "pominięte"]] as const) {
      const n = zapisanePosilki.filter((m) => m.status === s).length;
      if (n > 0) czesci.push(`${t}: ${n}`);
    }
    // „Cofnij” cofa pełny stan: statusy na „do potwierdzenia”, przeniesione bloki na stary termin
    const cofniecia: (() => Promise<{ ok: boolean }>)[] = items.map((i) => {
      if (i.status !== "move" || !i.to) return () => setBlockStatus({ blockId: i.blockId, date: i.date, status: null, reason: null });
      const b = bloki.find((x) => x.blockId === i.blockId && x.origDate === i.date);
      const seria = data.occurrences.find((o) => o.key === b?.key)?.recurring ?? false;
      const nowa = i.to.date;
      const prev = b ? poprzedni(b) : null;
      return () =>
        b
          ? restoreOccurrence({
              blockId: i.blockId,
              date: seria ? i.date : nowa,
              to: { date: b.day, startMin: b.startMin, durationMin: b.durationMin },
              status: prev,
            })
          : Promise.resolve({ ok: true as const });
    });
    if (zapisPosilkow?.ok) cofniecia.push(() => undoEntries(zapisPosilkow.undo));
    if (bladBlokow) toast.error(`Posiłki zapisane. Bloki: ${bladBlokow}`);
    if (bladPosilkow) toast.error(`Bloki zapisane. Posiłki: ${bladPosilkow}`);
    oglos(`Zapisano podsumowanie: ${czesci.join(", ")}`, () =>
      void Promise.all(cofniecia.map((c) => c().catch(() => null))).then((wyniki) => {
        if (wyniki.some((w) => !w?.ok)) toast.error(BLAD_ZAPISU);
        router.refresh();
      }),
    );
    router.refresh();
  }

  return (
    <>
      <div data-testid="web-dzis" className="flex min-w-0 flex-1 flex-col">
        {/* Pasek górny (.top): okruszki, zegar ze strefą, dzwonek, zakres tygodnia i „Dodaj blok” */}
        <ModuleHeader
          title="Dziś"
          webBefore={
            <span className="mr-1 inline-flex items-center gap-1.5 text-[13px] leading-[18px] text-[#52525b] tabular-nums">
              <Clock size={14} aria-hidden="true" />
              {`${zegar} · ${miasto}`}
            </span>
          }
          webAction={
            <>
              <Button asChild variant="outline" className={BTN_OBW}>
                <Link href="/kalendarz">
                  <CalendarDays size={15} aria-hidden="true" />
                  {zakresTygodnia}
                </Link>
              </Button>
              {noweKonto ? (
                <Button onClick={() => otworzNowyBlok()} className={BTN_P}>
                  <Plus size={15} aria-hidden="true" />
                  Dodaj blok
                </Button>
              ) : (
                <AddButton
                  onBlock={() => otworzNowyBlok()}
                  onWindow={setOkno}
                  onHabit={() => setNowyNawyk(true)}
                  onGym={() => void wpiszTrening()}
                />
              )}
            </>
          }
        />

        {/* .page: padding 24/28/40, sekcje co 16 px */}
        <div className="box-border flex w-full flex-col gap-4 px-7 pt-6 pb-10">
          {/* 01 · nagłówek (.mh) */}
          <div className="flex animate-[rh-rise_.5s_cubic-bezier(.16,1,.3,1)_both] items-end justify-between gap-4">
            <div>
              <span className="kk">
                :: 01 · Dziś · tydz. {isoWeekNumber(today)} · {noweKonto ? "nowe konto" : `dzień ${dzienTygodnia} z 7`}
              </span>
              <h1 className="m-0 mt-1.5 font-[family-name:var(--font-dm-sans)] text-[44px] leading-[46px] font-medium tracking-[-.04em]">
                {noweKonto ? `Cześć, ${name}!` : `${DNI_PELNE[dzien]} ${today.slice(8)}.${today.slice(5, 7)}`}
                <span className="text-[#8a8a86]"> / {zegar}</span>
              </h1>
              {noweKonto && (
                <p className="m-0 mt-1 text-[#52525b]">
                  {ulozony
                    ? "Dzień jest ułożony. Możesz zaczynać."
                    : jutro
                      ? "Jutro masz już ułożone. Dziś możesz odpocząć."
                      : "Kilka kroków i ten ekran pokaże Twój dzień."}
                </p>
              )}
            </div>
            {!noweKonto && (
              <Button
                variant={tryb.mode === "evening" && doDecyzji > 0 ? "default" : "outline"}
                className={tryb.mode === "evening" && doDecyzji > 0 ? BTN_P : BTN_OBW}
                aria-haspopup="dialog"
                onClick={() => setPodsumowanie("all")}
              >
                Podsumuj dzień
                <span className="kk ml-1">{doDecyzji}</span>
              </Button>
            )}
          </div>

          <div className="animate-[rh-rise_.5s_cubic-bezier(.16,1,.3,1)_both] [animation-delay:40ms]">
            <Readouts data={data} blocks={bloki} empty={noweKonto} />
          </div>

          {/* Po ukryciu lista zostaje w drzewie, żeby pokazać pasek z „Pokaż” */}
          <FirstStepsSlot show={listaKrokow}>
            <div className={cn("animate-[rh-rise_.5s_cubic-bezier(.16,1,.3,1)_both] [animation-delay:80ms]", ulozony && "order-1")}>
              <FirstSteps done={data.firstSteps.done} onOpen={otworzKrok} num={ulozony ? "03" : "02"} />
            </div>
          </FirstStepsSlot>

          {trip && wWyjezdzie && <TripDayCard trip={trip} nowMin={teraz} />}

          <div className="animate-[rh-rise_.5s_cubic-bezier(.16,1,.3,1)_both] [animation-delay:80ms]">
            <DayFlow
              rows={wiersze}
              bar={flowBar(wiersze, teraz)}
              summary={lgSum(liczby, wWyjezdzie)}
              nowMin={teraz}
              timezone={timezone}
              clock={profile.clock}
              today={today}
              tasks={data.tasks}
              projectTasks={data.projectTasks}
              habitItems={nawykiBlokow}
              progress={data.progress ?? []}
              categories={data.categories}
              busy={zajete}
              notes={dopiski}
              num={ulozony ? "02" : nr(2)}
              empty={tryb.mode === "new"}
              skipped={
                trip && wWyjezdzie && trip.skipped.length > 0
                  ? { names: [...new Set(trip.skipped.map((s) => s.title))].join(", "), href: `/podroze/${trip.trip.data.trip.id}?okno=edycja` }
                  : null
              }
              onAdd={() => otworzNowyBlok()}
              banner={
                ulozony && pierwszy && data.firstSteps.done.push === false ? (
                  <ReminderPrompt title={pierwszy.title} />
                ) : tryb.mode === "evening" ? (
                  <EveningBanner
                    clock={zegar}
                    pending={liczby.pending}
                    meals={posilki.length}
                    tomorrow={jutro ? { time: godz(jutro.startMin), title: jutro.title } : null}
                    onSummary={() => setPodsumowanie("all")}
                  />
                ) : tryb.mode === "free" ? (
                  // Belka tylko w dniu bez bloków: po dodaniu bloku znika, cofnięcie jest w toaście
                  <FreeDayBanner
                    today={today}
                    nowMin={teraz}
                    clock={profile.clock}
                    blocks={bloki}
                    occurrences={data.occurrences}
                    habits={data.habits}
                    checks={data.checks}
                    weekStart={profile.weekStart}
                    categories={data.categories}
                    templates={templateBlocks(data.occurrences, today)}
                    weekdayName={DNI_PELNE[dzien]}
                    onAdd={() => otworzNowyBlok()}
                  />
                ) : null
              }
              onToggleHabit={odhaczNawyk}
              onToggleTask={odhaczZadanie}
              onConfirm={(b) => void naStatus(b, "done")}
              onReject={(b) => setPrzenoszony({ block: b })}
              onFinish={zakoncz}
              onExtend={(b) => void przedluz(b)}
              onSkip={(b) => void naStatus(b, "missed")}
              onMove={(b, p) => void przeniesSzybko(b, p)}
              onLater={(key) => {
                setPozniej((p) => [...p, key]);
                oglos("Później zapytamy ponownie", null);
              }}
            />
          </div>

          <div className={cn(ulozony && "order-2")}>
            <TodayLower
              data={data}
              blocks={bloki}
              nowMin={teraz}
              evening={tryb.mode === "evening"}
              busy={zajete}
              fresh={noweKonto}
              onToggleHabit={(habitId, qty) => odhaczNawyk(habitId, today, qty)}
              onCreateHabit={() => setNowyNawyk(true)}
              onSleep={() => setOkno("sen")}
              onMove={(block, own) => setPrzenoszony({ block, own })}
            />
          </div>
        </div>
      </div>

      {konczony && (
        <FinishDialog
          block={konczony.block}
          tasks={konczony.tasks}
          projectTasks={data.projectTasks}
          habits={konczony.habits}
          progress={data.progress ?? []}
          total={konczony.total}
          leftSec={konczony.leftSec}
          targets={finishTargets({
            occurrences: data.occurrences,
            current: { key: konczony.block.key, blockId: konczony.block.blockId, categoryId: konczony.block.categoryId },
            today,
            nowMin: teraz,
          })}
          onSubmit={(c) => void zakonczZOkna(c)}
          onClose={() => setKonczony(null)}
        />
      )}
      {przenoszony && (
        <MoveDialog
          block={przenoszony.block}
          busy={zajete}
          today={today}
          nowMin={teraz}
          clock={profile.clock}
          categoryName={data.categories.find((c) => c.id === przenoszony.block.categoryId)?.name ?? null}
          initialOwn={przenoszony.own}
          onLeave={(reason) => zostaw(przenoszony.block, reason)}
          onMove={(to, scope) => przenies(przenoszony.block, to, scope)}
          onClose={() => setPrzenoszony(null)}
        />
      )}
      {podsumowanie && (
        <DaySummaryDialog
          blocks={podsumowanie === "meals" ? [] : bloki}
          meals={podsumowanie === "blocks" ? [] : posilki}
          busy={zajete}
          today={today}
          nowMin={teraz}
          clock={profile.clock}
          evening={tryb.mode === "evening"}
          categories={data.categories}
          onSave={zapiszPodsumowanie}
          onClose={() => setPodsumowanie(null)}
        />
      )}
      <AddDialogs
        data={data}
        zegar={zegar}
        okno={okno}
        setOkno={setOkno}
        nowyBlok={nowyBlok}
        setNowyBlok={setNowyBlok}
        nowyNawyk={nowyNawyk}
        setNowyNawyk={setNowyNawyk}
      />
    </>
  );
}

// Raz pokazana lista zostaje zamontowana do odświeżenia strony (pasek „Pokaż” po ukryciu)
function FirstStepsSlot({ show, children }: { show: boolean; children: React.ReactNode }) {
  const [byla, setByla] = useState(show);
  if (show && !byla) setByla(true);
  return byla ? children : null;
}
