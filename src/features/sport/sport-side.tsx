"use client";

import { useState } from "react";
import Link from "next/link";
import { Check, CircleX, Pencil, Trophy } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { MONTHS } from "@/components/controls/calendar-math";
import { addDays, weekdayOf } from "@/features/calendar/view-range";
import { cn } from "@/lib/utils";
import {
  formatDuration,
  formatKm,
  formatMinutes,
  formatPace,
  formatVolume,
  hhmm,
  plPlural,
  SPORT_STATUS_LABEL,
  sessionVolume,
  sportItemHref,
  sportStatus,
  type SportClock,
  type SportItem,
} from "./model";
import { sportRecords, type SportDetails } from "./overview-model";
import { SportIcon, sportColor } from "./sport-icon";
import { shortDay, DAYS, formatNumber } from "./week-model";

const CARD =
  "rounded-[12px] border border-black/[.07] bg-white shadow-xs animate-[rh-rise_.6s_cubic-bezier(.16,1,.3,1)_both]";
const HEADER = "flex items-center justify-between gap-3 px-6 pt-4 pb-3";
const CARD_TITLE =
  "m-0 inline-flex items-center gap-2 font-mono text-[11px] leading-4 font-medium tracking-[.07em] text-[#18181b] uppercase";
const BADGE =
  "inline-flex h-6 items-center gap-1.5 rounded-[4px] px-[9px] text-xs font-medium whitespace-nowrap before:size-1.5 before:rounded-[2px] before:bg-current";
const GREEN = "bg-[#ecf5ee] text-[#2f5239]";

const latest = (list: SportItem[]): SportItem | undefined =>
  [...list].sort((a, b) =>
    a.date !== b.date ? (a.date < b.date ? 1 : -1) : b.startMin - a.startMin,
  )[0];

// "Najdłuższy bieg" → "najdłuższy bieg", while "1RM" and "OHP" stay
const lowerFirst = (t: string) =>
  /^\p{Lu}{2}/u.test(t) ? t : t.charAt(0).toLowerCase() + t.slice(1);

