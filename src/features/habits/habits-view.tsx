"use client";

// Ekran „Nawyki i sen” (CMHabits): pasek górny, nagłówek z zakresem, odczyt sześciu liczb, oś dnia, tabela nawyków
// i historia, po prawej sen. Tu jest cały stan: zegar, odhaczenia, okna, usuwanie i komunikaty z „Cofnij”.
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Moon, Plus } from "lucide-react";
import { toast } from "sonner";

import type { IsoDate } from "@/components/controls/calendar-math";
import { ModuleHeader } from "@/components/shell/module-header";
import { Button } from "@/components/ui/button";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { useDeferredDelete } from "@/features/calendar/use-deferred-delete";
import { useUndoToast } from "@/features/sport/sport-dialog";
import { SEG, SEG_ITEM } from "@/features/sport/sport-filters";
import { useSportClock } from "@/features/sport/use-sport-clock";
import { dataKrotko } from "@/features/sport/week-model";
import { formatClockTime } from "@/lib/time/timezones";
import { cn } from "@/lib/utils";
import { deleteHabit, setHabitArchived, setHabitPinned, undoHabitArchive } from "./actions";
import { dayState } from "./habit-day-toggle";
import { HabitDialog } from "./habit-dialog";
import { HabitHeatmap } from "./habit-heatmap";
import { formatQty } from "./habit-qty-popover";
import { HabitsDayAxis } from "./habits-day-axis";
import { HabitsReadouts } from "./habits-readouts";
import { HabitsTable } from "./habits-table";
import type { HabitsPageData } from "./load-habits";
import { archivedSince, canCheck, type Habit } from "./model";
import { dayAxis, dayLead, habitReadouts } from "./overview-model";
import { nightLog, type HabitRange } from "./sleep";
import { SleepCard } from "./sleep-card";
import { SleepDialog } from "./sleep-dialog";
import { archivedChoices } from "./text";
import { useHabitsStore, type DayValue } from "./use-habits-store";

const BLAD_ZAPISU = "Nie udało się zapisać. Spróbuj ponownie.";
const ZAKRESY: HabitRange[] = [7, 14, 30];
const WEJSCIE = "animate-[rh-rise_.6s_cubic-bezier(.16,1,.3,1)_both]";

