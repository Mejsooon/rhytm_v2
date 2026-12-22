"use client";

// The trip on Today: a block under a button beside the title from 7 days before the trip, a card above the day flow on
// trip days. Payment, packing and expenses are saved in place, with "Cofnij" in the toast.
import { useState, type ReactNode } from "react";
import Link from "next/link";
import { Check, Plane } from "lucide-react";
import { toast } from "sonner";

import type { IsoDate } from "@/components/controls/calendar-math";
import { HEADING_PANEL_LINK, HeadingPanel } from "@/components/page-heading";
import { SECTION_LINK, SectionCard } from "@/components/section-card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { WEEKDAYS_SHORT } from "@/features/calendar/pl";
import { weekdayOf } from "@/features/calendar/view-range";
import { parseAmount } from "@/features/money/model";
import { plPlural } from "@/features/sport/model";
import type { TodayTripData } from "@/features/travel/load-travel";
import { bookingName, dm, flightLegs, hoursText, localClock, nights, pointAt, timeText, tripCard, tripMoney, whenText, type TripTodo } from "@/features/travel/model";
import { useTripSave } from "@/features/travel/use-trip-save";
import { cn } from "@/lib/utils";
import { CK } from "./day-flow";

const COLUMN = "min-w-0 border-l border-black/[.07] px-6 py-5 first:border-l-0";
const BTN = "h-8 rounded-md border-black/10 bg-white px-3 shadow-xs";
const INPUT = "h-8 min-w-0 rounded-md border-[#e4e4e7] bg-white px-2.5 text-[13.5px] md:text-[13.5px] shadow-xs";

const shortDay = (d: IsoDate) => `${WEEKDAYS_SHORT[weekdayOf(d)]}. ${dm(d)}`;
const todoKey = (todo: TripTodo) => (todo.kind === "pay" ? todo.booking.id : todo.kind === "item" ? todo.item.id : todo.kind);