export function SportSide({
  items,
  queue = items,
  data: details,
  clock,
  busy,
  onResult,
  onMissed,
  onSkip,
  onReschedule,
}: {
  items: SportItem[];
  // All workouts, also outside the tracked sports (`items` by default)
  queue?: SportItem[];
  data: SportDetails;
  clock: SportClock;
  busy: boolean;
  onResult: (item: SportItem, mode: "save" | "done") => void;
  onMissed: (item: SportItem) => void;
  onSkip: (item: SportItem) => void;
  onReschedule: (item: SportItem) => void;
}) {
  const { today } = clock;

  // From the saved sets, and for a plan from the template
  function setCountOf(i: SportItem): number {
    return (
      details.setsHistory.find((s) => s.sessionId === i.sessionId)?.sets.length ||
      (details.templates
        .find((t) => t.id === i.templateId)
        ?.items.reduce((a, p) => a + p.sets_count, 0) ??
        0)
    );
  }

  // "plan 10 km" (with a pace only when the end time is real), "szablon Push · 13 serii"
  function planText(i: SportItem, withPace: boolean): string {
    if (i.kind === "gym") {
      const template = details.templates.find((t) => t.id === i.templateId);
      const n = setCountOf(i);
      return [
        template && `szablon ${template.name}`,
        n > 0 && plPlural(n, "seria", "serie", "serii"),
      ]
        .filter(Boolean)
        .join(" · ");
    }
    if (!i.distanceKm) return "";
    const paceText =
      withPace && i.endLocal !== null
        ? ` w tempie ${formatPace((i.durationMin * 60) / i.distanceKm)}`
        : "";
    return `plan ${formatNumber(i.distanceKm)} km${paceText}`;
  }

  const rangeText = (i: SportItem) =>
    `${hhmm(i.startMin)}–${hhmm((i.startMin + i.durationMin) % 1440)}`;
  // "Bieg · plan 14 km", "Siłownia · szablon Push · 13 serii", "Rower · 25 km" or the hours
  function planMeta(i: SportItem): string {
    const name =
      i.kind === "run" ? "Bieg" : i.kind === "gym" ? "Siłownia" : i.title;
    const rest =
      i.kind === "other"
        ? i.distanceKm !== null
          ? `${formatNumber(i.distanceKm)} km`
          : rangeText(i)
        : planText(i, false);
    return [name, rest].filter(Boolean).join(" · ");
  }

  // "10,0 km · 5:30 /km · 55:00 · trudność 7/10"
  function resultText(i: SportItem): string {
    const workoutSets =
      details.setsHistory.find((s) => s.sessionId === i.sessionId)?.sets ?? [];
    const withBodyweight = new Set(
      details.exercises.filter((e) => e.bodyweight).map((e) => e.id),
    );
    return [
      i.distanceKm !== null && `${formatKm(i.distanceKm)} km`,
      i.distanceKm &&
        i.durationS &&
        `${formatPace(i.durationS / i.distanceKm)} /km`,
      i.kind === "gym" &&
        workoutSets.length > 0 &&
        `${plPlural(workoutSets.length, "seria", "serie", "serii")} · ${formatVolume(sessionVolume(workoutSets, withBodyweight, details.profile.weightKg))} kg`,
      i.durationS !== null && formatDuration(i.durationS),
      i.difficulty !== null && `trudność ${i.difficulty}/10`,
    ]
      .filter(Boolean)
      .join(" · ");
  }

  // Live ones go first, then those to confirm; within a group the latest first
  const queued = queue
    .filter((i) => ["live", "toConfirm"].includes(sportStatus(i, clock)))
    .sort((a, b) => {
      const rankA = sportStatus(a, clock) === "live" ? 0 : 1;
      const rankB = sportStatus(b, clock) === "live" ? 0 : 1;
      if (rankA !== rankB) return rankA - rankB;
      return a.date !== b.date ? (a.date < b.date ? 1 : -1) : b.startMin - a.startMin;
    });
  const [pickedKey, setPickedKey] = useState<string | null>(null);
  const nowItem = queued.find((i) => i.key === pickedKey) ?? queued[0];
  const doneItem = nowItem
    ? undefined
    : latest(items.filter((i) => !i.planned && i.date === today));
  const end = addDays(today, 14);
  const upcoming = items
    .filter((i) => sportStatus(i, clock) === "planned" && i.date <= end)
    .sort((a, b) =>
      a.date !== b.date ? (a.date < b.date ? -1 : 1) : a.startMin - b.startMin,
    );
  const nextItem = nowItem || doneItem ? undefined : upcoming[0];
  const records = sportRecords(items, details)
    .filter((r) => r.date.slice(0, 7) === today.slice(0, 7))
    .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0))
    .slice(0, 4);

  const isLive = nowItem ? sportStatus(nowItem, clock) === "live" : false;
  // Time since the start; yesterday's workout past midnight counts from yesterday's time
  const elapsed = nowItem
    ? Math.min(
        nowItem.durationMin,
        Math.max(
          0,
          clock.nowMin + (nowItem.date < today ? 1440 : 0) - nowItem.startMin,
        ),
      )
    : 0;

  return (
    <aside
      aria-label="Teraz, nadchodzące i rekordy"
      className="flex min-w-0 flex-col gap-5"
    >
      {nowItem && (
        <section
          aria-labelledby="sport-now"
          className={cn(
            CARD,
            "bg-[linear-gradient(180deg,#f6faf7,#fff_60%)] [animation-delay:100ms]",
          )}
        >
          <div className={HEADER}>
            <h2 id="sport-now" className={CARD_TITLE}>
              <span
                aria-hidden="true"
                className={cn(
                  "size-2 rounded-full",
                  isLive ? "animate-pulse bg-[#3f7350]" : "bg-[#b45309]",
                )}
              />
              Teraz
            </h2>
            <span
              className={cn(
                BADGE,
                isLive ? GREEN : "bg-[#fdf4d7] text-[#7a5a06]",
              )}
            >
              {isLive
                ? `trwa · do ${hhmm((nowItem.startMin + nowItem.durationMin) % 1440)}`
                : SPORT_STATUS_LABEL.toConfirm.toLowerCase()}
            </span>
          </div>
          <WorkoutRow
            item={nowItem}
            meta={[rangeText(nowItem), planText(nowItem, true)]
              .filter(Boolean)
              .join(" · ")}
          />
          {isLive && (
            <>
              <Progress
                value={elapsed}
                max={nowItem.durationMin}
                aria-label={`Minęło ${elapsed} z ${nowItem.durationMin} minut`}
                className="mx-6 h-2 w-auto bg-[#e7efe9] *:bg-[#3f7350]"
              />
              <div className="flex justify-between px-6 pt-1.5 font-mono text-xs leading-4 text-[#52525b] tabular-nums">
                <span>{formatMinutes(elapsed)} za Tobą</span>
                <span>{formatMinutes(nowItem.durationMin - elapsed)} zostało</span>
              </div>
            </>
          )}
          <div className="flex flex-wrap gap-2 px-6 pt-3.5 pb-4">
            <Button
              size="sm"
              className="flex-1 text-[13.5px]"
              disabled={busy}
              onClick={() => onResult(nowItem, "save")}
            >
              Zapisz wynik
            </Button>
            <Button
              size="sm"
              variant="outline"
              className="flex-1 border-black/10 text-[13.5px]"
              disabled={busy}
              onClick={() => onResult(nowItem, "done")}
            >
              Oznacz jako zrobiony
            </Button>
            <Button
              size="sm"
              variant="ghost"
              className="basis-full text-[13.5px] text-[#b42318] hover:text-[#b42318]"
              disabled={busy}
              onClick={() => onMissed(nowItem)}
            >
              Oznacz jako niezrobiony
            </Button>
          </div>
          {queued.length > 1 && (
            <div className="px-6 pb-4">
              <Button
                size="sm"
                variant="link"
                className="h-auto p-0 text-[13px] font-normal text-[#52525b]"
                disabled={busy}
                onClick={() =>
                  setPickedKey(queued[(queued.indexOf(nowItem) + 1) % queued.length].key)
                }
              >
                {`Jeszcze ${queued.length - 1} do potwierdzenia`}
              </Button>
            </div>
          )}
        </section>
      )}

      {doneItem && (
        <section
          aria-labelledby="sport-done"
          className={cn(
            CARD,
            "bg-[linear-gradient(180deg,#f6faf7,#fff_60%)] pb-3.5 [animation-delay:100ms]",
          )}
        >
          <div className={HEADER}>
            <h2 id="sport-done" className={CARD_TITLE}>
              Dziś zrobione
            </h2>
            <span className={cn(BADGE, GREEN)}>zapisano</span>
          </div>
          <WorkoutRow item={doneItem} meta={resultText(doneItem)} mark="check" />
        </section>
      )}

      {nextItem && (
        <section
          aria-labelledby="sport-next"
          className={cn(
            CARD,
            "bg-[linear-gradient(180deg,#f6faf7,#fff_60%)] [animation-delay:100ms]",
          )}
        >
          <div className={HEADER}>
            <h2 id="sport-next" className={CARD_TITLE}>
              Następny trening
            </h2>
            <span className={cn(BADGE, "bg-[#f4f4f5] text-[#52525b]")}>
              {shortDay(nextItem.date)}
            </span>
          </div>
          <WorkoutRow item={nextItem} meta={planMeta(nextItem)} />
          <div className="flex gap-2 px-6 pt-3.5 pb-4">
            <Button
              size="sm"
              variant="outline"
              className="flex-1 border-black/10 text-[13.5px]"
              disabled={busy}
              onClick={() => onReschedule(nextItem)}
            >
              Edytuj
            </Button>
            <Button
              size="sm"
              variant="ghost"
              className="flex-1 text-[13.5px]"
              disabled={busy}
              onClick={() => onSkip(nextItem)}
            >
              Pomiń
            </Button>
          </div>
        </section>
      )}

      <section
        aria-labelledby="sport-upcoming"
        className={cn(CARD, "[animation-delay:140ms]")}
      >
        <div className={HEADER}>
          <h2 id="sport-upcoming" className={CARD_TITLE}>
            Nadchodzące
            <span className="ml-1.5 inline-grid h-5 min-w-5 place-items-center rounded-[4px] bg-[#f4f4f5] px-1.5 text-xs font-medium text-[#52525b] tabular-nums">
              {upcoming.length}
            </span>
          </h2>
          <Link
            href={`/kalendarz?widok=tydzien&data=${today}`}
            className="rounded-sm text-xs leading-4 text-[#52525b] underline underline-offset-2 outline-none focus-visible:shadow-focus"
          >
            Plan tygodnia
          </Link>
        </div>
        {upcoming.length === 0 ? (
          <p className="m-0 px-6 pb-4 text-xs leading-4 text-[#52525b]">
            Nic w planie na najbliższe 14 dni. Zaplanuj trening z menu „Dodaj
            trening”.
          </p>
        ) : (
          <ol className="m-0 flex list-none flex-col px-4 pt-2.5 pb-3">
            {upcoming.slice(0, 5).map((i, n) => (
              <li
                key={i.key}
                className={cn(
                  "group grid grid-cols-[40px_30px_minmax(0,1fr)_auto] items-center gap-2.5 rounded-[10px] p-2 hover:bg-[#fafafa]",
                  n === 0 && "bg-[#fdf8e4] hover:bg-[#fdf8e4]",
                )}
              >
                <span className="flex flex-col items-center font-mono text-[11px] leading-[13px] text-muted-foreground">
                  <b className="text-[17px] leading-5 font-semibold text-[#18181b]">
                    {Number(i.date.slice(8))}
                  </b>
                  {DAYS[weekdayOf(i.date)]}
                </span>
                <SportIcon kind={i.kind} color={i.color} size={15} />
                <span className="flex min-w-0 flex-col">
                  <b className="truncate text-sm leading-5 font-medium">
                    {i.title}
                  </b>
                  <span className="truncate font-mono text-xs leading-4 text-[#52525b] tabular-nums">
                    {planMeta(i)}
                  </span>
                </span>
                <span className="flex gap-0.5 opacity-55 transition-opacity group-focus-within:opacity-100 group-hover:opacity-100">
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label={`Edytuj: ${i.title}, ${shortDay(i.date)}`}
                    title="Edytuj"
                    disabled={busy}
                    onClick={() => onReschedule(i)}
                  >
                    <Pencil aria-hidden="true" className="size-3.5" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label={`Pomiń: ${i.title}, ${shortDay(i.date)}`}
                    title="Pomiń"
                    disabled={busy}
                    onClick={() => onSkip(i)}
                  >
                    <CircleX aria-hidden="true" className="size-3.5" />
                  </Button>
                </span>
              </li>
            ))}
          </ol>
        )}
      </section>

      <section
        aria-labelledby="sport-records"
        className={cn(CARD, "[animation-delay:180ms]")}
      >
        <div className={HEADER}>
          <h2 id="sport-records" className={CARD_TITLE}>
            Rekordy
          </h2>
          <span className="text-xs leading-4 text-[#52525b]">
            {MONTHS[Number(today.slice(5, 7)) - 1]}
          </span>
        </div>
        {records.length === 0 ? (
          <p className="m-0 px-6 pb-4 text-xs leading-4 text-[#52525b]">
            W tym miesiącu jeszcze bez rekordów.
          </p>
        ) : (
          <ul className="m-0 flex list-none flex-col gap-3 px-4 pt-2.5 pb-4">
            {records.map((r) => {
              const item = items.find((i) => i.key === r.itemKey);
              const href =
                r.kind === "run"
                  ? "/sport/bieg"
                  : r.kind === "gym"
                    ? `/sport/cwiczenia/${r.key}`
                    : item
                      ? sportItemHref(item)
                      : "/sport";
              const text = `${r.value} · ${lowerFirst(r.label)}`;
              const sport =
                r.kind === "run" ? "bieg" : r.kind === "gym" ? "siłownia" : "";
              return (
                <li
                  key={r.key}
                  className="grid grid-cols-[30px_minmax(0,1fr)_auto] items-center gap-2.5"
                >
                  <span
                    aria-hidden="true"
                    className="grid size-[30px] place-items-center rounded-md bg-[#fdf6dc] text-[#8a6408]"
                  >
                    <Trophy className="size-[15px]" />
                  </span>
                  <span className="flex min-w-0 flex-col">
                    <Link
                      href={href}
                      title={text}
                      className="block truncate rounded-sm text-sm leading-5 font-medium text-inherit no-underline outline-none hover:underline focus-visible:shadow-focus"
                    >
                      {text}
                    </Link>
                    {item && (
                      <span className="truncate text-xs leading-4 text-[#52525b]">
                        {[item.title, sport].filter(Boolean).join(" · ")}
                      </span>
                    )}
                  </span>
                  <span className="font-mono text-xs leading-4 text-[#52525b] tabular-nums">{`${Number(r.date.slice(8))}.${r.date.slice(5, 7)}`}</span>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </aside>
  );
}

function WorkoutRow({
  item,
  meta,
  mark,
}: {
  item: SportItem;
  meta: string;
  mark?: "check";
}) {
  const { bg, ink } = sportColor(item.kind, item.color);
  return (
    <div className="flex items-center gap-3 px-6 pt-3.5 pb-3">
      {mark === "check" ? (
        <span
          aria-hidden="true"
          className="grid size-[42px] flex-none place-items-center rounded-md"
          style={{ background: bg, color: ink }}
        >
          <Check className="size-5" />
        </span>
      ) : (
        <SportIcon
          kind={item.kind}
          color={item.color}
          size={20}
          className="size-[42px]"
        />
      )}
      <div className="min-w-0">
        <b className="block text-base leading-[22px] font-semibold">
          {item.title}
        </b>
        <span className="block font-mono text-xs leading-4 text-[#52525b] tabular-nums">
          {meta}
        </span>
      </div>
    </div>
  );
}