export function HabitsView({
  data,
  initialTab,
  openOnLoad,
}: {
  data: HabitsPageData;
  // Zakładka „sen” (?tab=sen); web pokazuje wszystko naraz, więc adres tylko ją zachowuje
  initialTab: "sen" | null;
  // Okno do otwarcia od razu (?nowy=nawyk|sen); „sen” otwiera wpis na dziś
  openOnLoad: "nawyk" | "sen" | null;
}) {
  const { today, weekStart, clock } = data;
  const bedtime = data.sleepBedtime ?? "23:00";
  // Po północy zegar odświeża dane strony, więc „dziś” zawsze pochodzi z serwera
  const { nowMin } = useSportClock({ today, nowMin: data.nowMin, timezone: data.timezone });
  const { checks, progress, save } = useHabitsStore(data);
  const [zakres, setZakres] = useState<HabitRange>(14);
  // Dzień zmieniony przez użytkownika („nawyk|data”); jego pole i kwadrat odbijają się raz
  const [odbicie, setOdbicie] = useState<string | null>(null);
  const undoToast = useUndoToast();
  const tabela = useRef<HTMLDivElement>(null);

  // Usuwany nawyk znika od razu z całego ekranu; serwer dostaje usunięcie po 5 s albo przy wyjściu
  const odroczone = useDeferredDelete<{ id: string }>({ commit: (j) => deleteHabit(j.id) });
  const habits = data.habits.filter((h) => !odroczone.hidden.some((j) => j.id === h.id));
  // Nawyki z archiwum znikają z list, ale ich historia zostaje w heatmapie
  const aktywne = habits.filter((h) => archivedSince(h, today) === null);
  const wArchiwum = habits.length - aktywne.length;
  const naDzisTeraz = aktywne.filter((h) => h.showOnToday).length;
  const pusto = habits.length === 0 && data.sleepLogs.length === 0;

  // Otwarte okno: nowy nawyk, edycja nawyku albo wpis snu z datą pobudki (okno samo znajdzie wpis z tego dnia)
  const [okno, setOkno] = useState<
    { rodzaj: "nawyk"; habit?: Habit } | { rodzaj: "sen"; date: IsoDate } | null
  >(null);
  const { replace } = useRouter();

  // ?nowy=nawyk|sen: otwieramy okno (także gdy widok już działa), a potem czyścimy adres,
  // żeby odświeżenie ani „wstecz” nie otwierały go drugi raz; pozostałe parametry (tab) zostają.
  useEffect(() => {
    if (!openOnLoad) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- otwarcie okna jest reakcją na parametr adresu
    setOkno(openOnLoad === "nawyk" ? { rodzaj: "nawyk" } : { rodzaj: "sen", date: today });
    replace(initialTab ? `/nawyki?tab=${initialTab}` : "/nawyki");
  }, [openOnLoad, initialTab, today, replace]);
  const onNewHabit = () => {
    // Usuwany nawyk nie może zajmować miejsca w limicie nowego
    void odroczone.flush();
    setOkno({ rodzaj: "nawyk" });
  };
  const onNewSleep = (date: IsoDate = today) => setOkno({ rodzaj: "sen", date });
  const zamknijOkno = (otwarte: boolean) => {
    if (otwarte) return;
    setOkno(null);
    // Okno otwarte z menu wiersza nie ma dokąd oddać fokusu, bo pozycja menu już zniknęła
    if (okno?.rodzaj === "nawyk" && okno.habit) window.setTimeout(() => tabela.current?.focus({ preventScroll: true }));
  };

  // Zmiana dnia z tabeli albo osi: widać ją od razu, a „Cofnij” przywraca dokładnie poprzedni stan (też część ilości).
  // Jeden komunikat na dzień nawyku; dzisiejszy kwadrat (`cicho`) go nie pokazuje.
  function zmien(h: Habit, date: IsoDate, value: DayValue, cicho: boolean) {
    const bylo = dayState(h, checks, progress, date, today);
    if (bylo.done === value.done && bylo.qty === value.qty) return;
    const id = `${h.id}|${date}`;
    const zapisz = (v: DayValue) => {
      setOdbicie(id);
      void save(h.id, date, v).then((ok) => {
        if (!ok) toast.dismiss(id);
      });
    };
    zapisz(value);
    if (cicho) {
      // Starsze „Cofnij” tego dnia przywracałoby nieaktualny stan
      toast.dismiss(id);
      return;
    }
    const czesc = !value.done && value.qty ? `${formatQty(value.qty)} z ${formatQty(h.goalQty ?? 0)} ${h.goalUnit}` : null;
    toast(
      date === today
        ? czesc
          ? `„${h.name}”: ${czesc}`
          : `${value.done ? "Odhaczono" : "Cofnięto"} „${h.name}”`
        : `„${h.name}”, ${dataKrotko(date)}: ${czesc ?? (value.done ? "odhaczone" : "cofnięte")}`,
      {
        id,
        // Odhaczenia spoza obecnego planu serwer nie przyjmie z powrotem
        action: canCheck(h, date, today)
          ? { label: "Cofnij", onClick: () => zapisz({ done: bylo.done, qty: bylo.qty }) }
          : undefined,
      },
    );
  }

  async function archiwizuj(h: Habit) {
    const wynik = await setHabitArchived(h.id, true).catch(() => null);
    if (!wynik?.ok) return void toast.error(wynik?.message ?? BLAD_ZAPISU);
    undoToast(`Zarchiwizowano „${h.name}”`, () => undoHabitArchive(h.id, wynik.undo));
  }

  async function przypnij(h: Habit) {
    const wynik = await setHabitPinned(h.id, !h.pinned).catch(() => null);
    if (!wynik?.ok) return void toast.error(wynik?.message ?? BLAD_ZAPISU);
    undoToast(`${h.pinned ? "Odpięto" : "Przypięto"} „${h.name}”`, () => setHabitPinned(h.id, h.pinned ?? false));
  }

  const noc = nightLog(data.sleepLogs, today);
  const os = dayAxis({ habits: aktywne, checks, sleep: noc, bedtime, today, nowMin, weekStart });
  const naglowek = dayLead({ due: [...os.allDay, ...os.timed], nowMin, clock, bedtime });
  const odczyt = habitReadouts({
    habits,
    checks,
    sleepLogs: data.sleepLogs,
    today,
    nowMin,
    weekStart,
    clock,
    range: zakres,
    goalMin: data.sleepGoalMin,
  });

  return (
    <>
      <div data-testid="web-nawyki" className="flex min-w-0 flex-col">
        <ModuleHeader
          title="Nawyki i sen"
          webAction={
            <>
              <Button asChild variant="ghost" className="gap-0">
                <Link href="/nawyki/archiwum">
                  Archiwum
                  {wArchiwum > 0 && (
                    <span className="ml-3 grid h-5 min-w-5 place-items-center rounded-md bg-[#f4f4f5] px-1.5 font-mono text-xs text-[#52525b]">
                      {wArchiwum}
                    </span>
                  )}
                </Link>
              </Button>
              <Button
                variant="outline"
                className="gap-1.5 border-black/10 bg-white hover:bg-[#f6f6f6] hover:text-foreground has-[>svg]:px-4"
                onClick={() => onNewSleep()}
              >
                <Moon aria-hidden="true" className="size-[15px]" />
                Wpis snu
              </Button>
              <Button className="gap-1.5 shadow-none has-[>svg]:px-4" onClick={onNewHabit}>
                <Plus aria-hidden="true" className="size-[15px]" />
                Dodaj nawyk
              </Button>
            </>
          }
        />

        <div className="box-border flex w-full max-w-[1240px] flex-col gap-4 px-7 pt-6 pb-10">
          <div className={cn("flex flex-wrap items-end justify-between gap-4", WEJSCIE)}>
            <div>
              <span className="kk">
                {`:: 01 · Nawyki i sen · ${dataKrotko(today)} · teraz ${formatClockTime(Math.floor(nowMin / 60), nowMin % 60, clock)}`}
              </span>
              <h2 className="m-0 mt-1.5 font-[family-name:var(--font-dm-sans)] text-[44px] leading-[46px] font-medium tracking-[-.04em]">
                Nawyki<span className="text-[#b4b4b0]"> / i sen</span>
              </h2>
              <p className="m-0 mt-1.5 text-sm leading-5 text-[#52525b]">
                {pusto
                  ? "Nowe konto · dodaj pierwszy nawyk albo zapisz sen"
                  : [naglowek.left, naglowek.next].filter(Boolean).join(" · ")}
              </p>
            </div>
            {!pusto && (
              <ToggleGroup
                type="single"
                aria-label="Zakres"
                value={String(zakres)}
                onValueChange={(v) => v && setZakres(Number(v) as HabitRange)}
                className={SEG}
              >
                {ZAKRESY.map((n) => (
                  <ToggleGroupItem key={n} value={String(n)} className={cn(SEG_ITEM, "text-sm")}>
                    {`${n} dni`}
                  </ToggleGroupItem>
                ))}
              </ToggleGroup>
            )}
          </div>

          {pusto ? (
            <HabitsEmpty onNewHabit={onNewHabit} onNewSleep={() => onNewSleep()} />
          ) : (
            <>
              <div className={cn("[animation-delay:40ms]", WEJSCIE)}>
                <HabitsReadouts items={odczyt} />
              </div>
              <div className={cn("[animation-delay:80ms]", WEJSCIE)}>
                <HabitsDayAxis
                  axis={os}
                  left={naglowek.left}
                  checks={checks}
                  progress={progress}
                  sleep={noc}
                  bedtime={bedtime}
                  today={today}
                  nowMin={nowMin}
                  clock={clock}
                  onChange={(h, v) => zmien(h, today, v, false)}
                />
              </div>
              <div className="grid grid-cols-[minmax(0,1fr)_340px] items-start gap-4 max-[1100px]:grid-cols-1">
                <div className="flex min-w-0 flex-col gap-4">
                  <div ref={tabela} tabIndex={-1} className={cn("outline-none [animation-delay:120ms]", WEJSCIE)}>
                    <HabitsTable
                      habits={aktywne}
                      checks={checks}
                      progress={progress}
                      series={data.series}
                      today={today}
                      weekStart={weekStart}
                      clock={clock}
                      pop={odbicie}
                      onPopEnd={() => setOdbicie(null)}
                      onChange={zmien}
                      onNew={onNewHabit}
                      onEdit={(habit) => setOkno({ rodzaj: "nawyk", habit })}
                      onArchive={(h) => void archiwizuj(h)}
                      onDelete={(h) => {
                        odroczone.schedule({ id: h.id }, `Usunięto „${h.name}”`);
                        // Przycisk menu znika razem z wierszem
                        tabela.current?.focus({ preventScroll: true });
                      }}
                      onPin={(h) => void przypnij(h)}
                    />
                  </div>
                  <HabitHeatmap habits={habits} checks={checks} today={today} weekStart={weekStart} />
                </div>
                <aside className="min-w-0">
                  <SleepCard
                    sleepLogs={data.sleepLogs}
                    today={today}
                    goalMin={data.sleepGoalMin}
                    bedtime={bedtime}
                    clock={clock}
                    onOpenLast={(log) => onNewSleep(log.date)}
                  />
                </aside>
              </div>
            </>
          )}
        </div>
      </div>

      {okno?.rodzaj === "nawyk" && (
        <HabitDialog
          open
          onOpenChange={zamknijOkno}
          habit={okno.habit}
          weekStart={weekStart}
          clock={clock}
          today={today}
          series={data.series}
          archived={okno.habit ? [] : archivedChoices(habits, checks, today, weekStart)}
          naDzisTeraz={naDzisTeraz - (okno.habit?.showOnToday ? 1 : 0)}
        />
      )}
      {okno?.rodzaj === "sen" && (
        <SleepDialog
          // Klucz wymusza świeży formularz przy każdym otwarciu na inną datę
          key={okno.date}
          open
          onOpenChange={zamknijOkno}
          date={okno.date}
          logs={data.sleepLogs}
          goalMin={data.sleepGoalMin}
          clock={clock}
          today={today}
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
    <div className="flex max-w-[640px] flex-col items-start gap-4 py-10 text-left">
      <h2 className="m-0 text-xl font-semibold">Dodaj pierwszy nawyk albo wpis snu</h2>
      <p className="m-0 text-muted-foreground">
        Nawyki odhaczasz na ekranie Dziś. Sen zapisujesz rano: wystarczą godziny zaśnięcia i wstania.
      </p>
      <div className="flex gap-2">
        <Button onClick={onNewHabit}>
          Dodaj nawyk
        </Button>
        <Button variant="outline" onClick={onNewSleep}>Zapisz sen</Button>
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
