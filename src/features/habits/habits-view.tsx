"use client";

// Ekran „Nawyki i sen” na komputerze (CHabits.dc.html): nagłówek, kafelki, karta Nawyki + karta Sen, heatmapa.
import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Moon, Plus } from "lucide-react";
import { toast } from "sonner";

import { Button, Segment } from "@/components/controls";
import { ModuleHeader } from "@/components/shell/module-header";
import type { IsoDate } from "@/components/controls/calendar-math";
import { weekdayOf } from "@/features/calendar/view-range";
import { setHabitArchived, setHabitPinned } from "./actions";
import { DeleteHabitDialog } from "./delete-habit-dialog";
import { HabitDialog } from "./habit-dialog";
import { HabitHeatmap } from "./habit-heatmap";
import { HabitsKpis } from "./habits-kpis";
import { HabitsTable } from "./habits-table";
import type { HabitsPageData } from "./load-habits";
import { MHabitSheet } from "./mobile/m-habit-sheet";
import { MHabits } from "./mobile/m-habits";
import { MSleepSheet } from "./mobile/m-sleep-sheet";
import { SleepCard } from "./sleep-card";
import { archivedSince, dayStats, habitsKpis, isPlanned, type Habit } from "./model";
import { addDays } from "@/features/calendar/view-range";
import { averageSleep, sleepMinutes } from "./sleep";
import { SleepDialog } from "./sleep-dialog";
import { formatDuration } from "./text";
import { useHabitsStore } from "./use-habits-store";
import { showLimit } from "@/features/plan/limits";
import { cn } from "@/lib/utils";

// Indeks 0 = poniedziałek
const DNI_TYGODNIA = [
  "poniedziałek",
  "wtorek",
  "środa",
  "czwartek",
  "piątek",
  "sobota",
  "niedziela",
];

// Skróty dni do słupków „Ostatnie 7 dni” (makieta: „śr 11”); indeks 0 = poniedziałek
const SKROTY_DNI = ["pn", "wt", "śr", "cz", "pt", "sb", "nd"];

const MIESIACE = ["stycznia", "lutego", "marca", "kwietnia", "maja", "czerwca", "lipca", "sierpnia", "września", "października", "listopada", "grudnia"];

