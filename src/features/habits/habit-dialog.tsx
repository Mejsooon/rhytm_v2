"use client";

// Saving is not optimistic: the dialog is locked meanwhile, an error stays in it, and success closes it and shows a
// toast with an undo.
import { useState, type KeyboardEvent } from "react";
import Link from "next/link";
import { RotateCcw } from "lucide-react";

import type { IsoDate } from "@/components/controls/calendar-math";
import { StepDialog } from "@/components/step-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { addDays, weekdayOf } from "@/features/calendar/view-range";
import { showLimit } from "@/features/plan/limits";
import { hhmm, parseHour } from "@/features/sport/model";
import { BTN, LBL_12 as LABEL, FERR, FLD, STEP, INPUT, SEGMENT, SportDialog, SwitchRow, useSave, useUndoToast } from "@/features/sport/sport-dialog";
import { CHIP } from "@/features/today/move-dialog";
import { formatClockTime } from "@/lib/time/timezones";
import { cn } from "@/lib/utils";
import { createHabit, discardHabit, setHabitArchived, undoHabitArchive, undoHabitEdit, updateHabit } from "./actions";
import type { BlockSeries } from "./block-items";
import { HABIT_ICONS, HABIT_PALETTE, HabitIcon } from "./habit-icon";
import {
  activeVersion,
  archivedSince,
  isMinutes,
  linkOn,
  TODAY_LIMIT,
  type Habit,
  type HabitColorKey,
  type HabitIconKey,
  type ScheduleType,
} from "./model";
import { describeSchedule, restoredNote, WEEKDAYS_SHORT } from "./text";

const SCHEDULE_TYPES: [ScheduleType, string][] = [
  ["daily", "Codziennie"],
  ["weekdays", "Wybrane dni"],
  ["times_per_week", "X razy w tygodniu"],
];
// Index 0 = Monday
const WEEKDAY_NAMES = ["poniedziałek", "wtorek", "środa", "czwartek", "piątek", "sobota", "niedziela"];

const CARD =
  "h-auto flex-1 shrink flex-col items-start justify-start gap-px rounded-[8px] border border-black/[.07] bg-white px-3.5 py-3 text-left text-sm leading-5 whitespace-normal text-[#18181b] hover:border-[#c4c4cc] hover:bg-white hover:text-[#18181b] data-[state=on]:border-[#18181b] data-[state=on]:bg-[#f6faf7] data-[state=on]:text-[#18181b]";

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  // A given habit = edit mode
  habit?: Habit;
  weekStart: "mon" | "sun";
  clock: "24" | "12";
  today: IsoDate;
  series: BlockSeries[];
  // Archived habits: the same name in a new habit offers restoring
  archived: { id: string; name: string; note: string }[];
  preset?: {
    name: string;
    icon: HabitIconKey;
    color: HabitColorKey;
    goal?: { qty: number; unit: string };
    countsReading?: boolean;
    remindAt?: string;
  };
  othersOnToday: number;
};

export function HabitDialog({ open, ...props }: Props) {
  // The form mounts only when the dialog opens, so every opening starts with fresh values
  return open ? <HabitForm {...props} /> : null;
}