function useTripCard(trip: TodayTripData, nowMin: number) {
  const { context } = trip;
  const { today } = trip.trip;
  const save = useTripSave({ data: trip.trip.data, today, defaultAccountId: trip.defaultAccountId });
  const { data } = save;
  const card = tripCard({ ...trip.trip, data, nowMin }, context.timezone);
  const money = (cents: number) => tripMoney(cents, context.currency);
  const tripHref = `/podroze/${data.trip.id}`;
  // Items checked here stay on the list, crossed out, until the next day. shortcut: only until the page reloads,
  // because the database does not know the day an item was packed
  const [checkedOff, setCheckedOff] = useState<{ day: IsoDate; todo: TripTodo }[]>([]);
  const openKeys = new Set(card.todo.map(todoKey));
  const checkedTodos = checkedOff
    .filter((o) => o.day === today && !openKeys.has(todoKey(o.todo)))
    .map((o) => o.todo)
    .filter((todo) => data.bookings.some((b) => b.id === todoKey(todo)) || data.items.some((i) => i.id === todoKey(todo)));
  // Payments from the nearest due date, then packing in list order, days without a plan at the end
  const orderKey = (todo: TripTodo) => (todo.kind === "pay" ? `0${todo.booking.dueDate ?? "9999"}` : todo.kind === "days" ? "2" : `1${todo.kind === "item" ? String(data.items.findIndex((i) => i.id === todo.item.id)).padStart(4, "0") : ""}`);
  const todos = [...card.todo, ...checkedTodos].sort((a, b) => orderKey(a).localeCompare(orderKey(b)));
  const remember = (todo: TripTodo) => setCheckedOff((o) => [...o.filter((x) => todoKey(x.todo) !== todoKey(todo)), { day: today, todo }]);

  const account = trip.accounts.find((a) => a.id === trip.defaultAccountId)?.name;
  const todoRows = todos.map((todo) => {
    const key = todoKey(todo);
    const done = !openKeys.has(key);
    if (todo.kind === "pay") {
      const { title, dueDate, kind } = todo.booking;
      const dueText = !dueDate ? "" : dueDate < today ? `, po terminie (${dm(dueDate)})` : dueDate === today ? `, dziś${kind === "stay" ? " na miejscu" : ""}` : ` do ${shortDay(dueDate)}`;
      return (
        <TodoRow
          key={key}
          t={`Zapłać: ${bookingName(title)}`}
          s={done ? `${money(todo.left)} opłacone, ${data.trip.inMoney ? "w Pieniądzach" : "poza Pieniędzmi"}` : `${money(todo.left)}${dueText}`}
          done={done}
          label={done ? `Opłacone: ${bookingName(title)}` : `Oznacz jako opłacone: ${bookingName(title)}`}
          // Only "Cofnij" in the toast reverts a payment: unchecking would also take away an earlier advance
          onToggle={
            done
              ? undefined
              : () => {
                  remember(todo);
                  void save.payBooking(todo.booking.id, `Opłacone: ${bookingName(title)}, ${money(todo.left)}${data.trip.inMoney ? ` · w Pieniądzach${account ? ` z konta ${account}` : ""}` : ""}`);
                }
          }
        />
      );
    }
    if (todo.kind === "item") {
      const { title } = todo.item;
      return (
        <TodoRow
          key={key}
          t={`Spakuj: ${title}`}
          done={done}
          label={`${done ? "Cofnij" : "Odhacz"}: Spakuj: ${title}`}
          onToggle={() => {
            remember(todo);
            void save.toggleItem(todo.item.id, !done, done ? `Spakuj: ${title} · cofnięte` : `${title} · spakowane`);
          }}
        />
      );
    }
    if (todo.kind === "pack") return <TodoRow key={key} t={`Spakuj ${plPlural(todo.left, "rzecz", "rzeczy", "rzeczy")}`} s={`gotowe ${todo.done} z ${todo.all}`} go={{ t: "Lista", href: `${tripHref}?okno=lista` }} />;
    const { days } = todo;
    return (
      <TodoRow
        key={key}
        t={days.length === 1 ? `Dzień ${days[0].day} bez planu` : days.length < 4 ? `Dni ${days.map((d) => d.day).join(", ")} bez planu` : `${plPlural(days.length, "dzień", "dni", "dni")} bez planu`}
        s={`${days.length > 1 ? "od " : ""}${shortDay(days[0].date)}`}
        go={{ t: "Zaplanuj", href: `${tripHref}?okno=punkt&dzien=${days[0].day}` }}
      />
    );
  });
  return { save, data, card, money, tripHref, todoRows, todoCount: card.todo.length };
}

function TodoRow({ t, s, done = false, label, onToggle, go }: { t: string; s?: string; done?: boolean; label?: string; onToggle?: () => void; go?: { t: string; href: string } }) {
  return (
    <li className="flex items-center gap-3 border-t border-black/[.07] py-[7px] first:border-t-0">
      {go ? (
        <i aria-hidden="true" className="mx-[5px] size-1.5 flex-none rounded-full bg-[#d08a2a]" />
      ) : (
        // aria-disabled instead of disabled: focus stays on the checked item
        <button type="button" className={cn(CK, "aria-disabled:cursor-default")} aria-pressed={done} aria-label={label} aria-disabled={!onToggle} onClick={onToggle}>
          <Check size={14} aria-hidden="true" />
        </button>
      )}
      <span className="flex min-w-0 flex-1 flex-col">
        <b className={cn("font-medium break-words", done && "text-muted-foreground")}>{t}</b>
        {s && <small className="text-[12.5px] leading-[17px] text-muted-foreground">{s}</small>}
      </span>
      {go && (
        <Link href={go.href} className="text-[13px] font-medium text-[#2f5239] no-underline hover:underline">
          {go.t}
        </Link>
      )}
    </li>
  );
}

