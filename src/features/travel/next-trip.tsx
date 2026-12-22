"use client";

import Link from "next/link";
import { Check, Plus } from "lucide-react";

import { SECTION_LOW_HEADING, SectionCard } from "@/components/section-card";
import { Button } from "@/components/ui/button";
import { LINK } from "@/features/learn/courses-side";
import { BUTTON } from "@/features/projects/portfolio-side";
import { cn } from "@/lib/utils";
import { countdown, amountText, nearestTodo, nightsText, termText } from "./list-model";
import { tripMoney, type TravelData, type TripSummary } from "./model";
import { ENTRANCE, FOOT } from "./trip-ui";

export function NextTrip({ trip: t, data, onAdd }: { trip: TripSummary | null; data: Pick<TravelData, "timezone" | "currency">; onAdd: () => void }) {
  const card = {
    num: "03",
    name: "Najbliższy wyjazd",
    side: <span className="kk-13 flex-none whitespace-nowrap">{t ? termText(t) : "—"}</span>,
    className: cn(ENTRANCE, SECTION_LOW_HEADING, "flex flex-col [animation-delay:120ms]"),
  };
  if (!t)
    return (
      <SectionCard {...card}>
        <div className="flex flex-1 flex-col items-start justify-center gap-1 px-14 py-6">
          <b className="text-lg leading-[26px] font-medium">Brak nadchodzących wyjazdów</b>
          <span className="leading-5 text-muted-foreground">Minione zostają na mapie i w tabeli.</span>
          <Button size="sm" variant="outline" className={cn(BUTTON, "mt-3")} onClick={onAdd}>
            <Plus aria-hidden="true" className="size-[15px]" />
            Nowy wyjazd
          </Button>
        </div>
      </SectionCard>
    );

  const { trip, money } = t;
  const href = `/podroze/${trip.id}`;
  const daysLeft = countdown(t);
  const parts = [
    { t: "rezerwacje", v: money.bookings, c: trip.color },
    { t: "plan", v: money.plan, c: `color-mix(in srgb, ${trip.color} 50%, #fff)` },
    { t: "inne", v: money.other, c: "#a1a1aa" },
  ].filter((c) => c.v > 0);
  const todo = nearestTodo(t, data);
  const openCount = todo.filter((row) => !row.done).length;

  return (
    <SectionCard {...card}>
      <div className="flex flex-col gap-5 px-6 py-5">
        <div className="grid grid-cols-[minmax(0,1fr)_auto] items-end gap-3 rounded-[8px] px-6 py-5 text-white" style={{ background: trip.color }}>
          <div className="min-w-0">
            <span className="block truncate font-mono text-xs leading-5 tracking-[.08em] uppercase">{`${t.home.code} → ${t.code} · ${t.mode === "lot" ? "lot" : "pociąg"}`}</span>
            <h3 title={trip.title} className="m-0 mt-1.5 truncate font-[family-name:var(--font-dm-sans)] text-[28px] leading-8 font-medium tracking-[-.02em]">
              {trip.title}
            </h3>
            <p className="m-0 mt-0.5 truncate text-sm leading-5">{[trip.country, nightsText(t.nights)].filter(Boolean).join(" · ")}</p>
          </div>
          <div className="flex flex-col items-end">
            <b className="text-[48px] leading-[46px] font-semibold tracking-[-.04em] tabular-nums">{daysLeft.v}</b>
            <small className="font-mono text-xs leading-5 tracking-[.06em] uppercase">{daysLeft.u}</small>
          </div>
        </div>

        <div className="flex flex-col gap-1.5">
          <div className="flex justify-between gap-2 text-sm leading-5 whitespace-nowrap">
            <span>Budżet</span>
            <b className={cn("font-mono text-[13px] font-medium tabular-nums", money.left < 0 && "text-[#b42318]")}>{`${amountText(money.total)} / ${tripMoney(trip.budget, data.currency)}`}</b>
          </div>
          <span
            role="img"
            aria-label={`Budżet ${trip.title}: ${parts.map((c) => `${c.t} ${tripMoney(c.v, data.currency)}`).join(", ") || "jeszcze nic"} z ${tripMoney(trip.budget, data.currency)}`}
            className="flex h-2 gap-0.5 overflow-hidden rounded-full bg-black/[.06]"
          >
            {parts.map((c) => (
              <i key={c.t} className="block" style={{ flex: `${c.v} 1 0`, background: c.c }} />
            ))}
            {money.left > 0 && <i className="block" style={{ flex: `${money.left} 1 0` }} />}
          </span>
          {parts.length > 0 && (
            <span className="flex flex-wrap gap-x-3 gap-y-1 font-mono text-xs leading-5 text-muted-foreground">
              {parts.map((c) => (
                <span key={c.t} className="inline-flex items-center gap-1.5">
                  <i aria-hidden="true" className="size-2 rounded-[2px]" style={{ background: c.c }} />
                  {`${c.t} ${amountText(c.v)}`}
                </span>
              ))}
            </span>
          )}
        </div>

        <span id="nx-td" className="kk-12 leading-5">
          Co zostało do zrobienia
        </span>
        <ul aria-labelledby="nx-td" className="m-0 -mt-3.5 -mb-1.5 flex list-none flex-col p-0">
          {todo.map((row) => (
            <li key={row.key} className="grid grid-cols-[18px_minmax(0,1fr)_auto] items-center gap-2.5 border-b border-black/[.07] py-[9px] last:border-b-0">
              <span className={cn("grid size-4 place-items-center rounded-[4px] border-[1.5px]", row.done ? "border-[#3f7350] bg-[#3f7350] text-white" : "border-[#8a8a86]")}>
                {row.done && <Check aria-hidden="true" strokeWidth={3.5} className="size-2.5" />}
                <span className="sr-only">{row.done ? "Zrobione:" : "Do zrobienia:"}</span>
              </span>
              <span className="flex min-w-0 flex-col">
                <b title={row.title} className={cn("truncate text-sm leading-5 font-medium", row.done && "text-muted-foreground")}>
                  {row.title}
                </b>
                <small className="truncate text-[13px] leading-[18px] text-muted-foreground">{row.sub}</small>
              </span>
              {row.go ? (
                <Link href={`${href}#${row.anchor}`} aria-label={`${row.go}: ${row.title}`} className={LINK}>
                  {row.go}
                </Link>
              ) : (
                row.value && <span className="font-mono text-xs whitespace-nowrap text-muted-foreground">{row.value}</span>
              )}
            </li>
          ))}
        </ul>
      </div>
      <p className={cn(FOOT, "mt-auto")}>
        {openCount ? `${openCount} z ${todo.length} do zrobienia` : "wszystko gotowe"}
        <Link href={href} className={cn(LINK, "ml-auto")}>
          Otwórz wyjazd →
        </Link>
      </p>
    </SectionCard>
  );
}