function HabitForm({ onOpenChange, habit, weekStart, clock, today, series, archived, preset, othersOnToday }: Omit<Props, "open">) {
  // The version that applies today (the first one when all are in the future)
  const version = habit ? (activeVersion(habit, today) ?? habit.schedules[0] ?? null) : null;
  const link = habit ? linkOn(habit, today) : null;
  // A series that is not on the list has already ended: the habit is then separate on the list
  const currentBlockId = series.find((s) => s.id === link?.blockId)?.id ?? null;

  const [name, setName] = useState(habit?.name ?? preset?.name ?? "");
  const [icon, setIcon] = useState<HabitIconKey>(habit?.icon ?? preset?.icon ?? "act");
  const [color, setColor] = useState<HabitColorKey>(habit?.color ?? preset?.color ?? "szalwia");
  const initialGoal = habit ? habit.goalQty : preset?.goal?.qty;
  const [goalMode, setGoalMode] = useState(initialGoal ? "amount" : "done");
  const [amountText, setAmountText] = useState(initialGoal ? String(initialGoal).replace(".", ",") : "20");
  const [unit, setUnit] = useState(habit?.goalUnit ?? preset?.goal?.unit ?? "min");
  const [reading, setReading] = useState(habit?.countsReading ?? preset?.countsReading ?? false);
  const [scheduleType, setScheduleType] = useState<ScheduleType>(version?.type ?? "daily");
  const [days, setDays] = useState<number[]>(version?.type === "weekdays" ? version.weekdays : [1, 2, 3, 4, 5]);
  const [times, setTimes] = useState(version?.timesPerWeek ?? 3);
  const [inBlock, setInBlock] = useState(currentBlockId !== null);
  const [blockId, setBlockId] = useState(currentBlockId ?? series[0]?.id ?? null);
  const [reminderOn, setReminderOn] = useState(habit ? habit.remindAt !== null : true);
  const [time, setTime] = useState(habit?.remindAt ?? preset?.remindAt ?? "08:00");
  const [showOnToday, setShowOnToday] = useState(habit?.showOnToday ?? othersOnToday < TODAY_LIMIT);
  // Empty fields turn red only after an attempt to save
  const [tried, setTried] = useState(false);
  const trimmedName = name.trim();
  const archivedMatch = habit ? undefined : archived.find((a) => a.name.trim().toLowerCase() === trimmedName.toLowerCase());
  // A new habit is added in three steps, an edit is one dialog. A preset with a goal (reading) starts at its settings,
  // unless the first step has something to say: the same habit is in the archive
  const [step, setStep] = useState(preset?.goal && !archivedMatch ? 2 : 1);
  const [error, setError] = useState("");
  const { pending, save: send } = useSave();
  const undoToast = useUndoToast();

  const amount = Number(amountText.replace(",", "."));
  const badAmount = goalMode === "amount" && !(amount > 0);
  const badUnit = goalMode === "amount" && unit.trim() === "";
  const inMinutes = goalMode === "amount" && isMinutes(unit);
  const noDays = scheduleType === "weekdays" && days.length === 0;
  const minutes = parseHour(time);
  const badTime = reminderOn && minutes === null;
  const timeText = minutes === null ? "" : formatClockTime(Math.floor(minutes / 60), minutes % 60, clock);

  const isScheduled = (d: IsoDate) => scheduleType !== "weekdays" || days.includes(weekdayOf(d));
  const daysText = describeSchedule({ validFrom: today, type: "weekdays", weekdays: days, timesPerWeek: null });
  const scheduleText =
    scheduleType === "times_per_week"
      ? `${times}× w tygodniu`
      : scheduleType === "daily" || days.length === 7
        ? "Codziennie"
        : noDays
          ? "wybierz dni"
          : daysText.replaceAll(", ", " · ");
  const weekOrder = weekStart === "sun" ? [7, 1, 2, 3, 4, 5, 6] : [1, 2, 3, 4, 5, 6, 7];

  const selectedSeries = inBlock ? series.find((s) => s.id === blockId) : undefined;
  const blockMissesDays = selectedSeries && weekOrder.some((n) => (scheduleType !== "weekdays" || days.includes(n)) && !selectedSeries.weekdays.includes(n));
  // The limit concerns only turning on: a habit already shown on today loses nothing
  const todayFull = !showOnToday && !habit?.showOnToday && othersOnToday >= TODAY_LIMIT;

  // Saving skips the schedule of an archived habit (it would restore it silently); the block is saved as usual
  const isArchived = habit !== undefined && archivedSince(habit, today) !== null;
  const firstTime = [1, 2, 3, 4, 5, 6].map((n) => addDays(today, n)).find(isScheduled);
  const footer = noDays
    ? "Brakuje dni harmonogramu"
    : isArchived
      ? "Nawyk jest w archiwum"
      : isScheduled(today)
        ? `Dziś (${WEEKDAY_NAMES[weekdayOf(today) - 1]}) już w planie`
        : `Pierwszy raz: ${firstTime ? WEEKDAY_NAMES[weekdayOf(firstTime) - 1] : ""}`;

  // Only the step on the screen is checked
  function next() {
    const ready = step === 1 ? trimmedName !== "" : !badAmount && !badUnit && !noDays;
    setTried(!ready);
    if (ready) return setStep(step + 1);
    const missingField = step === 1 ? "habit-name" : badAmount ? "habit-amount" : badUnit ? "habit-unit" : null;
    if (missingField) document.getElementById(missingField)?.focus();
  }
  // Enter in a field goes on like the button on the right
  const enter = (e: KeyboardEvent) => {
    if (e.key !== "Enter" || !(e.target instanceof HTMLInputElement)) return;
    e.preventDefault();
    if (step < 3) next();
    else void save();
  };

  async function save() {
    setTried(true);
    const missingField = !trimmedName ? "habit-name" : badAmount ? "habit-amount" : badUnit ? "habit-unit" : badTime ? "habit-time" : null;
    if (missingField) return document.getElementById(missingField)?.focus();
    if (noDays) return;
    setError("");
    const selectedBlockId = inBlock ? blockId : null;
    const input = {
      name: trimmedName,
      schedule: {
        type: scheduleType,
        weekdays: scheduleType === "weekdays" ? days : [],
        timesPerWeek: scheduleType === "times_per_week" ? times : null,
      },
      remindAt: reminderOn && minutes !== null ? hhmm(minutes) : null,
      showOnToday,
      // A new simple habit sends no goal; in an edit null clears it
      goal: goalMode === "amount" ? { qty: amount, unit: unit.trim() } : habit?.goalQty ? null : undefined,
      // With a unit other than minutes there is no switch, so it is not saved as on
      countsReading: inMinutes && reading,
      icon,
      color,
      // An unchanged block is left alone, together with links from a future date
      blockId: selectedBlockId === currentBlockId ? undefined : selectedBlockId,
    };
    if (habit) {
      const result = await send(() => updateHabit(habit.id, input));
      if (!result) return;
      if (!result.ok) return setError(result.message);
      const { undo } = result;
      undoToast(`Zapisano zmiany w „${trimmedName}”`, undo && (() => undoHabitEdit(habit.id, undo)));
    } else {
      const result = await send(() => createHabit(input));
      if (!result) return;
      if (!result.ok) {
        showLimit(result);
        return setError(result.message);
      }
      const { id } = result;
      undoToast(`Dodano „${trimmedName}”${isScheduled(today) ? ", jest już na dziś" : ""}`, id ? () => discardHabit(id) : undefined);
    }
    onOpenChange(false);
  }

  async function restore(a: { id: string; name: string }) {
    setError("");
    const result = await send(() => setHabitArchived(a.id, false, { fitToday: true }));
    if (!result) return;
    if (!result.ok) {
      showLimit(result);
      return setError(result.message);
    }
    const { undo, hiddenFromToday } = result;
    undoToast(
      `Przywrócono „${a.name}” z historią${restoredNote(hiddenFromToday)}`,
      undo && (() => undoHabitArchive(a.id, undo)),
    );
    onOpenChange(false);
  }

  const whatFields = (
    <>
      <div className="flex flex-none items-start gap-3.5">
        <span className="mt-1">
          <HabitIcon icon={icon} color={color} size="lg" />
        </span>
        <label className={cn(FLD, "flex-1")}>
          <span className={LABEL}>Nazwa</span>
          <Input
            id="habit-name"
            data-step-focus=""
            className={cn(INPUT, "font-sans")}
            placeholder="np. Woda 2 l, Czytanie 20 min"
            autoComplete="off"
            maxLength={80}
            value={name}
            aria-invalid={tried && !trimmedName}
            onChange={(e) => setName(e.target.value)}
          />
          {tried && !trimmedName && (
            <span role="alert" className={FERR}>
              Wpisz nazwę nawyku.
            </span>
          )}
        </label>
      </div>

      {archivedMatch && (
        <div
          role="status"
          className="flex flex-none items-center gap-2 rounded-[10px] border border-[#d3ddfa] bg-[#eef2fd] py-2 pr-2 pl-3 text-[13px] leading-[18px] text-[#1d3b8f] motion-safe:animate-[rh-mnin_.2s_ease-out_both]"
        >
          <RotateCcw aria-hidden="true" className="size-[15px] flex-none" />
          <span className="min-w-0 flex-1">{`„${archivedMatch.name}” jest w archiwum: ${archivedMatch.note}. Przywrócony liczy serię dalej.`}</span>
          <Button
            variant="outline"
            className={cn(BTN, "h-8 px-3 text-[13.5px] text-[#18181b]")}
            disabled={pending}
            onClick={() => void restore(archivedMatch)}
          >
            Przywróć z historią
          </Button>
        </div>
      )}

      <div className="grid flex-none grid-cols-2 gap-4">
        <div className={FLD}>
          <span className={LABEL}>Ikona</span>
          <ToggleGroup
            type="single"
            aria-label="Ikona"
            value={icon}
            onValueChange={(v) => v && setIcon(v as HabitIconKey)}
            spacing={1.5}
            className="grid grid-cols-[repeat(5,34px)]"
          >
            {HABIT_ICONS.map((i) => (
              <ToggleGroupItem
                key={i.key}
                value={i.key}
                aria-label={i.label}
                className="size-[34px] min-w-0 rounded-[9px] border border-[#e4e4e7] bg-white p-0 text-[#3f3f46] hover:bg-[#f4f4f5] hover:text-[#3f3f46] data-[state=on]:border-[#18181b] data-[state=on]:bg-[#18181b] data-[state=on]:text-white"
              >
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d={i.d} />
                </svg>
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        </div>
        <div className={FLD}>
          <span className={LABEL}>Kolor</span>
          <ToggleGroup
            type="single"
            aria-label="Kolor"
            value={color}
            onValueChange={(v) => v && setColor(v as HabitColorKey)}
            spacing={2.5}
            className="pt-1.5"
          >
            {HABIT_PALETTE.map((swatch) => (
              <ToggleGroupItem
                key={swatch.key}
                value={swatch.key}
                aria-label={swatch.label}
                className="size-6 min-w-0 rounded-[6px] p-0 transition-[box-shadow,transform] duration-150 hover:scale-[1.08] data-[state=on]:shadow-[0_0_0_2px_#fff,0_0_0_4px_#18181b]"
                // An inline color wins over the ToggleGroup "on" background
                style={{ background: swatch.dot }}
              />
            ))}
          </ToggleGroup>
        </div>
      </div>
    </>
  );
  const howFields = (
    <>
      <div className={cn(FLD, "flex-none")}>
        <span className={LABEL}>Cel na dzień</span>
        <div className="flex items-center gap-2.5">
          <ToggleGroup type="single" variant="outline" aria-label="Cel na dzień" value={goalMode} onValueChange={(v) => v && setGoalMode(v)}>
            <ToggleGroupItem value="done" className={SEGMENT}>
              Zrobione / nie
            </ToggleGroupItem>
            <ToggleGroupItem value="amount" className={SEGMENT}>
              Ilość
            </ToggleGroupItem>
          </ToggleGroup>
          {goalMode === "amount" && (
            <span className="grid grid-cols-[80px_90px] gap-1.5">
              <Input
                id="habit-amount"
                aria-label="Ilość"
                className={cn(INPUT, "font-sans")}
                inputMode="decimal"
                autoComplete="off"
                maxLength={8}
                value={amountText}
                aria-invalid={tried && badAmount}
                onChange={(e) => setAmountText(e.target.value)}
              />
              <Input
                id="habit-unit"
                aria-label="Jednostka"
                className={cn(INPUT, "font-sans")}
                autoComplete="off"
                maxLength={12}
                value={unit}
                aria-invalid={tried && badUnit}
                onChange={(e) => setUnit(e.target.value)}
              />
            </span>
          )}
        </div>
        <span className="text-xs leading-4 text-[#52525b]">
          {goalMode !== "amount"
            ? "Jedno kliknięcie w tabeli odhacza dzień."
            : `Możesz odhaczać częściowo${badAmount ? "" : `, np. ${String(amount / 2).replace(".", ",")} z ${amountText} ${unit}`}. Dzień liczy się po osiągnięciu celu.`}
        </span>
        {tried && (badAmount || badUnit) && (
          <span role="alert" className={FERR}>
            Wpisz liczbę większą od zera i jednostkę.
          </span>
        )}
        {inMinutes && (
          <SwitchRow label="Licz jako czytanie" hint="Minuty dodają się do czasu w Nauce" checked={reading} onChange={setReading} />
        )}
      </div>

      <div className={cn(FLD, "flex-none")}>
        <span className={LABEL}>Harmonogram</span>
        <ToggleGroup type="single" variant="outline" aria-label="Harmonogram" disabled={isArchived} value={scheduleType} onValueChange={(v) => v && setScheduleType(v as ScheduleType)}>
          {SCHEDULE_TYPES.map(([value, label]) => (
            <ToggleGroupItem key={value} value={value} className={SEGMENT}>
              {label}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
        {scheduleType === "weekdays" && (
          <ToggleGroup
            type="multiple"
            aria-label="Dni tygodnia"
            disabled={isArchived}
            value={days.map(String)}
            onValueChange={(v) => setDays(v.map(Number).sort((a, b) => a - b))}
            spacing={0.75}
            className="grid w-full grid-cols-7 rounded-[10px] bg-[#f0f0f2] p-[3px]"
          >
            {weekOrder.map((n) => (
              <ToggleGroupItem
                key={n}
                value={String(n)}
                aria-label={WEEKDAY_NAMES[n - 1]}
                className="h-9 w-full rounded-[8px] px-0 text-[13px] text-[#52525b] hover:bg-white/60 hover:text-[#52525b] data-[state=on]:bg-[#18181b] data-[state=on]:text-white data-[state=on]:shadow-[0_1px_2px_rgba(0,0,0,.12)]"
              >
                {WEEKDAYS_SHORT[n - 1]}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        )}
        {scheduleType === "times_per_week" && (
          <div className="flex items-center gap-2.5">
            <Button variant="outline" aria-label="Mniej" className={STEP} disabled={isArchived || times <= 1} onClick={() => setTimes(times - 1)}>
              −
            </Button>
            <b aria-live="polite" className="min-w-[18px] text-center font-mono text-base font-semibold tabular-nums">
              {times}
            </b>
            <Button variant="outline" aria-label="Więcej" className={STEP} disabled={isArchived || times >= 6} onClick={() => setTimes(times + 1)}>
              +
            </Button>
            <span className="text-[13px] leading-[18px] text-[#52525b]">razy w tygodniu, w dowolne dni</span>
          </div>
        )}
        <span
          // A new element, because a screen reader announces an alert only when it is inserted
          key={tried && noDays ? "error" : "hint"}
          role={tried && noDays ? "alert" : undefined}
          className={tried && noDays ? FERR : "text-xs leading-4 text-[#52525b]"}
        >
          {isArchived
            ? "Harmonogram zmienisz po przywróceniu nawyku."
            : noDays
              ? "Zaznacz co najmniej jeden dzień."
              : scheduleType === "times_per_week"
                ? `Seria liczy pełne tygodnie z ${times} ${times === 1 ? "odhaczeniem" : "odhaczeniami"}.`
                : scheduleType === "daily"
                  ? "Seria liczy kolejne dni."
                  : `Seria liczy tylko zaznaczone dni (${days.length} w tygodniu); pozostałe jej nie psują.`}
        </span>
      </div>
    </>
  );
  const whenFields = (
    <>
      <div className={cn(FLD, "flex-none")}>
        <span className={LABEL}>W planie dnia</span>
        <ToggleGroup
          type="single"
          aria-label="W planie dnia"
          value={inBlock ? "block" : "list"}
          onValueChange={(v) => v && setInBlock(v === "block")}
          spacing={2}
          className="w-full items-stretch"
        >
          <ToggleGroupItem value="list" className={CARD}>
            <b className="text-base leading-5 font-medium">Osobno na liście</b>
            <span className="text-xs leading-4 font-normal text-muted-foreground">odhaczasz o dowolnej porze</span>
          </ToggleGroupItem>
          <ToggleGroupItem value="block" disabled={series.length === 0} className={CARD}>
            <b className="text-base leading-5 font-medium">Zadanie w bloku</b>
            <span className="text-xs leading-4 font-normal text-muted-foreground">pojawi się w bloku w Kalendarzu</span>
          </ToggleGroupItem>
        </ToggleGroup>
        {inBlock && (
          <ToggleGroup type="single" aria-label="Blok" value={blockId ?? ""} onValueChange={(v) => v && setBlockId(v)} spacing={1.5} className="w-full flex-wrap">
            {series.map((s) => (
              <ToggleGroupItem key={s.id} value={s.id} className={cn(CHIP, "max-w-full gap-1.5")}>
                <i aria-hidden="true" className="size-2 flex-none rounded-full" style={{ background: s.color ?? "#a1a1aa" }} />
                <span className="truncate">{s.title}</span>
                <span className="font-mono tabular-nums opacity-70">{formatClockTime(Math.floor(s.startMin / 60), s.startMin % 60, clock)}</span>
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        )}
        {link && !currentBlockId && !inBlock && (
          <span className="text-xs leading-4 text-[#52525b]">Blok, w którym był ten nawyk, już się skończył.</span>
        )}
        {blockMissesDays && <span className="text-xs leading-4 text-[#52525b]">W pozostałe dni nawyk jest tylko na liście.</span>}
        {series.length === 0 && (
          <span className="text-xs leading-4 text-[#52525b]">
            Nie masz powtarzalnych bloków.{" "}
            <Link href="/kalendarz" className="font-medium text-[#2f5239] underline underline-offset-2">
              Dodaj blok w Kalendarzu
            </Link>
          </span>
        )}
      </div>

      <div className="flex flex-none items-center gap-2.5">
        <div className="min-w-0 flex-1">
          <SwitchRow
            label="Przypomnienie"
            hint={
              !reminderOn
                ? "bez powiadomień"
                : badTime
                  ? "Wpisz godzinę jako GG:MM"
                  : `push o ${timeText}${scheduleType === "weekdays" ? `, tylko w ${noDays ? "—" : daysText}` : ""}`
            }
            checked={reminderOn}
            onChange={setReminderOn}
          />
        </div>
        {reminderOn && (
          <Input
            id="habit-time"
            aria-label="Godzina przypomnienia"
            className={cn(INPUT, "w-[84px] flex-none font-sans")}
            placeholder="gg:mm"
            autoComplete="off"
            value={time}
            aria-invalid={badTime}
            onChange={(e) => setTime(e.target.value)}
          />
        )}
      </div>
      <SwitchRow
        label="Pokazuj na ekranie Dziś"
        hint={
          todayFull
            ? `Na Dziś jest już ${TODAY_LIMIT} z ${TODAY_LIMIT} nawyków. Wyłącz któryś w Nawykach i sen, żeby dodać ten.`
            : showOnToday
              ? "na liście „Nawyki” w dni z harmonogramu"
              : "tylko tutaj, w tabeli nawyków"
        }
        checked={showOnToday}
        disabled={todayFull}
        onChange={setShowOnToday}
      />

      <div
        role="group"
        aria-label="Podgląd w tabeli nawyków"
        className="grid flex-none grid-cols-[minmax(0,auto)_minmax(108px,1fr)] items-center gap-x-3.5 gap-y-1.5 rounded-[12px] border border-dashed border-[#d4d4d8] bg-[#fafafa] px-3.5 py-3 text-xs leading-4 text-[#52525b]"
      >
        <span className="col-span-full">Podgląd w tabeli</span>
        <span className="flex min-w-0 items-center gap-2.5">
          <HabitIcon icon={icon} color={color} />
          <span className="min-w-0">
            <b className="block truncate text-[13px] leading-[18px] font-medium text-[#18181b]">{trimmedName || "Nazwa nawyku"}</b>
            <span className="block truncate">{`${scheduleText}${reminderOn && timeText ? ` · przypomnienie ${timeText}` : ""}`}</span>
          </span>
        </span>
        <span aria-hidden="true" className="inline-flex gap-1">
          {weekOrder.map((n) => (
            <i
              key={n}
              className={cn(
                "size-3 rounded-[4px]",
                scheduleType !== "weekdays" || days.includes(n)
                  ? "bg-[#e3ede5] shadow-[inset_0_0_0_1px_rgba(47,82,57,.18)]"
                  : "shadow-[inset_0_0_0_1px_rgba(0,0,0,.12)]",
              )}
            />
          ))}
        </span>
        {!habit && <span className="col-span-full">seria od pierwszego odhaczenia</span>}
      </div>
    </>
  );

  if (!habit)
    return (
      <StepDialog
        kick="nowy nawyk"
        step={step}
        of={3}
        title={["Jaki nawyk?", "Jak często?", "Kiedy przypomnieć?"][step - 1]}
        crumbs={[trimmedName, `${scheduleText}${goalMode === "amount" ? `, ${amountText} ${unit.trim()}` : ""}`].slice(0, step - 1)}
        error={error || undefined}
        pending={pending}
        onStep={(n) => {
          setTried(false);
          setError("");
          setStep(n);
        }}
        onClose={() => onOpenChange(false)}
        actions={
          <Button className="px-4" disabled={pending} onClick={() => (step < 3 ? next() : void save())}>
            {step < 3 ? "Dalej" : "Dodaj nawyk"}
          </Button>
        }
      >
        <div className="flex flex-col gap-[18px]" onKeyDown={enter}>
          {[whatFields, howFields, whenFields][step - 1]}
        </div>
      </StepDialog>
    );

  return (
    <SportDialog
      wide
      title="Edytuj nawyk"
      description="Zmiana harmonogramu i celu nie przelicza przeszłych dni."
      pending={pending}
      onClose={() => onOpenChange(false)}
      info={
        error ? (
          <p role="alert" className={cn(FERR, "mr-auto max-w-[360px]")}>
            {error}
          </p>
        ) : (
          <span className="mr-auto text-xs text-[#52525b]">{footer}</span>
        )
      }
      actions={
        <Button className="px-4" disabled={pending} onClick={() => void save()}>
          Zapisz zmiany
        </Button>
      }
    >
      {whatFields}
      {howFields}
      {whenFields}
    </SportDialog>
  );
}
