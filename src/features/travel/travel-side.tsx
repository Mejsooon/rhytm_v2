"use client";

// Prawa kolumna listy wyjazdów pod „Najbliższym” (CMTravel): 05 budżet w Pieniądzach i 06 szablony pakowania
import Link from "next/link";
import { Building2, Mountain, Umbrella } from "lucide-react";

import { EatBar } from "@/features/food/day-charts";
import { FOOTER } from "@/features/food/plate";
import { LINK } from "@/features/learn/courses-side";
import { NAGLOWEK, PANEL } from "@/features/projects/portfolio-side";
import { plPlural } from "@/features/sport/model";
import { cn } from "@/lib/utils";
import { kwota, moneyPanel, monthOf, type SplitTrips } from "./list-model";
import { bookingName, dayText, tripZl } from "./model";
import { PACK_GROUPS, templateItems, TEMPLATES, type Template } from "./packing";

const TH = "h-8 px-1.5 font-mono text-[11px] font-medium tracking-[.07em] text-muted-foreground uppercase first:pl-6 last:pr-6";
const TD = "h-10 truncate border-t border-black/[.07] px-1.5 first:pl-6 last:pr-6";
const CYFRY = "text-right font-mono text-xs tabular-nums";
const IKONY = { city: Building2, mountain: Mountain, beach: Umbrella };
const SZABLONY = Object.keys(TEMPLATES) as Template[];

export function TravelSide({ split, currency, onAdd }: { split: SplitTrips; currency: string; onAdd: () => void }) {
  const { year, up } = split;
  const m = moneyPanel(split);
  const zl = (gr: number) => tripZl(gr, currency);
  return (
    <>
      <section aria-labelledby="bm-t" className={cn(PANEL, "[animation-delay:150ms]")}>
        <div className={NAGLOWEK}>
          <span id="bm-t" className="kk whitespace-nowrap">
            {":: 05 · "}
            <b>Budżet w Pieniądzach</b>
          </span>
          <span className="kk">Podróże</span>
        </div>
        <div className="flex flex-col gap-1.5 px-6 pt-4 pb-1">
          <div className="flex items-baseline justify-between gap-2 whitespace-nowrap">
            <span className="kk">{`Plan ${year}`}</span>
            <b className="font-mono text-xl leading-6 font-semibold tracking-[-.02em] tabular-nums">
              {`${kwota(m.paid)} `}
              <small className="text-[11.5px] font-normal tracking-normal text-muted-foreground">{`/ ${zl(m.budget)}`}</small>
            </b>
          </div>
          <EatBar eaten={m.paid} plan={m.total - m.paid} of={m.budget} label={`Kategoria Podróże ${year}: opłacone ${zl(m.paid)} z planu ${zl(m.budget)}`} />
          <span className="text-xs leading-5 text-[#52525b]">{`do opłacenia ${zl(m.due)} · z planem dni ${zl(m.total)}`}</span>
        </div>
        {m.rows.length > 0 && (
          <table className="w-full table-fixed border-collapse text-[13px]">
            <thead>
              <tr>
                <th scope="col" className={cn(TH, "text-left")}>
                  Wyjazd
                </th>
                <th scope="col" className={cn(TH, "w-[70px] text-right")}>
                  Plan
                </th>
                <th scope="col" className={cn(TH, "w-[96px] text-right")}>
                  Opłacone
                </th>
              </tr>
            </thead>
            <tbody>
              {m.rows.map((t) => {
                const nazwa = `${t.trip.title} · ${monthOf(t.trip.start)} ${t.trip.start.slice(0, 4)}`;
                const miniony = t.state === "past";
                return (
                  <tr key={t.trip.id} className={cn(miniony && "text-muted-foreground")}>
                    <td title={nazwa} className={TD}>
                      <i aria-hidden="true" className="mr-2 inline-block size-2 rounded-[2px] align-[1px]" style={{ background: t.trip.color }} />
                      {nazwa}
                    </td>
                    <td className={cn(TD, CYFRY)}>{kwota(t.trip.budget)}</td>
                    <td className={cn(TD, CYFRY, !miniony && t.money.paid > 0 && t.money.paid <= t.trip.budget && "text-[#2f5239]")}>{kwota(t.money.paid)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
        <p className="m-0 px-6 pt-2.5 pb-3.5 text-xs leading-[17px] text-muted-foreground">
          {m.next && (
            <>
              {"Najbliższa płatność: "}
              <b className="font-medium text-[#18181b]">{bookingName(m.next.booking.title)}</b>
              {`, ${zl(m.next.left)}${m.next.booking.dueDate ? ` do ${dayText(m.next.booking.dueDate).split(" ")[1]}` : ""}. `}
            </>
          )}
          Bez limitu miesiąca, liczy się budżet wyjazdu.
        </p>
        <p className={FOOTER}>
          {`${year - 1}: wydane ${zl(m.before)}`}
          <Link href="/pieniadze" className={cn(LINK, "ml-auto")}>
            Pieniądze →
          </Link>
        </p>
      </section>

      <section aria-labelledby="tp-t" className={cn(PANEL, "[animation-delay:180ms]")}>
        <div className={NAGLOWEK}>
          <span id="tp-t" className="kk whitespace-nowrap">
            {":: 06 · "}
            <b>Szablony pakowania</b>
          </span>
          <span className="kk">{SZABLONY.length}</span>
        </div>
        <ul className="m-0 flex list-none flex-col p-0">
          {SZABLONY.map((s) => {
            const Ikona = IKONY[s];
            const grup = PACK_GROUPS.filter((g) => TEMPLATES[s].groups[g]).length;
            const opis = `${plPlural(grup, "grupa", "grupy", "grup")} · ${up.filter((t) => t.trip.template === s).map((t) => t.trip.title).join(", ") || "nieużywany"}`;
            return (
              <li key={s} className="grid h-14 grid-cols-[32px_minmax(0,1fr)_auto] items-center gap-3 border-b border-black/[.07] px-6 last:border-b-0">
                <span className="grid size-8 place-items-center rounded-[6px] border border-black/[.07] bg-[#f4f4f3] text-[#52525b]">
                  <Ikona aria-hidden="true" className="size-4" />
                </span>
                <span className="flex min-w-0 flex-col">
                  <b className="truncate leading-5 font-medium">{TEMPLATES[s].label}</b>
                  <small title={opis} className="truncate text-xs leading-5 text-muted-foreground">
                    {opis}
                  </small>
                </span>
                <span className="font-mono text-xs whitespace-nowrap text-[#52525b]">{plPlural(templateItems(s).length, "rzecz", "rzeczy", "rzeczy")}</span>
              </li>
            );
          })}
        </ul>
        <p className={FOOTER}>
          wybór przy nowym wyjeździe
          <button type="button" className={cn(LINK, "ml-auto")} onClick={onAdd}>
            Nowy wyjazd →
          </button>
        </p>
      </section>
    </>
  );
}
