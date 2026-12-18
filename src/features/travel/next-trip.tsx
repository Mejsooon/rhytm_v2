"use client";

import Link from "next/link";
import { Check, Plus } from "lucide-react";

import { Button } from "@/components/ui/button";
import { FOOTER } from "@/features/food/plate";
import { LINK } from "@/features/learn/courses-side";
import { HEADER, PANEL, BUTTON } from "@/features/projects/portfolio-side";
import { cn } from "@/lib/utils";
import { countdown, amountText, nearestTodo, nightsText, shortTerm, termText } from "./list-model";
import { tripMoney, type TravelData, type TripSummary } from "./model";

export function NextTrip({ trip: t, data, onAdd }: { trip: TripSummary | null; data: Pick<TravelData, "timezone" | "currency">; onAdd: () => void }) {
  const header = (
    <div className={HEADER}>
      <span id="nx-t" className="kk whitespace-nowrap">
        {":: 04 · "}
        <b>Najbliższy wyjazd</b>
      </span>
      <span title={t ? termText(t) : undefined} className="kk whitespace-nowrap">{t ? shortTerm(t) : "—"}</span>
    </div>
  );
  if (!t)
    return (
      <section aria-labelledby="nx-t" className={cn(PANEL, "[animation-delay:120ms]")}>
        {header}
        <div className="flex flex-col items-start gap-1 px-6 pt-5 pb-6">
          <b className="text-[15px] leading-5 font-medium">Brak nadchodzących wyjazdów</b>
          <span className="text-[13px] leading-5 text-muted-foreground">Minione zostają na mapie i w tabeli.</span>
          <Button size="sm" variant="outline" className={cn(BUTTON, "mt-3")} onClick={onAdd}>
            <Plus aria-hidden="true" className="size-[15px]" />
            Nowy wyjazd
          </Button>
        </div>
      </section>
    );

  const { trip, money } = t;
  const href = `/podroze/${trip.id}`;
  const countdownText = countdown(t);
  const parts = [
    { t: "rezerwacje", v: money.bookings, c: trip.color },
    { t: "plan", v: money.plan, c: `color-mix(in srgb, ${trip.color} 50%, #fff)` },
    { t: "inne", v: money.other, c: "#a1a1aa" },
  ].filter((c) => c.v > 0);
  const todo = nearestTodo(t, data);
  const openCount = todo.filter((row) => !row.done).length;

  return (
    <section aria-labelledby="nx-t" className={cn(PANEL, "[animation-delay:120ms]")}>
      {header}
      <div className="flex flex-col gap-3.5 px-6 pt-4 pb-[18px]">
        <div className="grid grid-cols-[minmax(0,1fr)_auto] items-end gap-3 rounded-[8px] px-[18px] py-4 text-white" style={{ background: trip.color }}>
          <div className="min-w-0">
            <span className="block truncate font-mono text-[11px] leading-5 tracking-[.08em] uppercase">{`${t.home.code} → ${t.code} · ${t.mode === "lot" ? "lot" : "pociąg"}`}</span>
            <h3 title={trip.title} className="m-0 mt-1.5 truncate font-[family-name:var(--font-dm-sans)] text-2xl leading-7 font-medium tracking-[-.02em]">
              {trip.title}
            </h3>
            <p className="m-0 mt-0.5 truncate text-[12.5px] leading-5">{[trip.country, nightsText(t.nights)].filter(Boolean).join(" · ")}</p>
          </div>
          <div className="flex flex-col items-end">
            <b className="text-[40px] leading-10 font-semibold tracking-[-.04em] tabular-nums">{countdownText.v}</b>
            <small className="font-mono text-[11px] leading-5 tracking-[.06em] uppercase">{t.state === "now" ? countdownText.u : `${countdownText.u} do wyjazdu`}</small>
          </div>
        </div>

        <div className="flex flex-col gap-1.5">
          <div className="flex justify-between gap-2 text-[13px] leading-5 whitespace-nowrap">
            <span>Budżet</span>
            <b className={cn("font-mono text-[12.5px] font-medium tabular-nums", money.left < 0 && "text-[#b42318]")}>{`${amountText(money.total)} / ${tripMoney(trip.budget, data.currency)}`}</b>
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
            <span className="flex flex-wrap gap-x-3 gap-y-1 font-mono text-[11px] leading-5 text-muted-foreground">
              {parts.map((c) => (
                <span key={c.t} className="inline-flex items-center gap-1.5">
                  <i aria-hidden="true" className="size-2 rounded-[2px]" style={{ background: c.c }} />
                  {`${c.t} ${amountText(c.v)}`}
                </span>
              ))}
            </span>
          )}
        </div>

        <span id="nx-td" className="kk leading-5">
          Co zostało do zrobienia
        </span>
        <ul aria-labelledby="nx-td" className="m-0 -mt-2 -mb-1.5 flex list-none flex-col p-0">
          {todo.map((row) => (
            <li key={row.key} className="grid grid-cols-[18px_minmax(0,1fr)_auto] items-center gap-2.5 border-b border-black/[.07] py-[9px] last:border-b-0">
              <span className={cn("grid size-4 place-items-center rounded-[4px] border-[1.5px]", row.done ? "border-[#3f7350] bg-[#3f7350] text-white" : "border-[#8a8a86]")}>
                {row.done && <Check aria-hidden="true" strokeWidth={3.5} className="size-2.5" />}
                <span className="sr-only">{row.done ? "Zrobione:" : "Do zrobienia:"}</span>
              </span>
              <span className="flex min-w-0 flex-col">
                <b title={row.title} className={cn("truncate text-[13.5px] leading-5 font-medium", row.done && "text-muted-foreground")}>
                  {row.title}
                </b>
                <small className="truncate text-xs leading-5 text-muted-foreground">{row.sub}</small>
              </span>
              {row.go ? (
                <Link href={`${href}#${row.anchor}`} aria-label={`${row.go}: ${row.title}`} className={cn(LINK, "text-[12.5px]")}>
                  {row.go}
                </Link>
              ) : (
                row.value && <span className="font-mono text-xs whitespace-nowrap text-muted-foreground">{row.value}</span>
              )}
            </li>
          ))}
        </ul>
      </div>
      <p className={FOOTER}>
        {openCount ? `${openCount} z ${todo.length} do zrobienia` : "wszystko gotowe"}
        <Link href={href} className={cn(LINK, "ml-auto")}>
          Otwórz wyjazd →
        </Link>
      </p>
    </section>
  );
}
