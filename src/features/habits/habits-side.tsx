"use client";

// Prawa kolumna pulpitu (CMHabits .now, .wn): ostatnia noc z pigułkami i wniosek, który nawyk wydłuża sen.
import { useRef, useState } from "react";

import type { IsoDate } from "@/components/controls/calendar-math";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { plPlural } from "@/features/sport/model";
import { formatClockTime } from "@/lib/time/timezones";
import { cn } from "@/lib/utils";
import { insightBars, MIN_NIGHTS, type SleepInsight } from "./insight";
import type { Habit } from "./model";
import { inText } from "./overview-model";
import { TAG_LABELS } from "./schemas";
import { bedtimeOffset, nightDates, sleepMinutes, type SleepLog } from "./sleep";
import { SAMOPOCZUCIE } from "./sleep-dialog";
import { formatDuration } from "./text";

const PANEL = "rounded-[12px] border border-black/[.07] bg-white shadow-xs";
const NAGLOWEK = "flex min-h-14 items-center justify-between gap-3 border-b border-black/[.07] px-6 py-2.5";
const PRZYCISK = "h-8 px-3 text-[13.5px]";
const DOBRZE = "bg-[#ecf5ee] text-[#2f5239]";
const SZARA = "bg-[#f4f4f5] text-[#52525b]";

export function LastNight({
  log,
  today,
  bedtime,
  clock,
  onEdit,
  onNew,
}: {
  // Wpis z dzisiejszą datą pobudki
  log: SleepLog | null;
  today: IsoDate;
  bedtime: string;
  clock: "24" | "12";
  onEdit: () => void;
  onNew: () => void;
}) {
  const minuty = log ? sleepMinutes(log.sleptAt, log.wokeAt) : null;
  const godzina = (t: string) => formatClockTime(Number(t.slice(0, 2)), Number(t.slice(3, 5)), clock);
  const poPlanie = log ? bedtimeOffset(log.sleptAt) - bedtimeOffset(bedtime) : 0;
  const pigulki: [string, string][] = [];
  if (log?.feeling)
    pigulki.push([log.feeling >= 4 ? DOBRZE : log.feeling === 3 ? SZARA : "bg-[#fdecec] text-[#b42318]", SAMOPOCZUCIE[log.feeling - 1].toLowerCase()]);
  if (log && log.wakeups !== null)
    pigulki.push([SZARA, log.wakeups === 0 ? "bez pobudek" : plPlural(log.wakeups, "pobudka", "pobudki", "pobudek")]);
  if (poPlanie > 10) pigulki.push(["bg-[#fdf4d7] text-[#7a5a06]", `${poPlanie} min po planie`]);
  if (log?.tags[0]) pigulki.push(["bg-[#eef2fd] text-[#2643a8]", TAG_LABELS[log.tags[0] as keyof typeof TAG_LABELS] ?? log.tags[0]]);

  return (
    <section aria-labelledby="noc-t" className={PANEL}>
      <div className={NAGLOWEK}>
        <span id="noc-t" className="kk whitespace-nowrap">
          {`:: 05 · `}
          <b>Ostatnia noc</b>
          {minuty !== null && ` · ${formatDuration(minuty)} h`}
        </span>
        <span className="kk">{nightDates(today)}</span>
      </div>
      {log ? (
        <>
          <div className="grid grid-cols-[auto_1fr_auto] items-end gap-3 px-6 pt-4">
            <div>
              <span className="block text-xs leading-5 text-[#52525b]">Zasnąłem</span>
              <b className="block font-mono text-[15px] leading-5 font-semibold whitespace-nowrap tabular-nums">{godzina(log.sleptAt)}</b>
            </div>
            <i aria-hidden="true" className="mb-1.5 block h-2 rounded-full bg-[linear-gradient(90deg,#2f5239,#6b9a78,#f6e7a6)]" />
            <div className="text-right">
              <span className="block text-xs leading-5 text-[#52525b]">Wstałem</span>
              <b className="block font-mono text-[15px] leading-5 font-semibold whitespace-nowrap tabular-nums">{godzina(log.wokeAt)}</b>
            </div>
          </div>
          {pigulki.length > 0 && (
            <div className="flex flex-wrap gap-1.5 px-6 pt-3">
              {pigulki.map(([klasa, t]) => (
                <span key={t} className={cn("inline-flex h-6 items-center gap-1.5 rounded-md px-[9px] text-xs font-medium whitespace-nowrap", klasa)}>
                  <i aria-hidden="true" className="size-1.5 rounded-[2px] bg-current" />
                  {t}
                </span>
              ))}
            </div>
          )}
          <div className="flex gap-1.5 px-6 py-4">
            <Button variant="outline" className={cn(PRZYCISK, "flex-1 border-black/10 bg-white hover:bg-[#f6f6f6]")} onClick={onEdit}>
              Edytuj wpis
            </Button>
            <Button variant="ghost" className={cn(PRZYCISK, "flex-1 hover:bg-black/[.04]")} onClick={onNew}>
              Nowy wpis
            </Button>
          </div>
        </>
      ) : (
        <div className="flex flex-col gap-3 px-6 py-4">
          <p className="m-0 text-[13.5px] leading-5 text-[#52525b]">Brak wpisu z dzisiaj. Wystarczą godziny zaśnięcia i pobudki.</p>
          <Button className={cn(PRZYCISK, "shadow-none")} onClick={onNew}>
            Zapisz sen
          </Button>
        </div>
      )}
    </section>
  );
}

