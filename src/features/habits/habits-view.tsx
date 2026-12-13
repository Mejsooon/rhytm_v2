"use client";

// Ekran „Nawyki i sen” (CMHabits): pasek górny, nagłówek z zakresem, odczyt sześciu liczb, oś dnia, tabela nawyków
// i historia, po prawej noc, wniosek i sen. Tu jest cały stan: zegar, odhaczenia, okna, usuwanie i komunikaty z „Cofnij”.
import { useCallback, useEffect, useRef, useState } from "react";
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
import { deleteHabit, setHabitArchived, setHabitPinned, setHabitReminder, undoHabitArchive } from "./actions";
import { dayState } from "./habit-day-toggle";
import { HabitDialog } from "./habit-dialog";
import { HabitHeatmap } from "./habit-heatmap";
import { formatQty } from "./habit-qty-popover";
import { HabitsDayAxis } from "./habits-day-axis";
import { CZYTANIE, HabitsEmpty, type HabitPreset } from "./habits-empty";
import { HabitsReadouts } from "./habits-readouts";
import { InsightPanel, LastNight } from "./habits-side";
import { HabitsTable } from "./habits-table";
import { sleepInsight } from "./insight";
import type { HabitsPageData } from "./load-habits";
import { archivedSince, canCheck, isMinutes, type Habit } from "./model";
import { dayAxis, dayLead, dueToday, habitReadouts } from "./overview-model";
import { eveningReminder, nightLog, nightToLog, type HabitRange } from "./sleep";
import { SleepDialog } from "./sleep-dialog";
import { SleepPanel } from "./sleep-panel";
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
  // Okno do otwarcia od razu (?nowy=nawyk|czytanie|sen): „Dodaj nawyk”, gotowe „Czytanie 20 min” (z Nauki) i „Wpis snu”
  openOnLoad: "nawyk" | "czytanie" | "sen" | null;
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

  // Otwarte okno: nowy nawyk (pusty albo z podpowiedzi), edycja nawyku albo wpis snu z datą pobudki (okno samo znajdzie wpis z tego dnia)
  const [okno, setOkno] = useState<
    { rodzaj: "nawyk"; habit?: Habit; preset?: HabitPreset } | { rodzaj: "sen"; date: IsoDate } | null
  >(null);
  const { push, replace } = useRouter();

  const { flush } = odroczone;
  const onNewHabit = useCallback(
    (preset?: HabitPreset) => {
      // Usuwany nawyk nie może zajmować miejsca w limicie nowego
      void flush();
      setOkno({ rodzaj: "nawyk", preset });
    },
    [flush],
  );
  const onNight = useCallback((date: IsoDate) => setOkno({ rodzaj: "sen", date }), []);
  const nowaNoc = nightToLog(data.sleepLogs, today);

  // ?nowy=nawyk|czytanie|sen: otwieramy okno (także gdy widok już działa), a potem czyścimy adres,
  // żeby odświeżenie ani „wstecz” nie otwierały go drugi raz; pozostałe parametry (tab) zostają.
  useEffect(() => {
    if (!openOnLoad) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- otwarcie okna jest reakcją na parametr adresu
    if (openOnLoad === "sen") onNight(nowaNoc);
    else onNewHabit(openOnLoad === "czytanie" ? CZYTANIE : undefined);
    replace(initialTab ? `/nawyki?tab=${initialTab}` : "/nawyki");
  }, [openOnLoad, initialTab, nowaNoc, onNewHabit, onNight, replace]);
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
    // Odhaczony dzień może mieć więcej minut niż cel, więc wpisany cel też jest zmianą
    if (bylo.done === value.done && bylo.qty === value.qty && !(value.done && isMinutes(h.goalUnit ?? null))) return;
    const id = `${h.id}|${date}`;
    const zapisz = (v: DayValue) => {
      setOdbicie(id);
      const zapis = save(h.id, date, v);
      void zapis.then(({ ok }) => {
        if (ok) return;
        toast.dismiss(id);
        // Powrót do poprzedniego stanu nie jest odhaczeniem, więc się nie odbija
        setOdbicie((o) => (o === id ? null : o));
      });
      return zapis;
    };
    const undoes = zapisz(value);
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
          ? { label: "Cofnij", onClick: () => void zapisz(bylo.done ? { done: true, qty: null, undoes } : { done: false, qty: bylo.qty }) }
          : undefined,
      },
    );
  }

  async function archiwizuj(h: Habit) {
    const wynik = await setHabitArchived(h.id, true).catch(() => null);
    if (!wynik?.ok) return void toast.error(wynik?.message ?? BLAD_ZAPISU);
    // Wiersz zaraz zniknie razem z przyciskiem menu, który ma teraz fokus
    if (tabela.current?.contains(document.activeElement)) tabela.current.focus({ preventScroll: true });
    const { undo } = wynik;
    undoToast(`Zarchiwizowano „${h.name}”`, undo && (() => undoHabitArchive(h.id, undo)));
  }

  async function przypnij(h: Habit) {
    const wynik = await setHabitPinned(h.id, !h.pinned).catch(() => null);
    if (!wynik?.ok) return void toast.error(wynik?.message ?? BLAD_ZAPISU);
    undoToast(`${h.pinned ? "Odpięto" : "Przypięto"} „${h.name}”`, () => setHabitPinned(h.id, h.pinned ?? false));
  }

  const przypomnienie = eveningReminder(bedtime);
  async function przypomnij(h: Habit) {
    const wynik = await setHabitReminder(h.id, przypomnienie).catch(() => null);
    if (!wynik?.ok) {
      toast.error(wynik?.message ?? BLAD_ZAPISU);
      return false;
    }
    const godzina = formatClockTime(Number(przypomnienie.slice(0, 2)), Number(przypomnienie.slice(3)), clock);
    const cofnij = () => setHabitReminder(h.id, h.remindAt);
    if (data.habitPushOn) undoToast(`Przypomnienie o ${godzina}: „${h.name}”`, cofnij);
    // Bez nazwy nawyku: obok dwóch przycisków długa nie mieści się w toaście
    else
      undoToast(`Zapisano na ${godzina}, ale powiadomienia o nawykach są wyłączone.`, cofnij, {
        label: "Ustawienia",
        onClick: () => push("/ustawienia/powiadomienia"),
      });
    return true;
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
  const wniosek = sleepInsight(habits, checks, data.sleepLogs, today);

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
                  <span className="ml-3 grid h-5 min-w-5 place-items-center rounded-md bg-[#f4f4f5] px-1.5 font-mono text-xs text-[#52525b]">
                    {wArchiwum}
                  </span>
                </Link>
              </Button>
              <Button
                variant="outline"
                className="gap-1.5 border-black/10 bg-white hover:bg-[#f6f6f6] hover:text-foreground has-[>svg]:px-4"
                onClick={() => onNight(nowaNoc)}
              >
                <Moon aria-hidden="true" className="size-[15px]" />
                Wpis snu
              </Button>
              <Button className="gap-1.5 shadow-none has-[>svg]:px-4" onClick={() => onNewHabit()}>
                <Plus aria-hidden="true" className="size-[15px]" />
                Dodaj nawyk
              </Button>
            </>
          }
        />

        <div className="box-border flex w-full flex-col gap-4 px-7 pt-6 pb-10">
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
            <HabitsEmpty goalMin={data.sleepGoalMin} clock={clock} onNewHabit={onNewHabit} onNewSleep={() => onNight(nowaNoc)} />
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
                      onChange={(h, date, v, cicho) => {
                        zmien(h, date, v, cicho);
                        // Odhaczony wiersz znika z „Do zrobienia” razem z fokusem
                        window.setTimeout(() => document.activeElement === document.body && tabela.current?.focus({ preventScroll: true }));
                      }}
                      onNew={() => onNewHabit()}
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
                  <div className={cn("[animation-delay:160ms]", WEJSCIE)}>
                    <HabitHeatmap habits={habits} checks={checks} today={today} weekStart={weekStart} />
                  </div>
                </div>
                <aside className="flex min-w-0 flex-col gap-4">
                  <div className={cn("[animation-delay:100ms]", WEJSCIE)}>
                    <LastNight log={noc} today={today} bedtime={bedtime} clock={clock} onEdit={() => onNight(today)} onNew={() => onNight(nowaNoc)} />
                  </div>
                  <div className={cn("[animation-delay:140ms]", WEJSCIE)}>
                    <InsightPanel
                      insight={wniosek}
                      goalMin={data.sleepGoalMin}
                      remindAt={przypomnienie}
                      clock={clock}
                      pending={wniosek.state === "ready" && dueToday(wniosek.habit, checks, today, weekStart) && !checks.get(wniosek.habit.id)?.has(today)}
                      onRemind={przypomnij}
                    />
                  </div>
                  <div className={cn("[animation-delay:180ms]", WEJSCIE)}>
                    <SleepPanel logs={data.sleepLogs} today={today} range={zakres} goalMin={data.sleepGoalMin} bedtime={bedtime} clock={clock} onNight={onNight} />
                  </div>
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
          preset={okno.preset}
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