// The state of the list lives outside the block, so an item checked here is still crossed out when the block opens again
export function TripSoonPanel({ trip, nowMin }: { trip: TodayTripData; nowMin: number }) {
  const { data, tripHref, todoRows } = useTripCard(trip, nowMin);
  const { trip: t } = data;
  const flight = flightLegs(data, trip.context.timezone)[0];
  const nightCount = nights(t);
  const when = whenText(t, trip.trip.today);
  return (
    <HeadingPanel
      label={`${t.title} ${when}`}
      title={
        <>
          <b>Wyjazd</b> · {when}
        </>
      }
      side={
        <Link href={tripHref} className={HEADING_PANEL_LINK}>
          Otwórz →
        </Link>
      }
      ask={{ detail: `wyjazd ${t.title}`, module: "travel" }}
    >
      <div className="flex items-center gap-3 px-5 pt-4 pb-2.5">
        <span className="grid size-9 flex-none place-items-center rounded-[8px] bg-[#e7f1f4] text-[#0e7490]">
          <Plane size={14} aria-hidden="true" />
        </span>
        <span className="flex min-w-0 flex-1 flex-col">
          <b className="truncate text-base leading-[22px] font-semibold">{t.title}</b>
          <small className="text-[12.5px] leading-[17px] text-muted-foreground">
            {flight ? `wylot ${shortDay(flight.date)} o ${timeText(flight.startMin, trip.context.clock)}` : `początek ${shortDay(t.start)}`}
            {` · ${nightCount ? plPlural(nightCount, "noc", "noce", "nocy") : "jeden dzień"}`}
          </small>
        </span>
      </div>
      <div className="px-5 pb-2.5">
        <ul className="m-0 list-none border-t border-black/[.07] p-0 text-sm [&>li]:min-h-12">
          {todoRows.length ? todoRows : <li className="flex items-center text-[13.5px] text-[#52525b]">Wszystko opłacone, spakowane i zaplanowane.</li>}
        </ul>
      </div>
    </HeadingPanel>
  );
}