export function HabitsView({
  data,
  initialTab,
  openOnLoad,
}: {
  data: HabitsPageData;
  // Zakładka „sen” (?tab=sen) — liczy się na telefonie; web pokazuje wszystko naraz
  initialTab: "sen" | null;
  // Okno do otwarcia od razu (?nowy=nawyk|sen); „sen” otwiera wpis na dziś
  openOnLoad: "nawyk" | "sen" | null;
}) {
  const { checks, toggle } = useHabitsStore(data);

  // Otwarte okno: nowy nawyk albo wpis snu z datą pobudki (okno samo znajdzie wpis z tego dnia).
  // `tel`: otwarte na telefonie, więc zamiast okna web pokazuje się pełnoekranowy arkusz
  // (jak MBlockSheet w kalendarzu). Zawsze montowany jest tylko jeden wariant — bez dwóch pułapek fokusu.
  const [otwarteOkno, setOtwarteOkno] = useState<
    | { rodzaj: "nawyk"; tel: boolean }
    | { rodzaj: "sen"; date: IsoDate; tel: boolean }
    | null
  >(null);
  const { replace } = useRouter();

  // ?nowy=nawyk|sen: otwieramy okno (także gdy widok już działa), a potem czyścimy adres,
  // żeby odświeżenie ani „wstecz” nie otwierały go drugi raz; pozostałe parametry (tab) zostają.
  // Wariant (arkusz czy okno) wybiera matchMedia — dopiero w efekcie, po hydratacji, więc HTML
  // z serwera i pierwszy render klienta są takie same (okno jest wtedy jeszcze zamknięte).
  useEffect(() => {
    if (!openOnLoad) return;
    const tel =
      typeof window.matchMedia === "function" &&
      window.matchMedia("(max-width: 799px)").matches;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- otwarcie okna jest reakcją na parametr adresu
    setOtwarteOkno(
      openOnLoad === "nawyk"
        ? { rodzaj: "nawyk", tel }
        : { rodzaj: "sen", date: data.today, tel },
    );
    replace(initialTab ? `/nawyki?tab=${initialTab}` : "/nawyki");
  }, [openOnLoad, initialTab, data.today, replace]);
  // Przyciski web otwierają okna, przyciski telefonu (tel = true) — arkusze
  const onNewHabit = (tel = false) => setOtwarteOkno({ rodzaj: "nawyk", tel });
  const onNewSleep = (date?: IsoDate, tel = false) =>
    setOtwarteOkno({ rodzaj: "sen", date: date ?? data.today, tel });
  const zamknijOkno = (otwarte: boolean) => {
    if (!otwarte) setOtwarteOkno(null);
  };

  // Nawyki z archiwum znikają z list, ale ich historia zostaje w heatmapie
  const aktywne = data.habits.filter((h) => archivedSince(h, data.today) === null);
  const wArchiwum = data.habits.length - aktywne.length;
  const [edytowany, setEdytowany] = useState<string | null>(null);
  const [usuwany, setUsuwany] = useState<{ id: string; name: string } | null>(null);

  async function archiwizuj(id: string, name: string) {
    const wynik = await setHabitArchived(id, true).catch(() => null);
    if (!wynik?.ok) {
      toast.error(wynik?.message ?? "Nie udało się zapisać. Spróbuj ponownie.");
      return;
    }
    toast.success(`Zarchiwizowano „${name}”. Historia zostaje.`, {
      action: { label: "Cofnij", onClick: () => void setHabitArchived(id, false).then(showLimit) },
    });
  }

  async function przypnij(h: Habit) {
    const wynik = await setHabitPinned(h.id, !h.pinned).catch(() => null);
    if (!wynik?.ok) {
      toast.error(wynik?.message ?? "Nie udało się zapisać. Spróbuj ponownie.");
      return;
    }
    toast.success(`${h.pinned ? "Odpięto" : "Przypięto"} „${h.name}”`);
  }

  // „Wtorek, 17 listopada · 3 z 8 nawyków zrobione dziś · ostatnia noc 7:12 snu”
  const dzis = dayStats(aktywne, checks, data.today, data.today);
  const noc = [...data.sleepLogs].reverse().find((l) => l.date <= data.today);
  const minutyNocy = noc ? sleepMinutes(noc.sleptAt, noc.wokeAt) : null;
  const dzien = DNI_TYGODNIA[weekdayOf(data.today) - 1];
  const [, miesiac, dm] = data.today.split("-").map(Number);
  const podtytul = [
    `${dzien[0].toUpperCase()}${dzien.slice(1)}, ${dm} ${MIESIACE[miesiac - 1]}`,
    `${dzis.done} z ${dzis.planned} nawyków zrobione dziś`,
    ...(minutyNocy === null ? [] : [`ostatnia noc ${formatDuration(minutyNocy)} snu`]),
  ].join(" · ");
  const [zakres, setZakres] = useState<"week" | "month">("week");
  const dni = zakres === "week" ? 7 : 30;
  const kpis = habitsKpis({
    habits: aktywne,
    checks,
    today: data.today,
    weekStart: data.weekStart,
    range: zakres,
    avgSleepMin: averageSleep(data.sleepLogs, addDays(data.today, -(dni - 1)), data.today),
    prevAvgSleepMin: averageSleep(data.sleepLogs, addDays(data.today, -(2 * dni - 1)), addDays(data.today, -dni)),
    goalMin: data.sleepGoalMin,
  });
  const noweKonto = data.habits.length === 0 && data.sleepLogs.length === 0;

  // Karta „Dziś” (NWHabits .hh): pierścień z nawyków zaplanowanych na dziś (X/tydz. się nie liczą)
  const zaplanowaneDzis = aktywne.filter((h) => isPlanned(h, data.today));
  const zostale = zaplanowaneDzis.filter((h) => !checks.get(h.id)?.has(data.today)).map((h) => h.name);
  const pierscien = { zrobione: zaplanowaneDzis.length - zostale.length, doZrobienia: zaplanowaneDzis.length, zostale };
  // Bez zaplanowanych: wypełnienie 0 i „komplet”, jak w skrypcie makiety
  const procentDzis = pierscien.doZrobienia === 0 ? 0 : Math.round((pierscien.zrobione / pierscien.doZrobienia) * 100);
  // Dziś i 6 dni wstecz: % odhaczonych wśród zaplanowanych tego dnia; dzień bez planu = 0 %
  const ostatnie7 = [6, 5, 4, 3, 2, 1, 0].map((wstecz) => {
    const d = addDays(data.today, -wstecz);
    const plan = aktywne.filter((h) => isPlanned(h, d));
    const zrobione = plan.filter((h) => checks.get(h.id)?.has(d)).length;
    return {
      etykieta: `${SKROTY_DNI[weekdayOf(d) - 1]} ${Number(d.slice(8, 10))}`,
      procent: plan.length === 0 ? 0 : Math.round((zrobione / plan.length) * 100),
      dzis: wstecz === 0,
    };
  });

  // Oba układy są w DOM; przełącza je wyłącznie CSS (800 px)
  return (
    <>
      <div
        data-testid="m-nawyki"
        className="flex min-w-0 flex-col min-[800px]:hidden"
      >
        {noweKonto ? (
          <>
            <header className="m-head">
              <h1 className="m-title">Nawyki i sen</h1>
            </header>
            <div className="px-4 max-[799px]:[&_button]:min-h-11">
              <HabitsEmpty onNewHabit={() => onNewHabit(true)} onNewSleep={() => onNewSleep(data.today, true)} />
            </div>
          </>
        ) : (
        <MHabits
          data={{ ...data, habits: aktywne }}
          checks={checks}
          initialTab={initialTab}
          onToggle={(habitId, date) => void toggle(habitId, date)}
          onNewHabit={() => onNewHabit(true)}
          onNewSleep={(date) => onNewSleep(date, true)}
        />
        )}
      </div>
      <div
        data-testid="web-nawyki"
        className="flex min-w-0 flex-col max-[799px]:hidden"
      >
        {/* .topbar z CHabits: sam tytuł, data jako .hint, akcje .btn i .btnp (32 px) */}
        <ModuleHeader
          title="Nawyki i sen"
          webOnly
          webAction={
            <>
              {/* Zawsze widoczne (S2Habits); liczba tylko, gdy coś jest w archiwum */}
              <Button variant="ghost" asChild>
                <Link href="/nawyki/archiwum">Archiwum{wArchiwum > 0 && <span className="ml-1.5 inline-flex h-5 items-center rounded-md bg-subtle px-1.5 text-xs font-medium text-[#52525b] tabular-nums">{wArchiwum}</span>}</Link>
              </Button>
              {/* Ikona księżyca zamiast „+”; nazwa dostępna zostaje „+ Wpis snu” (e2e, testy) */}
              <Button aria-label="+ Wpis snu" onClick={() => onNewSleep()}>
                <Moon size={16} aria-hidden="true" />
                Wpis snu
              </Button>
              <Button variant="primary" onClick={() => onNewHabit()}>
                <Plus size={16} aria-hidden="true" />
                Dodaj nawyk
              </Button>
            </>
          }
        />

        {noweKonto ? (
          <HabitsEmpty onNewHabit={() => onNewHabit()} onNewSleep={() => onNewSleep()} />
        ) : (
          <div className="box-border flex w-full flex-col gap-6 px-8 pt-[30px] pb-10">
            {/* Tytuł „Nawyki i sen” jest w nagłówku modułu */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="m-0 text-[#52525b] tabular-nums">{podtytul}</p>
              <Segment
                ariaLabel="Zakres podsumowania"
                value={zakres}
                onChange={setZakres}
                options={[
                  { value: "week", label: "Tydzień" },
                  { value: "month", label: "Miesiąc" },
                ]}
              />
            </div>

            <section
              aria-label="Podsumowanie"
              className="grid grid-cols-[304px_minmax(0,1fr)] overflow-hidden rounded-lg border border-border bg-white max-[1100px]:grid-cols-1"
            >
              <div className="flex flex-col items-center gap-2.5 border-r border-black/[.07] bg-brand-soft px-6 py-5 max-[1100px]:border-r-0 max-[1100px]:border-b">
                <div className="flex items-center justify-between gap-2 self-stretch">
                  <h2 className="m-0 text-[15px] font-semibold">Dziś</h2>
                  <span
                    className={cn(
                      "inline-flex h-5 items-center gap-1 rounded-md px-1.5 text-xs font-medium whitespace-nowrap tabular-nums",
                      zostale.length > 0
                        ? "bg-lime text-lime-foreground before:size-1.5 before:flex-none before:rounded-full before:bg-current"
                        : "bg-[#e3ede5] text-brand-foreground",
                    )}
                  >
                    {zostale.length > 0 ? `zostało ${zostale.length}` : "komplet"}
                  </span>
                </div>
                <div className="relative my-1 size-[148px]">
                  <svg width="148" height="148" viewBox="0 0 148 148" role="img" aria-label={`${pierscien.zrobione} z ${pierscien.doZrobienia} nawyków zrobione dziś`}>
                    <circle cx="74" cy="74" r="62" fill="none" stroke="#ffffff" strokeWidth="12" />
                    <circle
                      cx="74"
                      cy="74"
                      r="62"
                      fill="none"
                      stroke="#3f7350"
                      strokeWidth="12"
                      strokeLinecap="round"
                      pathLength={100}
                      strokeDasharray={`${procentDzis} 100`}
                      transform="rotate(-90 74 74)"
                    />
                  </svg>
                  <div aria-hidden="true" className="absolute inset-0 flex flex-col items-center justify-center gap-0.5">
                    <b className="text-[36px] leading-[38px] font-semibold tracking-[-0.03em] text-brand-foreground tabular-nums">
                      {`${pierscien.zrobione}/${pierscien.doZrobienia}`}
                    </b>
                    <span className="text-xs text-[#52525b]">zrobione dziś</span>
                  </div>
                </div>
                <p className="m-0 text-center text-[13px] leading-[1.45] text-[#52525b]">
                  {zostale.length > 0 ? `Jeszcze dziś: ${zostale.join(", ")}.` : "Wszystkie dzisiejsze nawyki odhaczone."}
                </p>
              </div>
              <div className="flex min-w-0 flex-col">
                <HabitsKpis items={kpis.slice(1)} />
                <div className="flex items-center justify-between gap-2 px-5 pt-4 pb-1">
                  <span className="font-medium">Ostatnie 7 dni</span>
                  <span className="text-xs text-muted-foreground">% nawyków zrobionych danego dnia</span>
                </div>
                <div
                  role="img"
                  aria-label={`Odsetek zrobionych nawyków w ostatnich 7 dniach: ${ostatnie7.map((d) => `${d.etykieta} ${d.procent}%`).join(", ")}`}
                  className="grid flex-1 grid-cols-7 items-end gap-3 px-5 pt-2 pb-[18px]"
                >
                  {ostatnie7.map((d) => (
                    <div key={d.etykieta} className={cn("flex min-w-0 flex-col items-center gap-1.5 text-xs", d.dzis ? "font-semibold text-foreground" : "text-[#52525b]")}>
                      <span className="tabular-nums">{`${d.procent}%`}</span>
                      <span className="flex h-[84px] w-full max-w-14 items-end overflow-hidden rounded-md bg-subtle">
                        <i
                          className="block w-full rounded-t-md"
                          style={{
                            height: `${Math.max(d.procent, 4)}%`,
                            background: d.procent >= 80 ? "#3f7350" : d.procent >= 50 ? "#6b9a78" : "#a7c4ae",
                          }}
                        />
                      </span>
                      <span className={d.dzis ? undefined : "text-[#6b6b73]"}>{d.etykieta}</span>
                    </div>
                  ))}
                </div>
              </div>
            </section>

            <section aria-labelledby="hab-t" className="flex flex-col gap-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 id="hab-t" className="m-0 flex items-center gap-2 text-[15px] font-semibold">
                  Nawyki
                  <span className="inline-flex h-5 items-center rounded-md bg-subtle px-1.5 text-xs font-medium text-[#52525b] tabular-nums">
                    {aktywne.length}
                  </span>
                </h2>
                <span className="text-xs text-muted-foreground tabular-nums">
                  {`Odhaczasz też na ekranie Dziś · ${dzis.done} z ${dzis.planned} dziś`}
                </span>
              </div>
              {aktywne.length === 0 ? (
                <div className="flex flex-col items-center gap-3 rounded-lg border border-border bg-white px-6 py-12 text-center">
                  <p className="m-0 text-sm text-muted-foreground">Nie masz jeszcze nawyków.</p>
                  <Button variant="primary" size="sm" onClick={() => onNewHabit()}>
                    Dodaj pierwszy nawyk
                  </Button>
                </div>
              ) : (
                <HabitsTable
                  habits={aktywne}
                  checks={checks}
                  progress={data.progress ?? []}
                  today={data.today}
                  weekStart={data.weekStart}
                  onToggle={(habitId, date) => void toggle(habitId, date)}
                  onEdit={setEdytowany}
                  onArchive={(h) => void archiwizuj(h.id, h.name)}
                  onDelete={setUsuwany}
                  onPin={(h) => void przypnij(h)}
                />
              )}
            </section>

            <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] items-start gap-4 max-[1100px]:grid-cols-1">
              <SleepCard
                sleepLogs={data.sleepLogs}
                today={data.today}
                goalMin={data.sleepGoalMin}
                bedtime={data.sleepBedtime ?? "23:00"}
                clock={data.clock}
                onOpenLast={(log) => onNewSleep(log.date)}
              />
              <HabitHeatmap
                habits={data.habits}
                checks={checks}
                today={data.today}
                weekStart={data.weekStart}
              />
            </div>
          </div>
        )}
      </div>

      {edytowany && (
        <HabitDialog
          open
          onOpenChange={(o) => !o && setEdytowany(null)}
          habit={data.habits.find((h) => h.id === edytowany)}
          weekStart={data.weekStart}
          clock={data.clock}
          today={data.today}
          naDzisTeraz={aktywne.filter((h) => h.showOnToday && h.id !== edytowany).length}
        />
      )}
      {usuwany && (
        <DeleteHabitDialog
          habitId={usuwany.id}
          name={usuwany.name}
          history={{ checks: data.checks.filter((c) => c.habitId === usuwany.id).length }}
          onArchive={async () => {
            await archiwizuj(usuwany.id, usuwany.name);
            setUsuwany(null);
          }}
          open
          onOpenChange={(o) => !o && setUsuwany(null)}
          onDeleted={() => setUsuwany(null)}
        />
      )}

      {otwarteOkno?.rodzaj === "nawyk" && otwarteOkno.tel && (
        <MHabitSheet
          weekStart={data.weekStart}
          clock={data.clock}
          today={data.today}
          onDone={() => setOtwarteOkno(null)}
        />
      )}
      <HabitDialog
        open={otwarteOkno?.rodzaj === "nawyk" && !otwarteOkno.tel}
        onOpenChange={zamknijOkno}
        weekStart={data.weekStart}
        clock={data.clock}
        today={data.today}
        naDzisTeraz={aktywne.filter((h) => h.showOnToday).length}
      />
      {otwarteOkno?.rodzaj === "sen" && otwarteOkno.tel && (
        <MSleepSheet
          key={otwarteOkno.date}
          date={otwarteOkno.date}
          logs={data.sleepLogs}
          goalMin={data.sleepGoalMin}
          clock={data.clock}
          onDone={() => setOtwarteOkno(null)}
        />
      )}
      {otwarteOkno?.rodzaj === "sen" && !otwarteOkno.tel && (
        <SleepDialog
          // Klucz wymusza świeży formularz przy każdym otwarciu na inną datę
          key={otwarteOkno.date}
          open
          onOpenChange={zamknijOkno}
          date={otwarteOkno.date}
          logs={data.sleepLogs}
          goalMin={data.sleepGoalMin}
          clock={data.clock}
          weekStart={data.weekStart}
          today={data.today}
        />
      )}
    </>
  );
}

