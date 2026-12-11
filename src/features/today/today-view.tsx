"use client";

// Ekran Dziś wg „Rhytm Data Design” (CMTodayFlow, spec makiety §1–3): pasek górny, nagłówek „:: 01 · Dziś”
// z „Podsumuj dzień N”, sześć kart odczytu, „02 · Przebieg dnia” (tabela bloków, nawyków i snu), poniżej
// nawyki na dziś i karty boczne. Statusy i zadania zmieniają się optymistycznie; każda akcja ma toast z „Cofnij”.
import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CalendarDays, ChevronDown, Clock, Plus } from "lucide-react";
import { MotionConfig, useReducedMotion } from "motion/react";
import { toast } from "sonner";

import { ActionPopover, Kbd, MENU_ITEM } from "@/components/controls";
import { todayIso, type IsoDate } from "@/components/controls/calendar-math";
import { Button } from "@/components/ui/button";
import { ModuleHeader } from "@/components/shell/module-header";
import {
  BlockDialog,
  type BlockDialogInitial,
} from "@/features/calendar/block-dialog";
import { minutesNow } from "@/features/calendar/load-calendar";
import { DNI_PELNE } from "@/features/calendar/pl";
import { addDays, isoWeekNumber, weekdayOf } from "@/features/calendar/view-range";
import { HabitDialog } from "@/features/habits/habit-dialog";
import { SleepDialog } from "@/features/habits/sleep-dialog";
import { createGymSession } from "@/features/sport/actions";
import { activityKinds } from "@/features/sport/activities";
import { ActivityDialog } from "@/features/sport/activity-dialog";
import { RunDialog } from "@/features/sport/run-dialog";
import { toggleTask } from "@/features/tasks/actions";
import { formatClockTime, timezoneOptions } from "@/lib/time/timezones";
import { DayFlow, FinishDialog, przedCzasem, type FinishChoice } from "./day-flow";
import { DaySummaryDialog } from "./day-summary-dialog";
import { FirstSteps } from "./first-steps";
import { dayCounts, finishTargets, flowBar, flowMode, flowRows, lgSum } from "./flow-model";
import { weekInsight } from "./insight-model";
import type { TodayData } from "./load-today";
import { todayHabits } from "./model";
import { MoveDialog } from "./move-dialog";
import { QuickAddDialog } from "./quick-add-dialog";
import { takeQuickRequest, type QuickAction } from "./quick-request";
import { Readouts } from "./readouts";
import { InsightCard, RenewalCard, TipCard } from "./side-cards";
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
import { TodayHabits } from "./today-habits";
import { useTodayStore } from "./use-today-store";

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
  // Ograniczony ruch: karty od razu w stanie końcowym (nie zmienia renderu, więc bez rozjazdu z SSR)
  const bezRuchu = useReducedMotion();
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
  // Menu „Więcej sposobów dodawania” i okno z niego otwarte
  const [menu, setMenu] = useState(false);
  const [okno, setOkno] = useState<"szybko" | "bieg" | "aktywnosc" | "sen" | null>(null);
  // Skrót Ctrl/⌘+Shift+K: „Szybko dodaj”
  useEffect(() => {
    const klawisz = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && !e.altKey && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOkno("szybko");
      }
    };
    window.addEventListener("keydown", klawisz);
    return () => window.removeEventListener("keydown", klawisz);
  }, []);

  // Tekst z „Szybko dodaj „…”” w oknie szukania
  const [tekstSzybki, setTekstSzybki] = useState("");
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

  const pozycje: [string, () => void][] = [
    ["Szybko dodaj…", () => setOkno("szybko")],
    ["Zapisz bieg", () => setOkno("bieg")],
    ["Rozpocznij trening", () => void rozpocznijTrening()],
    ["Dodaj aktywność", () => setOkno("aktywnosc")],
    ["Zapisz sen", () => setOkno("sen")],
    ["Nowy nawyk", () => setNowyNawyk(true)],
  ];

  // Zegar i miasto ze strefy profilu (pasek górny), zakres tygodnia z linkiem do kalendarza
  const miasto =
    timezoneOptions(new Date(), timezone).find((o) => o.value === timezone)?.city ??
    timezone.split("/").pop()!.replace(/_/g, " ");
  const zegar = `${String(Math.floor(teraz / 60)).padStart(2, "0")}:${String(teraz % 60).padStart(2, "0")}`;

  const przyciskNowyBlok = (
    // Przycisk dzielony „Dodaj blok” + strzałka z menu (makieta: .btn.p)
    <div className="flex">
      <Button onClick={() => otworzNowyBlok()} className={`${BTN_P} rounded-r-none`}>
        <Plus size={15} aria-hidden="true" />
        Dodaj blok
      </Button>
      <ActionPopover
        open={menu}
        onOpenChange={setMenu}
        align="end"
        width={240}
        className="p-1"
        trigger={
          <Button aria-label="Więcej sposobów dodawania" className={`${BTN_P} w-8 rounded-l-none border-l border-l-white/20 px-0 has-[>svg]:px-0`}>
            <ChevronDown size={16} aria-hidden="true" />
          </Button>
        }
      >
        {pozycje.map(([nazwa, akcja], i) => (
          <button
            key={nazwa}
            type="button"
            className={MENU_ITEM}
            onClick={() => {
              setMenu(false);
              akcja();
            }}
          >
            {nazwa}
            {i === 0 && <Kbd className="ml-auto">Ctrl⇧K</Kbd>}
          </button>
        ))}
      </ActionPopover>
    </div>
  );

  const profilSportu = {
    timezone,
    weekStart: profile.weekStart,
    clock: profile.clock,
    weightKg: profile.weightKg,
    workoutsGoalOn: profile.workoutsGoalOn,
    weeklyWorkoutsGoal: profile.weeklyWorkoutsGoal,
    kmGoalOn: profile.kmGoalOn,
    weeklyKmGoal: profile.weeklyKmGoal,
  };
  const zamknij = () => {
    setOkno(null);
    router.refresh();
  };

  // ?szybko=…: otwieramy okno (także gdy widok już działa), a potem czyścimy adres, żeby odświeżenie
  // ani „wstecz” nie otwierały go drugi raz.
  useEffect(() => {
    if (!openOnLoad) return;
    const prosba = takeQuickRequest();
    /* eslint-disable react-hooks/set-state-in-effect -- otwarcie okna jest reakcją na parametr adresu */
    if (openOnLoad === "blok") {
      otworzNowyBlok();
    } else if (openOnLoad === "dodaj") {
      if (prosba !== null) setTekstSzybki(prosba);
      setOkno("szybko");
    } else if (openOnLoad === "aktywnosc") {
      setOkno("aktywnosc");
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

  const oknoBloku = nowyBlok && (
    <BlockDialog
      mode="create"
      initial={nowyBlok}
      categories={data.categories}
      clock={profile.clock}
      weekStart={profile.weekStart}
      today={today}
      onSaved={() => {
        setNowyBlok(null);
        // Akcje bloku odświeżają tylko /kalendarz, więc Dziś pobiera dane sam
        router.refresh();
      }}
      onCancel={() => setNowyBlok(null)}
      // „Cofnij” w toaście usunął blok: Dziś pobiera dane sam
      onUndone={() => router.refresh()}
    />
  );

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
  const tryb = flowMode({ blocks: bloki, today, nowMin: teraz, isNew: !data.hasStats && data.habits.length === 0 });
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
    endedKey: tryb.endedKey,
  });

  // Zajęte terminy do propozycji: inne wystąpienia bloków i treningi
  const zajete: Busy[] = [
    ...data.occurrences
      .filter((o) => o.key !== przenoszony?.block.key)
      .map((o) => ({ day: o.date, startMin: o.startMin, endMin: o.startMin + o.durationMin })),
    ...data.sportItems.map((i) => ({ day: i.date, startMin: i.startMin, endMin: i.startMin + i.durationMin })),
  ];

  // „Wniosek tygodnia”: „Zaproponuj termin” tylko, gdy blok ma zaplanowane wystąpienie w 7 dniach
  const wniosek = weekInsight(bloki, today);
  const doPrzeniesienia = wniosek?.blockId
    ? (bloki
        .filter((b) => b.blockId === wniosek.blockId && b.status === "planned" && b.day <= addDays(today, 6))
        .sort((a, b) => (a.day === b.day ? a.startMin - b.startMin : a.day < b.day ? -1 : 1))[0] ?? null)
    : null;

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
  function zapiszStatus(b: TodayBlock, status: "done" | "partial" | "missed" | null, reason: MissReason | null) {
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
    );
  }

  // ✓ przy bloku do potwierdzenia albo „Pomiń blok” z menu „⋯”
  async function naStatus(b: TodayBlock, status: "done" | "missed") {
    const prev = poprzedni(b);
    if (!(await zapiszStatus(b, status, null))) return;
    const tekst =
      status === "missed" ? `${b.title} · pominięty` : `${b.title}${b.day < today ? " (wczoraj)" : ""} · zrobione`;
    oglos(tekst, () => void zapiszStatus(b, prev?.status ?? null, prev?.reason ?? null));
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
    const udane = await applyOptimistic(
      (d) => ({
        ...d,
        statuses: [
          ...d.statuses.filter((w) => !(w.blockId === b.blockId && w.date === b.origDate)),
          { blockId: b.blockId, date: b.origDate, status, reason: null, moves: b.moves, movedAt: b.movedAt, decidedAt: new Date().toISOString() },
        ],
      }),
      async () => (wynik.v = await finishBlock({ blockId: b.blockId, date: b.origDate, status, rest })),
    );
    const w = wynik.v;
    if (!udane || !w?.ok) return;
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
    // Zadania mogły się przenieść albo zniknąć
    if (rest) router.refresh();
  }

  // Zatwierdzenie okna „Zakończyć…?”: najpierw zadania odhaczone w oknie, potem status i reszta zadań
  async function zakonczZOkna(c: FinishChoice) {
    if (!konczony) return;
    const { block: b, tasks: niezrobione } = konczony;
    setKonczony(null);
    for (const id of c.checked) {
      const ok = await applyOptimistic(
        (d) => ({ ...d, tasks: d.tasks.map((t) => (t.id === id ? { ...t, done: true } : t)) }),
        () => toggleTask({ id, done: true }),
      );
      if (!ok) return;
    }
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

  // „Przedłuż o 15 min” (tylko to wystąpienie); „Cofnij” przywraca termin
  async function przedluz(b: TodayBlock) {
    const w = await extendOccurrence({ blockId: b.blockId, date: b.origDate }).catch(() => null);
    if (!w?.ok) {
      toast.error(w?.message ?? BLAD_ZAPISU);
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
      toast.error(w?.message ?? BLAD_ZAPISU);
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
      toast.error(wynik?.message ?? BLAD_ZAPISU);
      return;
    }
    setPrzenoszony(null);
    oglos(
      `„${b.title}” niezrobione${reason ? ` · ${POWODY[reason].toLowerCase()}` : ""}`,
      () => void zapiszStatus(b, prev?.status ?? null, prev?.reason ?? null),
    );
    router.refresh();
  }

  // Przeniesienie z okna: bez optymizmu i bez „Cofnij”, błąd zostawia okno otwarte
  async function przenies(b: TodayBlock, to: { date: IsoDate; startMin: number }, scope: "all" | "rest") {
    const wynik = await moveOccurrence({ blockId: b.blockId, date: b.origDate, to, scope }).catch(() => null);
    if (!wynik?.ok) {
      toast.error(wynik?.message ?? BLAD_ZAPISU);
      return;
    }
    setPrzenoszony(null);
    oglos(`„${b.title}” przeniesione na ${slotShort(to.date, to.startMin, today, profile.clock)}`, null);
    router.refresh();
  }

  // „Podsumuj dzień”: zapis, toast z „Cofnij” (cofa statusy, nie przeniesienia), odświeżenie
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
    const statusy = items.filter((i) => i.status !== "move");
    oglos(
      `Zapisano podsumowanie: ${czesci.join(", ")}`,
      statusy.length > 0
        ? () =>
            void Promise.all(
              statusy.map((i) => setBlockStatus({ blockId: i.blockId, date: i.date, status: null, reason: null }).catch(() => null)),
            ).then((wyniki) => {
              if (wyniki.some((w) => !w?.ok)) toast.error(BLAD_ZAPISU);
              router.refresh();
            })
        : null,
    );
    router.refresh();
  }

  return (
    <>
      {/* Karty z motion (nawyki, karty boczne); przy ograniczonym ruchu bez animacji */}
      <MotionConfig skipAnimations={bezRuchu === true}>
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
                przyciskNowyBlok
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

          {/* Po ukryciu lista zostaje w drzewie, żeby pokazać pasek z „Pokaż” */}
          <FirstStepsSlot show={listaKrokow}>
            <FirstSteps done={data.firstSteps.done} onOpen={otworzKrok} />
          </FirstStepsSlot>

          <div className="animate-[rh-rise_.5s_cubic-bezier(.16,1,.3,1)_both] [animation-delay:40ms]">
            <Readouts data={data} blocks={bloki} empty={noweKonto} />
          </div>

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
              onToggleHabit={(habitId) => void toggleHabit(habitId, today)}
              onToggleTask={(taskId, done) =>
                void applyOptimistic(
                  (d) => ({ ...d, tasks: d.tasks.map((t) => (t.id === taskId ? { ...t, done } : t)) }),
                  () => toggleTask({ id: taskId, done }),
                )
              }
              onConfirm={(b) => void naStatus(b, "done")}
              onReject={(b) => setPrzenoszony({ block: b })}
              onFinish={zakoncz}
              onExtend={(b) => void przedluz(b)}
              onSkip={(b) => void naStatus(b, "missed")}
              onMove={(b, p) => void przeniesSzybko(b, p)}
            />
          </div>

          {/* Dolne sekcje (do przebudowy w kolejnym zadaniu): nawyki na dziś i karty boczne 340 px */}
          <div className="grid grid-cols-[minmax(0,1fr)_340px] items-start gap-4 max-[1180px]:grid-cols-1">
            <div className="flex min-w-0 flex-col gap-4">
              <TodayHabits
                habits={todayHabits({
                  today,
                  weekStart: profile.weekStart,
                  habits: data.habits,
                  checks: data.checks,
                })}
                allHabits={data.habits}
                checks={data.checks}
                onToggle={(habitId) => void toggleHabit(habitId, today)}
                onCreate={() => setNowyNawyk(true)}
                today={today}
                progress={data.progress}
              />
            </div>
            <aside className="flex min-w-0 flex-col gap-4">
              <InsightCard
                insight={wniosek && { text: wniosek.text, blockId: doPrzeniesienia ? wniosek.blockId : null }}
                weekStartDate={data.weekStartDate}
                onPropose={() =>
                  doPrzeniesienia &&
                  wniosek &&
                  setPrzenoszony({
                    block: doPrzeniesienia,
                    // Dziś, jeśli start jest za co najmniej 15 min, inaczej jutro o tej samej godzinie
                    own: { date: wniosek.startMin >= teraz + 15 ? today : addDays(today, 1), startMin: wniosek.startMin },
                  })
                }
              />
              <RenewalCard summary={subscriptions} today={today} />
              {noweKonto && <TipCard />}
            </aside>
          </div>
        </div>
      </div>
      </MotionConfig>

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
      {okno === "szybko" && (
        <QuickAddDialog
          today={today}
          nowMin={teraz}
          templates={data.templates}
          kinds={activityKinds(data.activityKinds)}
          sleepLogs={data.sleepLogs}
          initialText={tekstSzybki}
          onClose={() => {
            setOkno(null);
            setTekstSzybki("");
          }}
          onFullForm={(typ) => {
            setOkno(typ === "run" ? "bieg" : typ === "other" ? "aktywnosc" : typ === "sleep" ? "sen" : null);
            if (typ === "block") otworzNowyBlok();
            if (typ === "habit") setNowyNawyk(true);
            if (typ === "gym") void rozpocznijTrening();
          }}
        />
      )}
      {okno === "bieg" && (
        <RunDialog item={null} date={today} start={zegar} profile={profilSportu} onClose={zamknij} />
      )}
      {okno === "aktywnosc" && (
        <ActivityDialog item={null} date={today} start={zegar} profile={profilSportu} kinds={data.activityKinds} onClose={zamknij} onDelete={zamknij} />
      )}
      {okno === "sen" && (
        <SleepDialog
          open
          onOpenChange={(otwarte) => !otwarte && zamknij()}
          date={today}
          logs={data.sleepLogs}
          goalMin={profile.sleepGoalMin}
          clock={profile.clock}
          weekStart={profile.weekStart}
          today={today}
        />
      )}
      {oknoBloku}
      {/* Okno nowego nawyku z modułu Nawyki; akcja odświeża /dzis, a refresh dociąga dane od razu */}
      <HabitDialog
        open={nowyNawyk}
        onOpenChange={(otwarte) => {
          if (otwarte) return;
          setNowyNawyk(false);
          router.refresh();
        }}
        weekStart={profile.weekStart}
        clock={profile.clock}
        today={today}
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