export function TripDayCard({ trip, nowMin }: { trip: TodayTripData; nowMin: number }) {
  const { save, data, card, money, tripHref, todoRows, todoCount } = useTripCard(trip, nowMin);
  const { clock, timezone } = trip.context;
  const { next, rows, phase } = card;
  const time = (min: number) => timeText(min, clock);
  const departsToday = phase === "fly" && rows.some((r) => r.flight);

  async function copy(code: string) {
    try {
      await navigator.clipboard.writeText(code);
      toast(`Skopiowano kod ${code}`);
    } catch {
      toast.error("Nie udało się skopiować kodu. Zezwól przeglądarce na schowek i spróbuj ponownie.");
    }
  }

  const flight = next?.flight;
  const point = next?.point;
  const details = flight
    ? [flight.number, flight.endMin !== null && `lądowanie ${time(flight.endMin)}${flight.endDate > flight.date ? " (+1)" : ""}, ${flight.to.city}`]
    : point
      ? [point.atStay ? data.trip.stay : point.place !== point.title && point.place, point.cost > 0 && `${money(point.cost)} w planie`]
      : [];
  const untimed = rows.filter((r) => r.startMin === null).map((r) => r.title);

  return (
    <SectionCard
      name="Wyjazd"
      meta={
        <>
          {data.trip.title} · {phase === "fly" && `dziś ${departsToday ? "wylot" : "wyjazd"} · `}dzień {card.day} z {card.days}
        </>
      }
      side={
        <Link href={tripHref} className={SECTION_LINK}>
          Otwórz wyjazd →
        </Link>
      }
      className="animate-[rh-rise_.5s_cubic-bezier(.16,1,.3,1)_both] [animation-delay:60ms]"
    >
      <div className="grid grid-cols-3 [&_.kk-12]:block">
        {rows.length === 0 ? (
          <div className={cn(COLUMN, "col-span-2 flex flex-col items-start")}>
            <span className="kk-12">Plan na dziś</span>
            <b className="mt-2 text-base leading-[22px] font-semibold">Nic w planie</b>
            <Button asChild variant="outline" size="sm" className={cn(BTN, "mt-3")}>
              <Link href={`${tripHref}?okno=punkt&dzien=${card.day}`}>Dodaj plan dnia</Link>
            </Button>
          </div>
        ) : (
          <>
            <div className={cn(COLUMN, "flex flex-col items-start")}>
              <span className="kk-12">
                Następne{next && next.startMin !== null && <> · <b>za {hoursText(card.nextIn)}</b></>}
              </span>
              {next && next.startMin !== null ? (
                <>
                  <span className="mt-2 text-[34px] leading-[38px] font-semibold tracking-[-.04em] text-[#0e7490] tabular-nums">{time(next.startMin)}</span>
                  <b className="text-base leading-[22px] font-semibold">{next.title}</b>
                  <p className="m-0 mt-0.5 text-[13.5px] text-[#52525b]">{details.filter(Boolean).join(" · ")}</p>
                  {flight?.code ? (
                    <Button variant="outline" size="sm" title={flight.code} className={cn(BTN, "mt-3 max-w-full")} aria-label={`Kopiuj kod rezerwacji ${flight.code}`} onClick={() => void copy(flight.code)}>
                      Kod <span className="truncate font-mono font-normal">{flight.code}</span>
                    </Button>
                  ) : (
                    point &&
                    pointAt(data.trip, point) && (
                      <Button asChild variant="outline" size="sm" className={cn(BTN, "mt-3")}>
                        <Link href={tripHref}>Pokaż na mapie</Link>
                      </Button>
                    )
                  )}
                </>
              ) : (
                <>
                  <b className="mt-2 text-base leading-[22px] font-semibold">Nic więcej o stałej godzinie</b>
                  {untimed.length > 0 && <p className="m-0 mt-0.5 text-[13.5px] text-[#52525b]">{`Bez godziny: ${untimed.join(", ")}`}</p>}
                </>
              )}
            </div>
            <div className={COLUMN}>
              <span className="kk-12">Plan na dziś</span>
              <ol className="m-0 mt-2 list-none p-0">
                {rows.map((r) => {
                  const isNext = r.key === next?.key;
                  return (
                    <li
                      key={r.key}
                      className={cn(
                        "relative grid min-h-[34px] grid-cols-[44px_10px_minmax(0,1fr)] items-center gap-2.5 text-sm not-last:after:absolute not-last:after:top-1/2 not-last:after:left-[58px] not-last:after:h-full not-last:after:w-px not-last:after:bg-black/[.12] not-last:after:content-['']",
                        clock === "12" && "grid-cols-[64px_10px_minmax(0,1fr)] not-last:after:left-[78px]",
                        r.past && "text-muted-foreground",
                        isNext && "font-semibold",
                      )}
                    >
                      <span className={cn("font-mono text-[12.5px] whitespace-nowrap text-[#52525b]", isNext && "text-[#0e7490]")}>{r.startMin === null ? "—" : time(r.startMin)}</span>
                      <i
                        aria-hidden="true"
                        className={cn("z-1 size-[9px] rounded-full border-[1.5px] border-[#a1a1aa] bg-white", r.past && "bg-[#a1a1aa]", isNext && "border-[#0e7490] bg-[#0e7490]")}
                      />
                      <span className="truncate" title={r.title}>
                        {r.title}
                      </span>
                    </li>
                  );
                })}
              </ol>
            </div>
          </>
        )}
        {phase === "fly" ? (
          <div className={COLUMN}>
            <span className="kk-12">
              Przed wyjściem · <b>{todoCount ? `zostało ${todoCount}` : "wszystko gotowe"}</b>
            </span>
            <ul className="m-0 mt-2 max-h-[280px] list-none overflow-y-auto p-0 text-sm [&>li]:min-h-10 [&>li]:py-1.5">{todoRows}</ul>
          </div>
        ) : (
          <Expenses
            spentToday={money(card.spentToday)}
            total={card.money.total}
            budget={data.trip.budget}
            money={money}
            currency={trip.context.currency}
            onAdd={(id, description, amount) => {
              // At the destination it may still be yesterday: the expense then goes to the day on the screen. Tomorrow
              // of the profile cannot be saved
              const { today } = trip.trip;
              return save.addExpense(
                { id, description, amount, ...(today < localClock(timezone, new Date()).today && { date: today }) },
                `${description} · ${money(amount)}${data.trip.inMoney ? " w Pieniądzach, kategoria Podróże" : " w wydatkach wyjazdu"}`,
              );
            }}
          />
        )}
      </div>
    </SectionCard>
  );
}