export function InsightPanel({
  insight,
  goalMin,
  remindAt,
  clock,
  pending,
  onRemind,
}: {
  insight: SleepInsight;
  goalMin: number;
  // Pora przypomnienia do zaproponowania (pora snu − 30 min)
  remindAt: string;
  clock: "24" | "12";
  // Nawyk z wniosku jest zaplanowany na dziś i jeszcze nieodhaczony
  pending: boolean;
  // true = zapisane
  onRemind: (habit: Habit) => Promise<boolean>;
}) {
  const [zapisuje, setZapisuje] = useState(false);
  const skad = useRef<HTMLButtonElement>(null);
  const naglowek = (dopisek?: string) => (
    <div className={NAGLOWEK}>
      <span id="wn-t" className="kk whitespace-nowrap">
        {`:: 06 · `}
        <b>Wniosek</b>
        {dopisek && ` · ${dopisek}`}
      </span>
    </div>
  );
  if (insight.state !== "ready") {
    return (
      <section aria-labelledby="wn-t" className={PANEL}>
        {naglowek(insight.state === "collecting" ? `zbieramy dane ${insight.nights}/${MIN_NIGHTS}` : undefined)}
        <p className="m-0 px-6 py-4 text-[13.5px] leading-5 text-[#52525b]">
          {insight.state === "collecting"
            ? `Po ${MIN_NIGHTS} nocach z wpisem snu sprawdzimy, przy którym nawyku śpisz dłużej.`
            : "Brak wyraźnego związku między nawykami a długością snu."}
        </p>
      </section>
    );
  }

  const { habit, withMin, withoutMin, withN, withoutN, diffMin, nights } = insight;
  const paski = insightBars(goalMin, withMin, withoutMin);
  return (
    <section aria-labelledby="wn-t" className={PANEL}>
      {naglowek(plPlural(nights, "noc", "noce", "nocy"))}
      <div className="pt-3">
        {(
          [
            [`Z „${habit.name}”`, withMin, paski.with, "bg-[#3f7350]"],
            ["Bez tego nawyku", withoutMin, paski.without, "bg-[#c2410c]"],
          ] as const
        ).map(([t, min, pasek, kolor]) => (
          <div key={t} className="mx-6 grid h-8 grid-cols-[120px_minmax(0,1fr)_64px] items-center gap-2 text-[13px] text-[#3f3f46]">
            <span className="truncate" title={t}>
              {t}
            </span>
            <span aria-hidden="true" className="h-1.5 overflow-hidden rounded-full bg-[#e4ece6]">
              <i className={cn("block h-full rounded-full", kolor)} style={{ width: `${pasek}%` }} />
            </span>
            <b className="text-right font-mono text-[12.5px] font-medium whitespace-nowrap text-[#18181b] tabular-nums">{`${formatDuration(min)} h`}</b>
          </div>
        ))}
      </div>
      <p className="mx-6 mt-2 mb-0 text-[13.5px] leading-5 break-words text-[#27272a]">
        {`W noce z odhaczonym „${habit.name}” śpisz średnio o ${inText(diffMin)} dłużej.${pending ? " Dziś jeszcze nieodhaczony." : ""}`}
      </p>
      <div className="flex flex-wrap gap-1.5 px-6 py-4">
        {habit.remindAt !== remindAt && (
          <Button
            className={cn(PRZYCISK, "shadow-none aria-disabled:opacity-50")}
            // Bez `disabled`, bo przeglądarka zabrałaby przyciskowi fokus w trakcie zapisu
            aria-disabled={zapisuje}
            onClick={async (e) => {
              if (zapisuje) return;
              const przycisk = e.currentTarget;
              setZapisuje(true);
              const ok = await onRemind(habit);
              setZapisuje(false);
              // Po zapisie przycisk znika, więc fokus przechodzi na sąsiedni
              if (ok && [przycisk, document.body].includes(document.activeElement as HTMLElement)) skad.current?.focus();
            }}
          >
            {`Przypomnij o ${formatClockTime(Number(remindAt.slice(0, 2)), Number(remindAt.slice(3, 5)), clock)}`}
          </Button>
        )}
        <Popover>
          <PopoverTrigger asChild>
            <Button ref={skad} variant="ghost" className={cn(PRZYCISK, "hover:bg-black/[.04]")}>
              Skąd to wiem?
            </Button>
          </PopoverTrigger>
          <PopoverContent
            side="top"
            align="end"
            sideOffset={8}
            aria-label="Skąd ten wniosek"
            className="flex w-[290px] flex-col gap-[3px] rounded-[12px] border-[#e4e4e7] px-3.5 py-3 text-xs leading-[18px] text-[#52525b] shadow-[0_14px_34px_rgba(16,24,40,.16)]"
          >
            <b className="font-semibold text-[#18181b]">{`Z ${nights} ostatnich nocy`}</b>
            <span>{`${plPlural(withN, "noc", "noce", "nocy")} z odhaczonym nawykiem: średnio ${formatDuration(withMin)} h`}</span>
            <span>{`${plPlural(withoutN, "noc", "noce", "nocy")} bez niego: średnio ${formatDuration(withoutMin)} h`}</span>
            <span>Liczymy noce z wpisem snu; nawyk liczy się, gdy był odhaczony tego wieczoru.</span>
          </PopoverContent>
        </Popover>
      </div>
    </section>
  );
}