// Nowe konto (S2HabitsEmpty)
function HabitsEmpty({
  onNewHabit,
  onNewSleep,
}: {
  onNewHabit: () => void;
  onNewSleep: () => void;
}) {
  return (
    <div className="flex max-w-[640px] flex-col items-start gap-4 px-6 py-16 text-left">
      <h2 className="m-0 text-xl font-semibold">Dodaj pierwszy nawyk albo wpis snu</h2>
      <p className="m-0 text-muted-foreground">
        Nawyki odhaczasz na ekranie Dziś. Sen zapisujesz rano: wystarczą godziny zaśnięcia i wstania.
      </p>
      <div className="flex gap-2">
        <Button variant="primary" onClick={onNewHabit}>
          Dodaj nawyk
        </Button>
        <Button onClick={onNewSleep}>Zapisz sen</Button>
      </div>
      <section aria-label="Co tu zobaczysz" className="mt-6 flex w-full flex-col gap-3 rounded-lg border border-dashed border-black/[.14] p-5 text-left">
        <span className="text-xs font-medium text-muted-foreground">Co tu zobaczysz</span>
        {[
          ["Heatmapa nawyków", "Dni z celem w kalendarzu 30 dni, 3 mies., 6 mies. i roku"],
          ["Sen", "Średnia długość, regularność i noce z celem"],
          ["Przypomnienia", "Push o wybranej godzinie, w dni, w które nawyk obowiązuje"],
        ].map(([t, o]) => (
          <div key={t}>
            <b className="font-medium">{t}</b>
            <p className="m-0 text-muted-foreground">{o}</p>
          </div>
        ))}
      </section>
    </div>
  );
}
