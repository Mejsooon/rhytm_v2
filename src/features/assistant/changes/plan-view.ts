// What the card of a made week or training shows, for the web and the phone
import { addDays } from "@/features/calendar/view-range";
import { formatNumber } from "@/features/pages/page-model";
import { formatVolume, plPlural } from "@/features/sport/model";
import { shortDay } from "@/features/sport/week-model";
import { endTime, time } from "../context/facts";
import type { MenuPicks } from "./menu";
import { rangeText, type PlanCard } from "./plan";
import type { Slot } from "./targets";

const UNITS = {
  min: { title: "Godziny w blokach", text: (minutes: number) => `${formatNumber(minutes / 60)} h` },
  km: { title: "Kilometry w tygodniu", text: (km: number) => `${formatNumber(km)} km` },
  kg: { title: "Kilogramy w tygodniu", text: (kg: number) => `${formatVolume(kg)} kg` },
  sets: { title: "Serie w tygodniu", text: (n: number) => plPlural(n, "seria", "serie", "serii") },
};
export const hoursOf = ({ startMin, durationMin }: Slot) => `${time(startMin)}–${endTime(startMin + durationMin)}`;
const sum = (list: { load: number }[]) => list.reduce((total, x) => total + x.load, 0);

// column: the day of the week or the week of the training, from 0
function itemsOf(card: PlanCard, swaps: Record<string, number>) {
  const slotOf = (slots: Slot[], i: number) => slots[swaps[i] ?? 0];
  const items =
    card.kind === "week"
      ? card.items.map((item, i) => ({ ...item, i, slot: slotOf(item.slots, i), column: card.days.indexOf(slotOf(item.slots, i).date), load: slotOf(item.slots, i).durationMin }))
      : card.items.map((item, i) => ({ ...item, i, slot: slotOf(item.slots, i), column: item.week - 1, name: card.sport === "run" ? `${item.name} ${UNITS.km.text(item.load)}` : item.name }));
  return items.sort((a, b) => a.slot.date.localeCompare(b.slot.date) || a.slot.startMin - b.slot.startMin);
}

// openWeek: of a training, from 0; a week shows all its days
export function viewPlan(card: PlanCard, picks: MenuPicks, openWeek = 0) {
  const unit = UNITS[card.kind === "week" ? "min" : card.unit];
  const shown = itemsOf(card, picks.swaps).map((item) => ({ ...item, meta: card.kind === "week" ? hoursOf(item.slot) : `${shortDay(item.slot.date).split(" ")[0]} ${time(item.slot.startMin)}` }));
  const kept = shown.filter((x) => !picks.off.includes(x.i));
  const columns = card.fixed.map((fixed, n) => ({ fixed, added: sum(kept.filter((x) => x.column === n)), items: shown.filter((x) => x.column === n) }));
  // With the unticked ones, so that unticking lowers one bar and does not raise the others
  const highest = Math.max(1, ...columns.map((c) => c.fixed + sum(c.items)));
  return {
    title: unit.title,
    shown,
    count: kept.length,
    bars: columns.map(({ fixed, added }, n) => ({ label: card.kind === "week" ? shortDay(card.days[n]).split(" ")[0] : `Tydzień ${n + 1}`, value: unit.text(fixed + added), added: added / highest, fixed: fixed / highest })),
    groups:
      card.kind === "week"
        ? columns.map((c, n) => ({ title: shortDay(card.days[n]), items: c.items })).filter((g) => g.items.length > 0)
        : [{ title: rangeText(addDays(card.from, openWeek * 7), addDays(card.from, openWeek * 7 + 6)), items: columns[openWeek].items }],
    note: card.kind === "week" ? `Razem ${unit.text(sum(kept))} nowych bloków.` : undefined,
  };
}
