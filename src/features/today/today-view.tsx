"use client";

// Ekran Dziś. Web (CMToday, spec „Dziś v3”): pasek górny, wiersz nagłówka (data, powitanie, chip, „Podsumuj dzień”,
// zakres wykresu), lewa kolumna (hero, KPI, pierścień bloków i nawyki, rok nawyków) i prawa 330 px (Teraz, odnowienie,
// wniosek, wskazówka). Statusy bloków zmieniają się optymistycznie z „Cofnij”; przeniesienie i podsumowanie bez optymizmu.
// Telefon: MToday (makieta CMToday, wariant F). Oba drzewa są w DOM, przełącza je wyłącznie CSS (800 px).
import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CalendarDays, ChevronDown, Clock, Plus } from "lucide-react";
import { MotionConfig, motion, useReducedMotion } from "motion/react";
import { toast } from "sonner";

import { ActionPopover, Kbd, MENU_ITEM } from "@/components/controls";
import { todayIso, type IsoDate } from "@/components/controls/calendar-math";
import { Button } from "@/components/ui/button";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { ModuleHeader } from "@/components/shell/module-header";
import {
  BlockDialog,
  type BlockDialogInitial,
} from "@/features/calendar/block-dialog";
import { minutesNow } from "@/features/calendar/load-calendar";
import { DNI_PELNE, MIESIACE_DOP } from "@/features/calendar/mobile/pl";
import { addDays, weekdayOf } from "@/features/calendar/view-range";
import { HabitDialog } from "@/features/habits/habit-dialog";
import { SleepDialog } from "@/features/habits/sleep-dialog";
import { createGymSession } from "@/features/sport/actions";
import { activityKinds } from "@/features/sport/activities";
import { ActivityDialog } from "@/features/sport/activity-dialog";
import { RunDialog } from "@/features/sport/run-dialog";
import { toggleTask } from "@/features/tasks/actions";
import { formatClockTime, timezoneOptions } from "@/lib/time/timezones";
import { BlocksDonut } from "./blocks-donut";
import { DaySummaryDialog } from "./day-summary-dialog";
import { FirstSteps } from "./first-steps";
import { HabitsYear } from "./habits-year";
import { HeroCard } from "./hero-card";
import { weekInsight } from "./insight-model";
import { KpiCards } from "./kpi-cards";
import type { TodayData } from "./load-today";
import { MQuickAdd } from "./mobile/m-quick-add";
import { MToday } from "./mobile/m-today";
import { todayHabits } from "./model";
import { MoveDialog } from "./move-dialog";
import { NowCard } from "./now-card";
import { QuickAddDialog } from "./quick-add-dialog";
import { takeQuickRequest, type QuickAction } from "./quick-request";
import { InsightCard, RenewalCard, TipCard } from "./side-cards";
import type { Busy } from "./slots-model";
import { slotShort } from "./slots-model";
import { moveOccurrence, saveDaySummary, setBlockStatus } from "./status-actions";
import { buildTodayBlocks, pendingBlocks, POWODY, type MissReason, type TodayBlock } from "./status-model";
import type { TodaySubscriptions } from "./subscriptions-summary";
import { TodayHabits } from "./today-habits";
import { useTodayStore } from "./use-today-store";
import { wejscie } from "./wejscie";

const BLAD_ZAPISU = "Nie udało się zapisać. Spróbuj ponownie.";
// .btn.lime z makiety (34 px, odstęp 6, bez cienia) na shadcn Button
const BTN_LIME =
  "h-[34px] gap-1.5 rounded-[8px] border-[#ecd77d] bg-[#f6e7a6] px-3 text-[#3d3206] shadow-none hover:bg-[#f1dd86] hover:text-[#3d3206]";
// .btn / .btnp z makiety (32 px) na shadcn Button
const BTN_OBW = "h-8 border-input bg-white px-[11px] shadow-btn hover:bg-panel hover:text-foreground has-[>svg]:px-[11px]";
const BTN_P = "h-8 px-[11px] shadow-[0_1px_2px_rgba(0,0,0,.18)] hover:bg-primary-hover has-[>svg]:px-[11px]";
const PILL = "inline-flex h-6 items-center gap-1.5 rounded-full px-[9px] text-xs font-medium whitespace-nowrap";

