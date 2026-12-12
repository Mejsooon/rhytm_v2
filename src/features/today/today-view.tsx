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
import { createGymSession } from "@/features/sport/actions";
import { sportStatus } from "@/features/sport/model";
import { toggleTask } from "@/features/tasks/actions";
import { formatClockTime, timezoneOptions } from "@/lib/time/timezones";
import { DayFlow, przedCzasem } from "./day-flow";
import { DaySummaryDialog } from "./day-summary-dialog";
import { FinishDialog, type FinishChoice } from "./finish-dialog";
import { FirstSteps } from "./first-steps";
import { dayCounts, finishTargets, flowBar, flowMode, flowRows, lgSum, templateBlocks } from "./flow-model";
import { EveningBanner, FreeDayBanner } from "./free-day";
import type { TodayData } from "./load-today";
import { MoveDialog } from "./move-dialog";
import { takeQuickRequest, type QuickAction } from "./quick-request";
import { Readouts } from "./readouts";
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
import type { TodaySubscriptions } from "./subscriptions-summary";
import { AddButton, AddDialogs, type AddWindow } from "./today-add";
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
  subscriptions = null,
}: {
  data: TodayData;
  name: string;
  // ?szybko=… (⌘K, skróty, ekran Szukaj): od razu otwiera okno
  openOnLoad?: QuickAction | null;
  // Karta „Odnowienie”: dane, „empty” (moduł bez aktywnych) albo null (moduł ukryty / brak)
  subscriptions?: TodaySubscriptions | "empty" | null;
}) {
  const router = useRouter();
  // Dane z optymistycznymi zmianami: statusy bloków, zadania i odhaczenia nawyków zmieniają od razu cały ekran
  const { data, applyOptimistic, toggleHabit } = useTodayStore(daneSerwera);
  const { profile, today } = data;
  const { timezone } = profile;

  // Jeden zegar dla całego ekranu: start z wartości serwera (ten sam HTML przy hydratacji), potem na początku
  // każdej pełnej minuty w strefie profilu; nowa wartość z serwera (odświeżenie) zastępuje zegar.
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
      if (todayIso(timezone) !== today) {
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
  }, [timezone, today, router]);
  // Okno dodawania otwarte z menu, skrótu albo adresu
  const [okno, setOkno] = useState<AddWindow>(null);
  // Otwarte okno nowego bloku (dane startowe) albo null
  const [nowyBlok, setNowyBlok] = useState<BlockDialogInitial | null>(null);
  // Otwarte okno nowego nawyku
  const [nowyNawyk, setNowyNawyk] = useState(false);
  // Okno „Zostaw albo przenieś” (blok i ewentualny własny termin z „Zaproponuj termin”) i okno „Podsumuj dzień”
  const [przenoszony, setPrzenoszony] = useState<{ block: TodayBlock; own?: { date: IsoDate; startMin: number } } | null>(null);
  const [podsumowanie, setPodsumowanie] = useState(false);
  // Okno „Zakończyć „{blok}”?”: blok, niezrobione zadania z chwili otwarcia, sekundy do końca
  const [konczony, setKonczony] = useState<{
    block: TodayBlock;
    tasks: TodayData["tasks"];
    total: number;
    leftSec: number;
  } | null>(null);
  // Dopiski w „co dalej” po akcji z tej sesji („2 zadania → jutro”), po kluczu wystąpienia
  const [dopiski, setDopiski] = useState<Record<string, string>>({});
  // „Później” w trybie „koniec bloku”: klucze bloków, o które zapytamy ponownie (do przeładowania strony)
  const [pozniej, setPozniej] = useState<string[]>([]);
  // Rutyny oznaczone automatycznie w tej sesji: klucz wystąpienia → status sprzed (odznaczenie zadania go przywraca).
  // Ref, nie stan: odznaczenie może przyjść, zanim zapis „zrobione” wróci z serwera.
  const autoRutyny = useRef(new Map<string, PrevStatus | null>());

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

  // Pusty trening od teraz: sesja i od razu dziennik siłowni (menu zamyka się przy kliknięciu,
  // więc nie ma jak kliknąć dwa razy)
  async function rozpocznijTrening() {
    const min = minutesNow(timezone);
    const start = `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;
    const wynik = await createGymSession({ date: todayIso(timezone), start }).catch(() => null);
    if (wynik?.ok && wynik.id) router.push(`/sport/trening/${wynik.id}`);
    else toast.error(BLAD_ZAPISU);
  }

  // Zegar i miasto ze strefy profilu (pasek górny), zakres tygodnia z linkiem do kalendarza
  const miasto =
    timezoneOptions(new Date(), timezone).find((o) => o.value === timezone)?.city ??
    timezone.split("/").pop()!.replace(/_/g, " ");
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
      window.setTimeout(() => window.dispatchEvent(new CustomEvent("rhytm:szybko", { detail: { tekst: prosba ?? "" } })));
    } else if (openOnLoad === "aktywnosc" || openOnLoad === "bieg" || openOnLoad === "sen") {
      setOkno(openOnLoad);
    } else if (openOnLoad === "nawyk") {
      setNowyNawyk(true);
    } else if (prosba !== null) {
      // Trening zapisuje się od razu, więc tylko na prośbę z aplikacji, nie z samego adresu
      void rozpocznijTrening();
    }
    /* eslint-enable react-hooks/set-state-in-effect */
    router.replace("/dzis");
    // otworzNowyBlok i rozpocznijTrening czytają tylko strefę profilu i zawsze aktualny zegar
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openOnLoad]);

  // Krok z listy „Pierwsze kroki” bez własnej strony otwiera okno na Dziś
  function otworzKrok(krok: "blok" | "nawyk" | "trening") {
    if (krok === "blok") otworzNowyBlok();
    else if (krok === "nawyk") setNowyNawyk(true);
    else setOkno("bieg");
  }

  // Lista „Pierwsze kroki” i układ nowego konta (CMEmptyToday): lista widoczna i brak statystyk
  const listaKrokow =
    !data.firstSteps.hidden && !Object.values(data.firstSteps.done).every(Boolean);
  // Web pokazuje 5 kroków (bez „strona”), więc nowe konto liczy się z tych samych 5
  const noweKonto =
    !data.firstSteps.hidden &&
    Object.entries(data.firstSteps.done).some(([k, v]) => k !== "strona" && !v) &&
    !data.hasStats;

  const dzien = weekdayOf(today);
  const koniecTygodnia = addDays(data.weekStartDate, 6);
  const zakresTygodnia = `${Number(data.weekStartDate.slice(8))}–${Number(koniecTygodnia.slice(8))} ${MIESIACE_KROTKO[Number(koniecTygodnia.slice(5, 7)) - 1]}`;
  const dzienTygodnia = Math.round((Date.parse(today) - Date.parse(data.weekStartDate)) / 86_400_000) + 1;
  const godz = (min: number) => formatClockTime(Math.floor(min / 60) % 24, min % 60, profile.clock);

  // Statusy wystąpień z (optymistycznych) statusów i zadań, na bieżącym zegarze
  const bloki = buildTodayBlocks({
    occurrences: data.occurrences,
    tasks: data.tasks,
    statuses: data.statuses,
    today,
    nowMin: teraz,
    since: data.statusSince,
  });
  const liczby = dayCounts(bloki, today);
  const tryb = flowMode({
    blocks: bloki,
    today,
    nowMin: teraz,
    isNew: !data.hasStats && data.habits.length === 0,
    confirmAsk: profile.confirmAsk,
    eveningSummary: profile.eveningSummary,
    eveningSummaryMin: profile.eveningSummaryMin,
  });
  const wiersze = flowRows({
    blocks: bloki,
    categories: data.categories,
    habits: data.habits,
    checks: data.checks,
    sleepLogs: data.sleepLogs,
    sleepGoalMin: profile.sleepGoalMin,
    sleepBedtime: profile.sleepBedtime,
    today,
    nowMin: teraz,
    timezone,
    clock: profile.clock,
    mode: tryb.mode,
    endedKey: tryb.endedKey && !pozniej.includes(tryb.endedKey) ? tryb.endedKey : null,
  }).map((r) => (pozniej.includes(r.key) && r.state === "pending" ? { ...r, next: "potwierdź później" } : r));

  // Zajęte terminy do propozycji: inne wystąpienia bloków i treningi
  const zajete: Busy[] = [
    ...data.occurrences
      .filter((o) => o.key !== przenoszony?.block.key)
      .map((o) => ({ day: o.date, startMin: o.startMin, endMin: o.startMin + o.durationMin })),
    ...data.sportItems
      .filter((i) => sportStatus(i, { today, nowMin: teraz }) !== "missed")
      .map((i) => ({ day: i.date, startMin: i.startMin, endMin: i.startMin + i.durationMin })),
  ];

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

  // Odhaczenie zadania. Ustawienie „Rutyny oznaczaj automatycznie”: ostatnie zadanie trwającego albo czekającego
  // bloku cyklicznego daje „zrobione” z toastem i „Cofnij”; odznaczenie zadania zdejmuje ten status.
  async function odhaczZadanie(taskId: string, done: boolean) {
    const t = data.tasks.find((z) => z.id === taskId);
    const b = t && bloki.find((x) => x.blockId === t.block_id && x.origDate === t.occurrence_date);
    const cykliczny = b && data.occurrences.some((o) => o.key === b.key && o.recurring);
    const rutyna =
      done &&
      profile.autoRoutines &&
      b &&
      cykliczny &&
      (b.status === "running" || b.status === "pending") &&
      !t.done &&
      b.tasksTotal - b.tasksDone === 1
        ? b
        : null;
    const ok = await applyOptimistic(
      (d) => ({ ...d, tasks: d.tasks.map((z) => (z.id === taskId ? { ...z, done } : z)) }),
      () => toggleTask({ id: taskId, done }),
    );
    if (!ok || !b) return;
    const mapa = autoRutyny.current;
    if (!done && mapa.has(b.key) && b.status === "done") {
      const prev = mapa.get(b.key);
      mapa.delete(b.key);
      void zapiszStatus(b, prev?.status ?? null, prev?.reason ?? null);
      return;
    }
    if (!rutyna) return;
    const prev = poprzedni(rutyna);
    const tekst = `${rutyna.title}${rutyna.day < today ? " (wczoraj)" : ""} · zrobione automatycznie`;
    const poSukcesie = () => {
      mapa.set(rutyna.key, prev);
      oglos(tekst, () => {
        mapa.delete(rutyna.key);
        void zapiszStatus(rutyna, prev?.status ?? null, prev?.reason ?? null);
      });
    };
    // Wpis przed zapisem: odznaczenie w trakcie zapisu też zdejmie status
    mapa.set(rutyna.key, prev);
    if (!(await zapiszStatus(rutyna, "done", null, poSukcesie))) {
      mapa.delete(rutyna.key);
      return;
    }
    // Odznaczone w trakcie zapisu: status już cofnięty, bez toastu
    if (mapa.has(rutyna.key)) poSukcesie();
  }

  // „Zakończ”: wszystkie zadania zrobione → od razu, inaczej okno „Zakończyć…?”
  function zakoncz(b: TodayBlock, leftSec: number) {
    const zadania = data.tasks.filter((t) => t.block_id === b.blockId && t.occurrence_date === b.origDate);
    const niezrobione = zadania.filter((t) => !t.done);
    if (niezrobione.length === 0) {
      void zapiszKoniec(b, "done", null, `${b.title} · zrobione, ${przedCzasem(leftSec)}`, null);
    } else {
      setKonczony({ block: b, tasks: niezrobione, total: zadania.length, leftSec });
    }
  }

  // finishBlock z optymistycznym statusem; „Cofnij” → undoFinishBlock
  async function zapiszKoniec(
    b: TodayBlock,
    status: "done" | "partial" | "missed",
    rest: Parameters<typeof finishBlock>[0]["rest"],
    tekst: string,
    dopisek: string | null,
    // Zadania odhaczone w oknie „Zakończyć…?”: „Cofnij” je odznacza
    odhaczone: string[] = [],
  ) {
    // Pudełko na wynik akcji z wnętrza applyOptimistic
    const wynik: { v: Awaited<ReturnType<typeof finishBlock>> | null } = { v: null };
    // Reszta po udanym zapisie (też po „Ponów”): dopisek, toast z „Cofnij”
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
        for (const id of odhaczone) {
          void applyOptimistic(
            (d) => ({ ...d, tasks: d.tasks.map((t) => (t.id === id ? { ...t, done: false } : t)) }),
            () => toggleTask({ id, done: false }),
          );
        }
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
      poSukcesie,
    );
    if (!udane) return;
    poSukcesie();
  }

  // Zatwierdzenie okna „Zakończyć…?”: najpierw zadania odhaczone w oknie, potem status i reszta zadań
  async function zakonczZOkna(c: FinishChoice) {
    if (!konczony) return;
    const { block: b, tasks: niezrobione } = konczony;
    setKonczony(null);
    // Odhaczenia od i-tego; błąd zostawia „Ponów”, który dokończa resztę i kończy blok
    async function odhaczaj(od: number): Promise<void> {
      for (let i = od; i < c.checked.length; i++) {
        const id = c.checked[i];
        const ok = await applyOptimistic(
          (d) => ({ ...d, tasks: d.tasks.map((t) => (t.id === id ? { ...t, done: true } : t)) }),
          () => toggleTask({ id, done: true }),
          () => void odhaczaj(i + 1),
        );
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
      await zapiszKoniec(b, c.status, rest, `${b.title} · ${jako}${dopisek ? ` · ${dopisek}` : ""}`, dopisek, c.checked);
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

  // „Podsumuj dzień”: zapis, toast z „Cofnij” (statusy i przeniesienia), odświeżenie
  async function zapiszPodsumowanie(items: Parameters<typeof saveDaySummary>[0]["items"]) {
    const wynik = await saveDaySummary({ items }).catch(() => null);
    if (!wynik?.ok) {
      toast.error(wynik?.message ?? BLAD_ZAPISU);
      return;
    }
    setPodsumowanie(false);
    const ile = (s: string) => items.filter((i) => i.status === s).length;
    const czesci = ([["done", "zrobione"], ["move", "przeniesione"], ["missed", "niezrobione"]] as const)
      .filter(([s]) => ile(s) > 0)
      .map(([s, t]) => `${ile(s)} ${t}`);
    // „Cofnij” cofa pełny stan: statusy na „do potwierdzenia”, przeniesione bloki na stary termin
    const cofniecia = items.map((i) => {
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
                  onGym={() => void rozpocznijTrening()}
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
                <span className="text-[#b4b4b0]"> / {zegar}</span>
              </h1>
              {noweKonto && <p className="m-0 mt-1 text-[#52525b]">Kilka kroków i ten ekran pokaże Twój dzień.</p>}
            </div>
            {!noweKonto && (
              <Button
                variant={tryb.mode === "evening" && liczby.pending > 0 ? "default" : "outline"}
                className={tryb.mode === "evening" && liczby.pending > 0 ? BTN_P : BTN_OBW}
                aria-haspopup="dialog"
                onClick={() => setPodsumowanie(true)}
              >
                Podsumuj dzień
                <span className="kk ml-1">{liczby.pending}</span>
              </Button>
            )}
          </div>

          <div className="animate-[rh-rise_.5s_cubic-bezier(.16,1,.3,1)_both] [animation-delay:40ms]">
            <Readouts data={data} blocks={bloki} empty={noweKonto} />
          </div>

          {/* Po ukryciu lista zostaje w drzewie, żeby pokazać pasek z „Pokaż” */}
          <FirstStepsSlot show={listaKrokow}>
            <div className="animate-[rh-rise_.5s_cubic-bezier(.16,1,.3,1)_both] [animation-delay:80ms]">
              <FirstSteps done={data.firstSteps.done} onOpen={otworzKrok} />
            </div>
          </FirstStepsSlot>

          <div className="animate-[rh-rise_.5s_cubic-bezier(.16,1,.3,1)_both] [animation-delay:80ms]">
            <DayFlow
              rows={wiersze}
              bar={flowBar(wiersze, teraz)}
              summary={lgSum(liczby)}
              nowMin={teraz}
              timezone={timezone}
              clock={profile.clock}
              today={today}
              tasks={data.tasks}
              categories={data.categories}
              busy={zajete}
              notes={dopiski}
              num={nr(2)}
              empty={tryb.mode === "new"}
              onAdd={() => otworzNowyBlok()}
              banner={
                tryb.mode === "evening" ? (
                  <EveningBanner
                    clock={zegar}
                    pending={liczby.pending}
                    tomorrow={jutro ? { time: godz(jutro.startMin), title: jutro.title } : null}
                    onSummary={() => setPodsumowanie(true)}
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
                    categories={data.categories}
                    templates={templateBlocks(data.occurrences, today)}
                    weekdayName={DNI_PELNE[dzien]}
                    onAdd={() => otworzNowyBlok()}
                  />
                ) : null
              }
              onToggleHabit={(habitId) => void toggleHabit(habitId, today)}
              onToggleTask={(taskId, done) => void odhaczZadanie(taskId, done)}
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

          <TodayLower
            data={data}
            blocks={bloki}
            nowMin={teraz}
            evening={tryb.mode === "evening"}
            busy={zajete}
            fresh={noweKonto}
            subscriptions={subscriptions}
            onToggleHabit={(habitId) => void toggleHabit(habitId, today)}
            onCreateHabit={() => setNowyNawyk(true)}
            onSleep={() => setOkno("sen")}
            onMove={(block, own) => setPrzenoszony({ block, own })}
          />
        </div>
      </div>

      {konczony && (
        <FinishDialog
          block={konczony.block}
          tasks={konczony.tasks}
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
          blocks={bloki}
          busy={zajete}
          today={today}
          nowMin={teraz}
          clock={profile.clock}
          evening={tryb.mode === "evening"}
          categories={data.categories}
          onSave={zapiszPodsumowanie}
          onClose={() => setPodsumowanie(false)}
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
