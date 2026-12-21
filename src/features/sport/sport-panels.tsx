"use client";

// The blocks under the buttons beside the title: the coming workouts and the records of this month
import Link from "next/link";
import { CircleX, Pencil, Trophy } from "lucide-react";

import { MONTHS } from "@/components/controls/calendar-math";
import { HEADING_PANEL_LINK, HeadingPanel, HeadingPanelButton } from "@/components/page-heading";
import { Button } from "@/components/ui/button";
import { addDays, weekdayOf } from "@/features/calendar/view-range";
import { cn } from "@/lib/utils";
import { sportItemHref, sportStatus, type SportClock, type SportItem } from "./model";
import { sportRecords, type SportDetails } from "./overview-model";
import { SportIcon } from "./sport-icon";
import { planText, rangeText } from "./sport-now";
import { DAYS, formatNumber, shortDay } from "./week-model";

const DAYS_AHEAD = 14;

// "Bieg · plan 14 km", "szablon Push · 13 serii", "Rower · 25 km" or the hours
function planMeta(i: SportItem, details: SportDetails): string {
  if (i.kind === "other") return `${i.title} · ${i.distanceKm !== null ? `${formatNumber(i.distanceKm)} km` : rangeText(i)}`;
  const plan = planText(i, details, false);
  if (i.kind === "gym") return plan || "Siłownia";
  return ["Bieg", plan].filter(Boolean).join(" · ");
}

// "Najdłuższy bieg" → "najdłuższy bieg", while "1RM" and "OHP" stay
const lowerFirst = (t: string) => (/^\p{Lu}{2}/u.test(t) ? t : t.charAt(0).toLowerCase() + t.slice(1));

export function UpcomingPanel({
  items,
  data: details,
  clock,
  busy,
  onSkip,
  onReschedule,
}: {
  items: SportItem[];
  data: SportDetails;
  clock: SportClock;
  busy: boolean;
  onSkip: (item: SportItem) => void;
  onReschedule: (item: SportItem) => void;
}) {
  const end = addDays(clock.today, DAYS_AHEAD);
  const upcoming = items
    .filter((i) => sportStatus(i, clock) === "planned" && i.date <= end)
    .sort((a, b) => (a.date !== b.date ? (a.date < b.date ? -1 : 1) : a.startMin - b.startMin));
  return (
    <HeadingPanel
      label="Nadchodzące"
      count={upcoming.length}
      emptyReason={upcoming.length ? undefined : `Nic w planie na najbliższe ${DAYS_AHEAD} dni`}
      title={
        <>
          <b>Nadchodzące</b> · {DAYS_AHEAD} dni
        </>
      }
      side={
        <Link href={`/kalendarz?widok=tydzien&data=${clock.today}`} className={HEADING_PANEL_LINK}>
          Kalendarz →
        </Link>
      }
      ask={{ detail: upcoming.map((i) => `${i.title} ${shortDay(i.date)}`).join(", ") }}
      className="w-[440px]"
    >
      <ol className="m-0 flex list-none flex-col px-3 pt-2 pb-3">
        {upcoming.map((i, n) => (
          <li
            key={i.key}
            className={cn(
              "group grid grid-cols-[40px_30px_minmax(0,1fr)_auto] items-center gap-2.5 rounded-[10px] p-2 hover:bg-[#fafafa]",
              n === 0 && "bg-[#fdf8e4] hover:bg-[#fdf8e4]",
            )}
          >
            <span className="flex flex-col items-center font-mono text-xs leading-[13px] text-muted-foreground">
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
              <span className="truncate font-mono text-[13px] leading-[18px] text-muted-foreground tabular-nums">
                {planMeta(i, details)}
              </span>
            </span>
            <span className="flex gap-0.5 opacity-55 transition-opacity group-focus-within:opacity-100 group-hover:opacity-100">
              <HeadingPanelButton
                variant="ghost"
                size="icon-sm"
                aria-label={`Edytuj: ${i.title}, ${shortDay(i.date)}`}
                title="Edytuj"
                disabled={busy}
                onClick={() => onReschedule(i)}
              >
                <Pencil aria-hidden="true" className="size-3.5" />
              </HeadingPanelButton>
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
    </HeadingPanel>
  );
}

export function RecordsPanel({ items, data: details, clock: { today } }: { items: SportItem[]; data: SportDetails; clock: SportClock }) {
  const records = sportRecords(items, details)
    .filter((r) => r.date.slice(0, 7) === today.slice(0, 7))
    .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
  return (
    <HeadingPanel
      label="Rekordy"
      emptyReason={records.length ? undefined : "W tym miesiącu jeszcze bez rekordów"}
      title={
        <>
          <b>Rekordy</b> · {MONTHS[Number(today.slice(5, 7)) - 1]}
        </>
      }
      ask={{ detail: records.map((r) => `${r.value} ${lowerFirst(r.label)}`).join(", ") }}
      className="w-[440px]"
    >
      <ul className="m-0 flex list-none flex-col gap-3 px-5 pt-3.5 pb-[18px]">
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
                  <span className="truncate text-[13px] leading-[18px] text-muted-foreground">
                    {[item.title, sport].filter(Boolean).join(" · ")}
                  </span>
                )}
              </span>
              <span className="font-mono text-xs leading-4 text-[#52525b] tabular-nums">{`${Number(r.date.slice(8))}.${r.date.slice(5, 7)}`}</span>
            </li>
          );
        })}
      </ul>
    </HeadingPanel>
  );
}