export function TodayView({
  data: daneSerwera,
  name,
  openOnLoad = null,
  subscriptions = null,
}: {
  data: TodayData;
  name: string;
  // ?szybko=… (⌘K, skróty, ekran Szukaj): od razu otwiera okno. „blok” na telefonie to arkusz
  // szybkiego dodawania, na webie okno „Nowy blok”
  openOnLoad?: QuickAction | null;
  // Karta „Odnowienie”: dane, „empty” (moduł bez aktywnych) albo null (moduł ukryty / brak)
  subscriptions?: TodaySubscriptions | "empty" | null;
}) {
  const router = useRouter();
  // Ograniczony ruch: karty od razu w stanie końcowym (nie zmienia renderu, więc bez rozjazdu z SSR)
  const bezRuchu = useReducedMotion();
  // Dane z optymistycznymi zmianami: statusy bloków, zadania i odhaczenia nawyków zmieniają od razu
  // wszystkie karty webu i telefonu
  const { data, applyOptimistic, toggleHabit } = useTodayStore(daneSerwera);
  const { profile, today } = data;
  const { timezone } = profile;

  // Jeden zegar dla obu drzew (web i MToday): start z wartości serwera, potem na początku
  // każdej pełnej minuty w strefie profilu; nowa wartość z serwera (odświeżenie) zastępuje zegar.
  // Po północy dane są z wczoraj → jedno odświeżenie strony.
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
  // Skrót Ctrl/⌘+Shift+K: „Szybko dodaj” (tylko web; na telefonie jest pływający „+”)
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
  // Otwarty arkusz szybkiego dodawania MQuickAdd (pływający „+” na telefonie)
  const [szybkieDodawanie, setSzybkieDodawanie] = useState(false);
  // Otwarte okno nowego nawyku (kafelek „Utwórz nowy nawyk”)
  const [nowyNawyk, setNowyNawyk] = useState(false);
  // Zakres hero „Ten tydzień / Poprzedni”
  const [zakres, setZakres] = useState<"week" | "prev">("week");
  // Okno „Zostaw albo przenieś” (blok i ewentualny własny termin z „Zaproponuj termin”) i okno „Podsumuj dzień”
  const [przenoszony, setPrzenoszony] = useState<{ block: TodayBlock; own?: { date: IsoDate; startMin: number } } | null>(null);
  const [podsumowanie, setPodsumowanie] = useState(false);
  // Ostatnia akcja w tej sesji (linia „Ostatnio:” pod „Do potwierdzenia”) z cofnięciem, jeśli się da
  const [ostatnia, setOstatnia] = useState<{ text: string; undo: (() => void) | null } | null>(null);

  // „Nowy blok”: dziś, najbliższa pełna godzina (najpóźniej 23:00), 60 min — jak w kalendarzu; „Wstaw coś w wolny
  // czas” podaje własny start. Dzień i godzina liczone w chwili kliknięcia, w strefie profilu (strona mogła być otwarta długo).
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
    else toast.error("Nie udało się zapisać. Spróbuj ponownie.");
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
    // .btnp z S2Today: przycisk dzielony „Nowy blok” + strzałka z menu
    <div className="flex">
      <Button onClick={() => otworzNowyBlok()} className={`${BTN_P} rounded-r-none`}>
        <Plus size={16} aria-hidden="true" />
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
  // Domyślna godzina w oknach: teraz
  const godzinaTeraz = `${String(Math.floor(teraz / 60)).padStart(2, "0")}:${String(teraz % 60).padStart(2, "0")}`;

  // ?szybko=…: otwieramy okno (także gdy widok już działa), a potem czyścimy adres, żeby odświeżenie
  // ani „wstecz” nie otwierały go drugi raz. Wariant wybiera matchMedia dopiero w efekcie, po hydratacji,
  // więc HTML z serwera i pierwszy render klienta są takie same (nic nie jest jeszcze otwarte).
  useEffect(() => {
    if (!openOnLoad) return;
    const prosba = takeQuickRequest();
    const tel =
      typeof window.matchMedia === "function" &&
      window.matchMedia("(max-width: 799px)").matches;
    /* eslint-disable react-hooks/set-state-in-effect -- otwarcie okna jest reakcją na parametr adresu */
    if (openOnLoad === "blok") {
      if (tel) setSzybkieDodawanie(true);
      else otworzNowyBlok();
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
  // Telefon liczy 6 kroków, web pokazuje 5 (bez „strona”), więc nowe konto webu liczy się z tych samych 5
  const noweKontoTel = listaKrokow && !data.hasStats;
  const noweKonto =
    !data.firstSteps.hidden &&
    Object.entries(data.firstSteps.done).some(([k, v]) => k !== "strona" && !v) &&
    !data.hasStats;

  const dzien = weekdayOf(today);
  const [, miesiac, dzienMiesiaca] = today.split("-");
  const koniecTygodnia = addDays(data.weekStartDate, 6);
  const zakresTygodnia = `${Number(data.weekStartDate.slice(8))} – ${Number(koniecTygodnia.slice(8))} ${["sty","lut","mar","kwi","maj","cze","lip","sie","wrz","paź","lis","gru"][Number(koniecTygodnia.slice(5, 7)) - 1]}`;
  const godz = (min: number) => formatClockTime(Math.floor(min / 60), min % 60, profile.clock);

  // Statusy wystąpień z (optymistycznych) statusów i zadań, na bieżącym zegarze
  const bloki = buildTodayBlocks({
    occurrences: data.occurrences,
    tasks: data.tasks,
    statuses: data.statuses,
    today,
    nowMin: teraz,
    since: data.statusSince,
  });
  const doPotwierdzenia = pendingBlocks(bloki, today);
  const dzis = bloki.filter((b) => b.day === today).sort((a, b) => a.startMin - b.startMin);
  const trwa = dzis.find((b) => b.status === "running") ?? null;
  const zaplanowane = dzis.filter((b) => b.status === "planned");
  const ostatniSkonczony = dzis
    .filter((b) => b.status !== "running" && b.status !== "planned")
    .reduce<TodayBlock | null>((a, b) => (!a || b.startMin + b.durationMin >= a.startMin + a.durationMin ? b : a), null);
  // Chip w wierszu nagłówka (.pill.ok); „Później” z karty „Teraz” go nie zmienia
  const chip = trwa
    ? `Teraz: ${trwa.title}`
    : zaplanowane.length > 0 && ostatniSkonczony?.status === "pending"
      ? `Skończył się: ${ostatniSkonczony.title}`
      : dzis.length > 0 && zaplanowane.length === 0
        ? "Koniec dnia"
        : zaplanowane[0]
          ? `Wolne do ${godz(zaplanowane[0].startMin)}`
          : "Wolne";
  const wieczor = teraz >= 18 * 60;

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

  // Linia „Ostatnio:”: akcja z tej sesji, inaczej ostatnia decyzja z dziś (godzina w strefie profilu)
  const decyzja = data.statuses
    .filter((w) => w.status && w.decidedAt && todayIso(timezone, new Date(w.decidedAt)) === today)
    .sort((a, b) => (a.decidedAt! < b.decidedAt! ? 1 : -1))[0];
  const tytulDecyzji = decyzja && bloki.find((b) => b.blockId === decyzja.blockId)?.title;
  const ostatnio = ostatnia
    ? { text: ostatnia.text, canUndo: ostatnia.undo !== null }
    : decyzja && tytulDecyzji
      ? {
          text: `Ostatnio: „${tytulDecyzji}” — ${decyzja.status === "done" ? "zrobione" : "niezrobione"} o ${godz(minutesNow(timezone, new Date(decyzja.decidedAt!)))}`,
          canUndo: false,
        }
      : null;

  // Toast z „Cofnij” i ta sama akcja w linii „Ostatnio:”
  function oglos(tekst: string, cofnij: (() => void) | null, linia = `Ostatnio: ${tekst}`) {
    const undo = cofnij
      ? () => {
          setOstatnia(null);
          cofnij();
        }
      : null;
    setOstatnia({ text: linia, undo });
    if (undo) toast(tekst, { action: { label: "Cofnij", onClick: undo } });
    else toast(tekst);
  }

  // Status wystąpienia od razu na ekranie; błąd cofa zmianę z toastem (useTodayStore)
  function zapiszStatus(b: TodayBlock, status: "done" | "missed" | null, reason: MissReason | null) {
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

  // ✓, „Zrobione”, „Zakończ”, „Pomiń” z karty „Teraz”
  async function naStatus(b: TodayBlock, status: "done" | "missed") {
    const poprzedni = data.statuses.find((w) => w.blockId === b.blockId && w.date === b.origDate);
    if (!(await zapiszStatus(b, status, null))) return;
    const tekst =
      b.status === "running"
        ? `${b.title} ${status === "done" ? "zrobiony" : "pominięty"}`
        : `„${b.title}” ${status === "done" ? "zrobione" : "niezrobione"}`;
    oglos(tekst, () => void zapiszStatus(b, poprzedni?.status ?? null, poprzedni?.reason ?? null));
  }

  // „Zostaw jako niezrobiony” z okna: bez optymizmu, błąd zostawia okno otwarte
  async function zostaw(b: TodayBlock, reason: MissReason | null) {
    const poprzedni = data.statuses.find((w) => w.blockId === b.blockId && w.date === b.origDate);
    const wynik = await setBlockStatus({ blockId: b.blockId, date: b.origDate, status: "missed", reason }).catch(() => null);
    if (!wynik?.ok) {
      toast.error(wynik?.message ?? BLAD_ZAPISU);
      return;
    }
    setPrzenoszony(null);
    oglos(
      `„${b.title}” niezrobione${reason ? ` · ${POWODY[reason].toLowerCase()}` : ""}`,
      () => void zapiszStatus(b, poprzedni?.status ?? null, poprzedni?.reason ?? null),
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
      "Ostatnio: Podsumowanie dnia zapisane",
    );
    router.refresh();
  }

  return (
    <>
      <div
        data-testid="m-dzis"
        className="flex min-w-0 flex-1 flex-col bg-white min-[800px]:hidden"
      >
        <MToday
          data={data}
          nowMin={teraz}
          name={name}
          noweKonto={noweKontoTel}
          firstSteps={
            <FirstStepsSlot show={listaKrokow}>
              <FirstSteps compact done={data.firstSteps.done} onOpen={otworzKrok} />
            </FirstStepsSlot>
          }
          applyOptimistic={applyOptimistic}
          onToggleHabit={(habitId) => void toggleHabit(habitId, today)}
          onQuickAdd={() => setSzybkieDodawanie(true)}
          onNewHabit={() => setNowyNawyk(true)}
        />
      </div>
      {/* Arkusz szybkiego dodawania (pływający „+” na telefonie) */}
      {szybkieDodawanie && (
        <MQuickAdd
          today={today}
          nowMin={teraz}
          weekStart={profile.weekStart}
          categories={data.categories}
          templates={data.templates}
          kinds={activityKinds(data.activityKinds)}
          sleepLogs={data.sleepLogs}
          onFullActivity={() => setOkno("aktywnosc")}
          onClose={() => setSzybkieDodawanie(false)}
        />
      )}

      {/* Wejście kart przez motion; przy ograniczonym ruchu bez animacji (styl startowy z SSR zdejmuje globals.css) */}
      <MotionConfig skipAnimations={bezRuchu === true}>
      <div
        data-testid="web-dzis"
        className="flex min-w-0 flex-1 flex-col max-[799px]:hidden"
      >
        {/* Pasek górny (.top z CMToday): okruszki, zegar ze strefą, dzwonek, zakres tygodnia i „Dodaj blok” */}
        <ModuleHeader
          title="Dziś"
          webOnly
          webBefore={
            <span className="mr-1 inline-flex items-center gap-1.5 text-xs text-muted-foreground tabular-nums">
              <Clock size={16} aria-hidden="true" />
              {`${zegar} · ${miasto}`}
            </span>
          }
          webAction={
            <>
              <Button asChild variant="outline" className={BTN_OBW}>
                <Link href="/kalendarz">
                  <CalendarDays size={16} aria-hidden="true" />
                  {zakresTygodnia}
                </Link>
              </Button>
              {noweKonto ? (
                <Button onClick={() => otworzNowyBlok()} className={BTN_P}>
                  <Plus size={16} aria-hidden="true" />
                  Dodaj blok
                </Button>
              ) : (
                przyciskNowyBlok
              )}
            </>
          }
        />

        {/* .page: padding 24/28/40, odstęp 20 */}
        <div className="box-border flex w-full flex-col gap-5 px-7 pt-6 pb-10">
          {/* .hd: data, powitanie, chip, „Podsumuj dzień”, zakres wykresu */}
          <motion.div className="flex flex-wrap items-end justify-between gap-3" {...wejscie(0)}>
            <div>
              <p className="m-0 mb-1 text-[13px] leading-[18px] text-[#52525b] tabular-nums">
                {`${DNI_PELNE[dzien]}, ${Number(dzienMiesiaca)} ${MIESIACE_DOP[Number(miesiac) - 1]}`}
              </p>
              <h1 className="m-0 text-[28px] leading-[34px] font-semibold tracking-[-.02em]">
                {noweKonto ? `Cześć, ${name}!` : `${wieczor ? "Dobry wieczór" : "Dzień dobry"}, ${name}`}
              </h1>
              {noweKonto && <p className="m-0 mt-1 text-[#52525b]">Kilka kroków i ten ekran pokaże Twój dzień.</p>}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {noweKonto ? (
                <span className={`${PILL} bg-[#f4f4f5] text-[#52525b]`}>
                  <i aria-hidden="true" className="size-1.5 rounded-full bg-current" />
                  Nowe konto
                </span>
              ) : (
                <>
                  <span className={`${PILL} bg-[#ecf5ee] text-[#2f5239]`}>
                    <i aria-hidden="true" className="size-1.5 rounded-full bg-current" />
                    {chip}
                  </span>
                  <Button variant="outline" className={BTN_LIME} aria-haspopup="dialog" onClick={() => setPodsumowanie(true)}>
                    Podsumuj dzień
                    <span className="ml-0.5 inline-flex h-5 min-w-5 items-center justify-center rounded-[6px] bg-[rgba(61,50,6,.1)] px-1.5 text-xs font-medium text-[#3d3206] tabular-nums">
                      {doPotwierdzenia.length}
                    </span>
                  </Button>
                  {/* .seg z makiety: szare tło, wybrana opcja to biała pigułka */}
                  <ToggleGroup
                    type="single"
                    aria-label="Zakres wykresu"
                    value={zakres}
                    // Pojedynczy ToggleGroup pozwala odznaczyć wybór (""), a zakres musi zostać
                    onValueChange={(v) => v && setZakres(v as typeof zakres)}
                    spacing={0.5}
                    className="rounded-[9px] bg-subtle p-0.5"
                  >
                    {[
                      { value: "week", label: "Ten tydzień" },
                      { value: "prev", label: "Poprzedni" },
                    ].map((o) => (
                      <ToggleGroupItem
                        key={o.value}
                        value={o.value}
                        className="h-7 rounded-[7px] px-2.5 text-muted-foreground hover:bg-transparent hover:text-foreground focus-visible:ring-0 focus-visible:shadow-focus data-[state=on]:bg-white data-[state=on]:text-foreground data-[state=on]:shadow-[0_1px_2px_rgba(0,0,0,.08),0_0_0_1px_rgba(0,0,0,.06)]"
                      >
                        {o.label}
                      </ToggleGroupItem>
                    ))}
                  </ToggleGroup>
                </>
              )}
            </div>
          </motion.div>

          {/* .grid: lewa kolumna i prawa 330 px; poniżej 1180 px jedna kolumna */}
          <div className="grid grid-cols-[minmax(0,1fr)_330px] items-start gap-5 max-[1180px]:grid-cols-1">
            <div className="flex min-w-0 flex-col gap-5">
              {/* Po ukryciu lista zostaje w drzewie, żeby pokazać pasek z „Pokaż” */}
              <FirstStepsSlot show={listaKrokow}>
                <FirstSteps done={data.firstSteps.done} onOpen={otworzKrok} />
              </FirstStepsSlot>
              <HeroCard data={data} blocks={bloki} nowMin={teraz} range={zakres} empty={noweKonto} onAddBlock={() => otworzNowyBlok()} />
              <KpiCards data={data} blocks={bloki} nowMin={teraz} empty={noweKonto} />
              {/* .row2: pierścień bloków 250 px i nawyki; poniżej 860 px jedna kolumna */}
              <div className="grid grid-cols-[250px_minmax(0,1fr)] gap-5 max-[860px]:grid-cols-1">
                <BlocksDonut blocks={bloki} weekStartDate={data.weekStartDate} today={today} />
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
              <HabitsYear habits={data.habits} checks={data.checks} today={today} weekStart={profile.weekStart} />
            </div>

            <aside className="flex min-w-0 flex-col gap-5">
              <NowCard
                blocks={bloki}
                tasks={data.tasks}
                today={today}
                nowMin={teraz}
                clock={profile.clock}
                newAccount={noweKonto}
                categories={data.categories}
                last={ostatnio}
                onStatus={naStatus}
                onReject={(b) => setPrzenoszony({ block: b })}
                onSummary={() => setPodsumowanie(true)}
                onUndo={() => ostatnia?.undo?.()}
                onAddBlock={otworzNowyBlok}
                onToggleTask={(taskId, done) =>
                  void applyOptimistic(
                    (d) => ({ ...d, tasks: d.tasks.map((t) => (t.id === taskId ? { ...t, done } : t)) }),
                    () => toggleTask({ id: taskId, done }),
                  )
                }
              />
              <RenewalCard summary={subscriptions} today={today} />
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
              {noweKonto && <TipCard />}
            </aside>
          </div>
        </div>
      </div>
      </MotionConfig>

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
          evening={wieczor}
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
        <RunDialog item={null} date={today} start={godzinaTeraz} profile={profilSportu} onClose={zamknij} />
      )}
      {okno === "aktywnosc" && (
        <ActivityDialog item={null} date={today} start={godzinaTeraz} profile={profilSportu} kinds={data.activityKinds} onClose={zamknij} onDelete={zamknij} />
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