function Expenses({
  spentToday,
  total,
  budget,
  money,
  currency,
  onAdd,
}: {
  spentToday: ReactNode;
  total: number;
  budget: number;
  money: (cents: number) => string;
  currency: string;
  onAdd: (id: string, description: string, amount: number) => Promise<boolean>;
}) {
  const [fields, setFields] = useState({ id: "", name: "", amount: "" });
  const [tried, setTried] = useState(false);
  const name = fields.name.trim();
  const amount = parseAmount(fields.amount) ?? 0;
  const error = !tried ? "" : !name ? "Wpisz, na co poszło." : amount <= 0 ? "Wpisz kwotę w złotych, np. 24,50." : "";
  const overBudget = total > budget;

  async function add(form: HTMLFormElement) {
    const [nameInput, amountInput] = form.querySelectorAll("input");
    if (!name || amount <= 0) {
      setTried(true);
      (name ? amountInput : nameInput).focus();
      return;
    }
    // A failed entry returns to the fields with its id: a retry after a broken response does not add it twice
    const entry = { ...fields, id: fields.id || crypto.randomUUID() };
    setTried(false);
    setFields({ id: "", name: "", amount: "" });
    nameInput.focus();
    // Unless the next one is already there
    if (!(await onAdd(entry.id, name, amount))) setFields((p) => (p.name || p.amount ? p : entry));
  }

  return (
    <div className={COLUMN}>
      <span className="kk-12">
        Wydatki · dziś <b>{spentToday}</b>
      </span>
      <div className="mt-3 mb-2 flex justify-between gap-3 text-[13.5px] text-[#52525b]">
        <span>
          <b className="font-semibold text-[#18181b]">{money(total)}</b> z {money(budget)}
        </span>
        <span className={cn(overBudget && "text-[#b42318]")}>{overBudget ? `ponad budżet o ${money(total - budget)}` : `zostało ${money(budget - total)}`}</span>
      </div>
      <Progress
        value={Math.min(100, Math.max(0, (total / budget) * 100))}
        aria-label="Budżet wyjazdu"
        className={cn("bg-[rgba(63,115,80,.2)] *:data-[slot=progress-indicator]:bg-[#3f7350]", overBudget ? "*:data-[slot=progress-indicator]:bg-[#d1453b]" : total >= budget * 0.9 && "*:data-[slot=progress-indicator]:bg-[#d08a2a]")}
      />
      <form
        noValidate
        className="mt-4 grid grid-cols-[minmax(0,1fr)_76px_auto] gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          void add(e.currentTarget);
        }}
      >
        <Input
          autoComplete="off"
          maxLength={200}
          placeholder="np. Kawa"
          aria-label="Nowy wydatek: nazwa"
          aria-invalid={error !== "" && !name}
          aria-describedby={error ? "tc-e" : undefined}
          value={fields.name}
          onChange={(e) => setFields({ ...fields, name: e.target.value })}
          className={INPUT}
        />
        <Input
          autoComplete="off"
          inputMode="decimal"
          placeholder={`0 ${currency}`}
          aria-label="Nowy wydatek: kwota"
          aria-invalid={error !== "" && amount <= 0}
          aria-describedby={error ? "tc-e" : undefined}
          value={fields.amount}
          onChange={(e) => setFields({ ...fields, amount: e.target.value })}
          className={INPUT}
        />
        <Button type="submit" variant="outline" size="sm" className={BTN}>
          Dodaj
        </Button>
      </form>
      {error && (
        <span id="tc-e" role="alert" className="mt-1.5 block text-[12.5px] text-[#b42318]">
          {error}
        </span>
      )}
    </div>
  );
}
