"use client";

// Ekran Dziś na telefonie wg MNToday (Northwind): nagłówek z datą i liczbą bloków, pasek dni tygodnia,
// karta „w toku”, podsumowanie z pierścieniem i czterema kafelkami, „Plan dnia” jako oś czasu ze statusami,
// „Nawyki dziś”, karta snu i pływający „+”. Nowe konto wg MNEmptyToday: „Pierwsze kroki” zamiast statystyk.
// Stuknięcie bloku otwiera jego szczegóły (arkusz z kalendarza), a z nich edycję i usuwanie.
import { Fragment, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CalendarDays, Check, ChevronRight, Moon, Plus, Search, X } from "lucide-react";

import { Button, Segment } from "@/components/controls";
import type { BlockDialogInitial } from "@/features/calendar/block-dialog";
import { DeleteBlockDialog } from "@/features/calendar/delete-block-dialog";
import { MBlockDetail } from "@/features/calendar/mobile/m-block-detail";
import { MBlockSheet } from "@/features/calendar/mobile/m-block-sheet";
import { DNI_PELNE, DNI_SKROT } from "@/features/calendar/mobile/pl";
import type { Occurrence } from "@/features/calendar/occurrences";
import { addDays, weekdayOf } from "@/features/calendar/view-range";
import { formatQty, HabitQtyPopover } from "@/features/habits/habit-qty-popover";
import { sleepMinutes } from "@/features/habits/sleep";
import { MInboxBell } from "@/features/notifications/mobile/m-inbox";
import { sportItemHref } from "@/features/sport/model";
import type { ActionResult } from "@/lib/action-result";
import { cn } from "@/lib/utils";
import { formatClockTime } from "@/lib/time/timezones";
import type { TodayData } from "../load-today";
import {
  dayPlan,
  durationLabel,
  nowItem,
  planItemStatus,
  todayHabits,
  type BlockStatus,
  type Kpi,
} from "../model";
import { todaySummaries } from "../today-model";
import type { TodayChange } from "../use-today-store";

const MIESIACE_SKROT = ["sty", "lut", "mar", "kwi", "maj", "cze", "lip", "sie", "wrz", "paź", "lis", "gru"];
const MIESIACE_NOM = ["Styczeń", "Luty", "Marzec", "Kwiecień", "Maj", "Czerwiec", "Lipiec", "Sierpień", "Wrzesień", "Październik", "Listopad", "Grudzień"];
const LIMIT_NAWYKOW = 5;

// Łuk 300°: < 50% terakota, 50–79% żółty, od 80% zieleń marki (kolor + kropka na końcu)
function arcColors(pct: number) {
  return pct >= 80
    ? { arc: "#3f7350", dot: "#2f5239" }
    : pct >= 50
      ? { arc: "#eab308", dot: "#ca8a04" }
      : { arc: "#d9734e", dot: "#b4472a" };
}

const PILL: Record<Kpi["tone"], string> = {
  up: "bg-[#e3ede5] text-brand-foreground",
  dn: "bg-warning-soft text-warning-foreground",
  eq: "bg-subtle text-[#52525b]",
};

// Otwarte okno nad ekranem: szczegóły bloku (klucz wystąpienia), arkusz bloku albo potwierdzenie usunięcia
type Okno =
  | { typ: "szczegoly"; key: string }
  | { typ: "blok"; mode: "create" | "edit"; initial: BlockDialogInitial }
  | { typ: "usun"; occurrence: Occurrence };

// Znacznik statusu po prawej wiersza osi czasu
function Znacznik({ status }: { status: BlockStatus }) {
  if (status === "running") {
    return (
      <span className="inline-flex h-5 flex-none items-center gap-1.5 rounded-md bg-lime px-[7px] text-xs font-medium text-lime-foreground before:size-1.5 before:rounded-full before:bg-current before:content-['']">
        teraz
      </span>
    );
  }
  const baza = "grid size-[22px] flex-none place-items-center rounded-full border-[1.5px]";
  if (status === "done") {
    return (
      <span role="img" aria-label="Zrobiony" className={`${baza} border-brand bg-brand text-white`}>
        <Check size={13} strokeWidth={3} aria-hidden="true" />
      </span>
    );
  }
  if (status === "skipped") {
    return (
      <span role="img" aria-label="Pominięty" className={`${baza} border-[#e4e4e7] bg-[#e4e4e7] text-[#71717a]`}>
        <X size={12} strokeWidth={3} aria-hidden="true" />
      </span>
    );
  }
  return <span role="img" aria-label="Zaplanowany" className={`${baza} border-field-border bg-white/70`} />;
}

export function MToday({
  data,
  nowMin: teraz,
  name,
  applyOptimistic,
  onToggleHabit,
  onQuickAdd,
  onNewHabit,
  noweKonto = false,
  firstSteps = null,
}: {
  // Dane z optymistycznymi zmianami (useTodayStore)
  data: TodayData;
  // Bieżąca minuta w strefie profilu (zegar co minutę w TodayView)
  nowMin: number;
  // Imię w powitaniu
  name: string;
  applyOptimistic: (
    zmiana: TodayChange,
    akcja: () => Promise<ActionResult>,
  ) => Promise<boolean>;
  onToggleHabit: (habitId: string) => void;
  // Pływający „+”: rodzic otwiera arkusz szybkiego dodawania (MQuickAdd)
  onQuickAdd: () => void;
  // „Dodaj nawyk” bez nawyków na dziś: rodzic otwiera okno nowego nawyku
  onNewHabit: () => void;
  // Nowe konto (lista „Pierwsze kroki” i brak statystyk): zamiast statystyk i nawyków lista kroków
  noweKonto?: boolean;
  firstSteps?: React.ReactNode;
}) {
  const router = useRouter();
  const { today, profile } = data;
  const { clock } = profile;

  const [okno, setOkno] = useState<Okno | null>(null);
  const [zakres, setZakres] = useState<"week" | "month">("week");
  const [wszystkieNawyki, setWszystkieNawyki] = useState(false);

  const godz = (minuty: number) =>
    formatClockTime(Math.floor(minuty / 60), minuty % 60, clock);

  const [, miesiac, dzienMiesiaca] = today.split("-").map(Number);
  const wd = weekdayOf(today);
  const { blocks, week, month } = todaySummaries(data, teraz);
  const podsumowanie = zakres === "week" ? week : month;

  const nawyki = todayHabits({
    today,
    weekStart: profile.weekStart,
    habits: data.habits,
    checks: data.checks,
  });
  const odhaczoneNawyki = nawyki.filter((h) => h.done).length;
  const widoczneNawyki = wszystkieNawyki ? nawyki : nawyki.slice(0, LIMIT_NAWYKOW);

  const plan = dayPlan(
    data.occurrencesToday,
    data.categories,
    data.tasks,
    data.sportItems,
    today,
  );
  const trwajacy = nowItem(plan, teraz);
  const wybrane =
    okno?.typ === "szczegoly"
      ? (plan.find((p) => p.key === okno.key)?.occurrence ?? null)
      : null;

  // Pasek dni tygodnia: kropka przy dniach, w których coś się wydarzyło (blok albo trening)
  const dniTygodnia = Array.from({ length: 7 }, (_, i) => addDays(data.weekStartDate, i));
  const maAktywnosc = (d: string) =>
    d <= today && (blocks.some((b) => b.day === d) || data.sportItems.some((i) => i.date === d && !i.planned));

  // Ostatnia noc ze snem z wpisem (do dziś)
  const sen = [...data.sleepLogs]
    .filter((l) => l.date <= today && sleepMinutes(l.sleptAt, l.wokeAt) !== null)
    .sort((a, b) => (a.date < b.date ? 1 : -1))[0];
  const senMin = sen ? sleepMinutes(sen.sleptAt, sen.wokeAt)! : null;

  const naglowek = noweKonto
    ? { tytul: `Cześć, ${name}!`, podtytul: "Zacznijmy od podstaw." }
    : {
        tytul: `${DNI_PELNE[wd]}, ${dzienMiesiaca} ${MIESIACE_SKROT[miesiac - 1]}`,
        podtytul: `Dzień dobry, ${name}${week.total > 0 ? ` · ${week.done} z ${week.total} bloków` : ""}`,
      };

  function otworzNowyBlok() {
    setOkno({
      typ: "blok",
      mode: "create",
      initial: {
        title: "",
        categoryId: null,
        date: today,
        // Najbliższa pełna godzina (najpóźniej 23:00), 60 min — jak „Dodaj blok” na webie
        startMin: Math.min((Math.floor(teraz / 60) + 1) * 60, 23 * 60),
        durationMin: 60,
        recurrence: null,
        note: "",
        remind: true,
      },
    });
  }

  function edytuj(o: Occurrence) {
    // Oryginalna data wystąpienia siedzi w kluczu (blok mógł zostać przesunięty)
    const dataOryginalna = o.key.slice(o.blockId.length + 1);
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
        blockId: o.blockId,
        occurrenceDate: dataOryginalna,
        // Start serii zawsze należy do serii, więc pierwsze wystąpienie ma datę startu bloku
        firstOccurrence:
          data.blocks
            .find((b) => b.id === o.blockId)
            ?.start_local.slice(0, 10) === dataOryginalna,
      },
    });
  }

  const { arc } = arcColors(podsumowanie.percent ?? 0);
  const obwod = 2 * Math.PI * 31;

  return (
    <div className="flex flex-1 flex-col bg-white">
      <header className="flex items-end justify-between gap-2.5 px-4 pt-1 pb-3">
        <div className="min-w-0">
          <h1 className="m-0 text-[30px] leading-9 font-bold tracking-[-0.025em]">{naglowek.tytul}</h1>
          <p className="m-0 mt-0.5 text-sm text-muted-foreground">{naglowek.podtytul}</p>
        </div>
        <div className="flex gap-1 pb-0.5">
          <Link
            href="/szukaj"
            aria-label="Szukaj"
            className="inline-flex size-11 flex-none items-center justify-center rounded-md text-foreground hover:bg-muted"
          >
            <Search size={20} aria-hidden="true" />
          </Link>
          <MInboxBell />
        </div>
      </header>

      {/* Dół: miejsce na pływający „+” nad dolnym paskiem */}
      <div className="flex flex-col gap-4 px-4 pt-0 pb-[120px]">
        {/* Dni tygodnia */}
        <div role="group" aria-label="Tydzień" className="flex justify-between gap-1">
          {dniTygodnia.map((d) => {
            const dzis = d === today;
            return (
              <Link
                key={d}
                href={`/kalendarz?widok=dzien&data=${d}`}
                aria-current={dzis ? "date" : undefined}
                className={cn(
                  "flex flex-1 flex-col items-center gap-1 rounded-[14px] py-2 text-xs font-medium no-underline",
                  dzis ? "bg-foreground text-[#d4d4d8]" : "text-[#71717a]",
                )}
              >
                <span>{DNI_SKROT[weekdayOf(d)]}</span>
                <b className={cn("text-[17px] font-semibold tabular-nums", dzis ? "text-white" : "text-foreground")}>
                  {Number(d.slice(8))}
                </b>
                <i className={cn("size-[5px] rounded-full", maAktywnosc(d) ? "bg-data" : "bg-transparent")} />
              </Link>
            );
          })}
        </div>

        {noweKonto && firstSteps}

        {/* Trwający blok */}
        {trwajacy && (
          <button
            type="button"
            onClick={() => setOkno({ typ: "szczegoly", key: trwajacy.key })}
            className="flex w-full cursor-pointer flex-col gap-2.5 rounded-[18px] border-0 bg-foreground px-4 py-3.5 text-left text-white"
          >
            <span className="flex items-center justify-between">
              <span className="inline-flex h-5 items-center gap-1.5 rounded-md bg-lime px-[7px] text-xs font-medium text-lime-foreground before:size-1.5 before:rounded-full before:bg-current before:content-['']">
                w toku
              </span>
              <span className="text-[13px] text-[#a1a1aa] tabular-nums">{`zostało ${trwajacy.endMin - teraz} min`}</span>
            </span>
            <b className="text-[19px] font-semibold">{trwajacy.title}</b>
            <span aria-hidden="true" className="block h-1.5 overflow-hidden rounded-full bg-white/[.16]">
              <i
                className="block h-full rounded-full bg-lime"
                style={{ width: `${Math.round(((teraz - trwajacy.startMin) / (trwajacy.endMin - trwajacy.startMin)) * 100)}%` }}
              />
            </span>
            <span className="text-[13px] text-[#a1a1aa] tabular-nums">
              {`${godz(trwajacy.startMin)}–${godz(trwajacy.endMin)} · ${trwajacy.categoryName ?? "Bez kategorii"}`}
            </span>
          </button>
        )}

        {/* Podsumowanie: pierścień i cztery kafelki (nie na nowym koncie) */}
        {!noweKonto && (
          <section aria-labelledby="m-podsumowanie" className="flex flex-col gap-3.5 rounded-2xl border border-black/[.08] bg-white p-4">
            <div className="flex items-center justify-between gap-2">
              <h2 id="m-podsumowanie" className="m-0 text-[17px] font-semibold tracking-[-0.01em]">
                {zakres === "week" ? "Ten tydzień" : MIESIACE_NOM[Number(podsumowanie.range.from.slice(5, 7)) - 1]}
              </h2>
              <div className="w-[170px]">
                <Segment
                  ariaLabel="Zakres"
                  value={zakres}
                  onChange={setZakres}
                  options={[
                    { value: "week", label: "Tydzień" },
                    { value: "month", label: "Miesiąc" },
                  ]}
                />
              </div>
            </div>
            <div className="flex items-center gap-3.5">
              <svg width="76" height="76" viewBox="0 0 76 76" role="img" aria-label={podsumowanie.percent === null ? "Brak bloków do podsumowania" : `${podsumowanie.percent}% bloków zrobione`}>
                <circle cx="38" cy="38" r="31" fill="none" stroke="#f1f6f2" strokeWidth="9" />
                {podsumowanie.percent !== null && (
                  <circle cx="38" cy="38" r="31" fill="none" stroke={arc} strokeWidth="9" strokeLinecap="round" strokeDasharray={`${((obwod * podsumowanie.percent) / 100).toFixed(1)} 300`} transform="rotate(-90 38 38)" />
                )}
                <text x="38" y="43" textAnchor="middle" fontSize="16" fontWeight="700" fill="#18181b">
                  {podsumowanie.percent === null ? "—" : `${podsumowanie.percent}%`}
                </text>
              </svg>
              <span className="flex min-w-0 flex-col gap-1">
                <b className="text-[15px]">
                  {podsumowanie.percent === null ? "Brak bloków do podsumowania" : `${podsumowanie.percent}% bloków zrobione`}
                </b>
                <span className="text-[13px] text-muted-foreground">
                  {podsumowanie.total > 0 ? `${podsumowanie.done} z ${podsumowanie.total} bloków` : "Dodaj blok, a policzymy postęp"}
                </span>
                {podsumowanie.deltaPoints !== null && (
                  <span className={cn("inline-flex h-5 w-fit items-center rounded-md px-1.5 text-xs font-medium tabular-nums", PILL[podsumowanie.deltaPoints > 0 ? "up" : podsumowanie.deltaPoints < 0 ? "dn" : "eq"])}>
                    {`${podsumowanie.deltaPoints > 0 ? "+" : podsumowanie.deltaPoints < 0 ? "−" : ""}${Math.abs(podsumowanie.deltaPoints)} pkt`}
                  </span>
                )}
              </span>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              {podsumowanie.kpis.map((k) => (
                <div key={k.key} data-testid="m-kafelek" className="flex min-w-0 flex-col gap-0.5 rounded-[14px] border border-black/[.08] px-3.5 py-3">
                  <span className="text-xs text-muted-foreground">{k.label}</span>
                  <b className="text-[22px] font-bold tracking-[-0.02em] tabular-nums">
                    {k.value}
                    <small className="ml-[3px] text-[13px] font-medium tracking-normal text-muted-foreground">{k.unit}</small>
                  </b>
                  <span className={cn("mt-1 inline-flex h-5 w-fit items-center rounded-md px-1.5 text-xs font-medium tabular-nums", PILL[k.tone])}>
                    {k.delta}
                  </span>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Plan dnia: oś czasu ze statusami; pusty dzień jako karta z zachętą */}
        <section aria-labelledby="m-plan" className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="m-0 flex items-center gap-1.5 text-[17px] font-semibold tracking-[-0.01em]">
              <span id="m-plan">Plan dnia</span>
              <span className="inline-grid h-5 min-w-5 place-items-center rounded-full bg-subtle px-1.5 text-xs font-semibold text-[#52525b]">
                {plan.length}
              </span>
            </h2>
            <Link href="/kalendarz?widok=dzien" className="text-sm font-medium text-brand no-underline">
              Kalendarz
            </Link>
          </div>
          {plan.length === 0 ? (
            <div className="flex flex-col items-center gap-2 rounded-2xl border border-black/[.08] bg-white px-4 py-7 text-center">
              <span aria-hidden="true" className="grid size-10 place-items-center rounded-xl bg-brand-soft text-brand">
                <CalendarDays size={20} />
              </span>
              <p className="m-0 text-sm text-muted-foreground">Nie masz jeszcze bloków na dziś.</p>
              <Button variant="primary" className="mt-1.5" onClick={otworzNowyBlok}>
                Dodaj pierwszy blok
              </Button>
            </div>
          ) : (
            <ul className="m-0 flex list-none flex-col p-0">
              {plan.map((p) => {
                const status = planItemStatus(p, today, teraz);
                const pominiety = status === "skipped";
                const kat = p.categoryName ?? "Bez kategorii";
                const szczegol =
                  status === "running"
                    ? `w toku${p.tasksTotal > 0 ? ` · ${p.tasksDone}/${p.tasksTotal} zadań` : ""}`
                    : pominiety
                      ? "pominięty"
                      : p.tasksTotal > 0
                        ? `${p.tasksDone}/${p.tasksTotal} zadań`
                        : durationLabel(p.endMin - p.startMin);
                const styl: React.CSSProperties = {
                  background: `${p.color}14`,
                  borderLeftColor: p.color,
                };
                const tresc = (
                  <>
                    <span className="flex min-w-0 flex-1 flex-col gap-px">
                      <b className={cn("truncate text-[15px] font-semibold", pominiety && "line-through")}>{p.title}</b>
                      <span className="truncate text-[13px] text-[#52525b]">{`${kat} · ${szczegol}`}</span>
                    </span>
                    <Znacznik status={status} />
                  </>
                );
                const klasy =
                  "my-[3px] flex min-h-11 min-w-0 flex-1 cursor-pointer items-center gap-2.5 rounded-[14px] border-0 border-l-4 border-solid px-3 py-2.5 text-left text-foreground no-underline outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring focus-visible:outline-solid";
                return (
                  <li key={p.key} className={cn("flex gap-3", pominiety && "opacity-55")}>
                    <span className="w-11 flex-none pt-[13px] text-right text-[13px] text-muted-foreground tabular-nums">
                      {godz(p.startMin)}
                    </span>
                    {p.kind !== "block" ? (
                      // Trening: tylko do odczytu, prowadzi do podglądu na /sport
                      <Link href={sportItemHref({ date: today, key: p.key })} className={klasy} style={styl}>
                        {tresc}
                      </Link>
                    ) : (
                      <button type="button" onClick={() => setOkno({ typ: "szczegoly", key: p.key })} className={klasy} style={styl}>
                        {tresc}
                      </button>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
          {noweKonto && plan.length > 0 && (
            <p className="m-0 px-1 pt-2 text-center text-[13px] text-muted-foreground">
              Reszta dnia jest wolna. Dodaj blok przyciskiem + albo przeciągnij w kalendarzu.
            </p>
          )}
        </section>

        {/* Nawyki dziś: grupa wierszy z kółkiem i serią; bez nawyków „Dodaj nawyk” */}
        {!noweKonto && (
          <section aria-labelledby="m-nawyki" className="flex flex-col gap-2.5">
            <div className="flex items-center justify-between gap-2">
              <h2 className="m-0 flex items-center gap-1.5 text-[17px] font-semibold tracking-[-0.01em]">
                <span id="m-nawyki">Nawyki dziś</span>
                <span className="inline-grid h-5 min-w-5 place-items-center rounded-full bg-subtle px-1.5 text-xs font-semibold text-[#52525b] tabular-nums">
                  {`${odhaczoneNawyki}/${nawyki.length}`}
                </span>
              </h2>
              <Link href="/nawyki" className="text-sm font-medium text-brand no-underline">
                Wszystkie
              </Link>
            </div>
            {nawyki.length === 0 ? (
              <div className="flex flex-col items-start gap-2 rounded-2xl border border-black/[.08] bg-white px-4 py-4">
                <b className="font-medium">Brak nawyków</b>
                <span className="text-[13px] text-muted-foreground">Codziennie albo w wybrane dni tygodnia.</span>
                <Button variant="secondary" onClick={onNewHabit}>
                  Dodaj nawyk
                </Button>
              </div>
            ) : (
              <div className="overflow-hidden rounded-2xl border border-black/[.08] bg-white">
                {widoczneNawyki.map((h) => {
                  const czesc = data.progress?.find((p) => p.habitId === h.id)?.qty ?? 0;
                  const kolko = (
                    <button
                      type="button"
                      aria-pressed={h.done}
                      aria-label={h.name}
                      onClick={h.goal ? undefined : () => onToggleHabit(h.id)}
                      className={cn(
                        "grid size-6 flex-none cursor-pointer place-items-center rounded-full border-[1.5px] p-0 outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring focus-visible:outline-solid",
                        h.done ? "border-brand bg-brand text-white" : "border-field-border bg-white text-transparent",
                      )}
                    >
                      <Check size={14} strokeWidth={3} aria-hidden="true" />
                      {h.goal && <span className="sr-only">{`${formatQty(h.done ? h.goal.qty : czesc)} z ${formatQty(h.goal.qty)} ${h.goal.unit}`}</span>}
                    </button>
                  );
                  return (
                    <div key={h.id} className="flex min-h-[50px] items-center gap-3 border-b border-black/[.06] px-3.5 py-2.5 last:border-b-0">
                      {h.goal ? (
                        <HabitQtyPopover
                          habit={{ id: h.id, name: h.name, goalQty: h.goal.qty, goalUnit: h.goal.unit }}
                          date={today}
                          qty={czesc}
                          done={h.done}
                          trigger={kolko}
                        />
                      ) : (
                        <Fragment>{kolko}</Fragment>
                      )}
                      <span className="min-w-0 flex-1 truncate text-[15px] font-medium">{h.name}</span>
                      {h.streak.value >= 1 && (
                        <span className="text-xs text-muted-foreground tabular-nums">
                          {`seria ${h.streak.value}${h.streak.unit === "weeks" ? " tyg." : ""}`}
                        </span>
                      )}
                    </div>
                  );
                })}
                {nawyki.length > LIMIT_NAWYKOW && (
                  <button
                    type="button"
                    aria-expanded={wszystkieNawyki}
                    onClick={() => setWszystkieNawyki((w) => !w)}
                    className="flex min-h-11 w-full cursor-pointer items-center justify-center border-0 bg-white text-sm font-medium text-brand outline-none"
                  >
                    {wszystkieNawyki ? "Mniej" : `Pokaż wszystkie (${nawyki.length})`}
                  </button>
                )}
              </div>
            )}
          </section>
        )}

        {/* Sen z ostatniej nocy */}
        {!noweKonto && sen && senMin !== null && (
          <Link
            href="/nawyki"
            className="flex items-center gap-3 rounded-2xl border border-[#e3ede5] bg-brand-soft px-4 py-3.5 text-foreground no-underline"
          >
            <span aria-hidden="true" className="grid size-9 flex-none place-items-center rounded-[10px] bg-white text-brand">
              <Moon size={18} />
            </span>
            <span className="flex-1">
              <b className="block font-semibold">{`Sen: ${Math.floor(senMin / 60)}:${String(senMin % 60).padStart(2, "0")}`}</b>
              <span className="text-[13px] text-muted-foreground tabular-nums">{`${sen.sleptAt} → ${sen.wokeAt}`}</span>
            </span>
            <ChevronRight size={18} aria-hidden="true" className="text-[#a1a1aa]" />
          </Link>
        )}
      </div>

      <button
        type="button"
        aria-label="Szybko dodaj"
        onClick={onQuickAdd}
        className="m-fab"
      >
        <Plus size={24} aria-hidden="true" />
      </button>

      {wybrane && (
        <MBlockDetail
          occurrence={wybrane}
          tasks={data.tasks}
          category={data.categories.find((k) => k.id === wybrane.categoryId)}
          clock={clock}
          applyOptimistic={applyOptimistic}
          onEdit={() => edytuj(wybrane)}
          onDelete={() => setOkno({ typ: "usun", occurrence: wybrane })}
          onClose={() => setOkno(null)}
        />
      )}
      {okno?.typ === "blok" && (
        <MBlockSheet
          key={`${okno.initial.blockId ?? "nowy"}:${okno.initial.occurrenceDate ?? okno.initial.date}`}
          mode={okno.mode}
          initial={okno.initial}
          categories={data.categories}
          clock={clock}
          weekStart={profile.weekStart}
          today={today}
          tasks={data.tasks}
          applyOptimistic={applyOptimistic}
          onDone={() => {
            setOkno(null);
            // Akcje bloku odświeżają tylko /kalendarz, więc Dziś pobiera dane sam
            router.refresh();
          }}
        />
      )}
      {okno?.typ === "usun" && (
        <DeleteBlockDialog
          tel
          occurrence={okno.occurrence}
          clock={clock}
          onDeleted={() => {
            setOkno(null);
            router.refresh();
          }}
          onCancel={() => setOkno(null)}
        />
      )}
    </div>
  );
}
