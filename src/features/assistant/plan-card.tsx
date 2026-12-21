"use client";

// The card of a made week or of four weeks of training. Swapping gives another free time that code has found.
import { useState } from "react";
import { flushSync } from "react-dom";

import { addDays } from "@/features/calendar/view-range";
import { formatNumber } from "@/features/pages/page-model";
import { formatVolume, plPlural } from "@/features/sport/model";
import { shortDay } from "@/features/sport/week-model";
import { cn } from "@/lib/utils";
import { countText, planTitle, rangeText, type PlanCard } from "./changes/plan";
import type { Slot } from "./changes/targets";
import { time } from "./context/facts";
import { DraftBar, DraftBars, DraftCard, DraftRow, useDraft, type CardProps } from "./draft-card";

const UNITS = {
  min: { title: "Godziny w blokach", text: (minutes: number) => `${formatNumber(minutes / 60)} h` },
  km: { title: "Kilometry w tygodniu", text: (km: number) => `${formatNumber(km)} km` },
  kg: { title: "Kilogramy w tygodniu", text: (kg: number) => `${formatVolume(kg)} kg` },
  sets: { title: "Serie w tygodniu", text: (n: number) => plPlural(n, "seria", "serie", "serii") },
};
const hoursOf = ({ startMin, durationMin }: Slot) => {
  const end = startMin + durationMin;
  return `${time(startMin)}–${time(end > 1440 ? end - 1440 : end)}`;
};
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

export function MadePlanCard(props: CardProps) {
  const { change, above, chat } = props;
  const { card, picks: saved } = change.plan!;
  const draft = useDraft(props, saved);
  const { picks, isOff, boxRef } = draft;
  const [openWeek, setOpenWeek] = useState(0);
  const unit = UNITS[card.kind === "week" ? "min" : card.unit];
  const metaOf = (slot: Slot) => (card.kind === "week" ? hoursOf(slot) : `${shortDay(slot.date).split(" ")[0]} ${time(slot.startMin)}`);

  const shown = itemsOf(card, picks.swaps);
  const kept = shown.filter((x) => !picks.off.includes(x.i));
  const columns = card.fixed.map((fixed, n) => ({ fixed, added: sum(kept.filter((x) => x.column === n)), items: shown.filter((x) => x.column === n) }));
  // With the unticked ones, so that unticking lowers one bar and does not raise the others
  const highest = Math.max(1, ...columns.map((c) => c.fixed + sum(c.items)));
  const groups =
    card.kind === "week"
      ? columns.map((c, n) => ({ title: shortDay(card.days[n]), items: c.items })).filter((g) => g.items.length > 0)
      : [{ title: rangeText(addDays(card.from, openWeek * 7), addDays(card.from, openWeek * 7 + 6)), items: columns[openWeek].items }];

  function swap(i: number) {
    const { name, slots } = shown.find((x) => x.i === i)!;
    const next = ((picks.swaps[i] ?? 0) + 1) % slots.length;
    // The row can move under another day, where its button is a new one
    flushSync(() => draft.choose(i, next));
    boxRef.current?.querySelector<HTMLElement>(`[data-swap="${i}"]`)?.focus();
    chat.say(`Zamienione: ${name}, ${shortDay(slots[next].date)}, ${hoursOf(slots[next])}`);
  }

  return (
    <DraftCard
      change={change}
      above={above}
      draft={draft}
      title={planTitle(card)}
      source={card.kind === "week" ? "calendar" : "sport"}
      count={kept.length}
      added={countText(card, kept.length)}
      note={card.kind === "week" ? `Razem ${unit.text(sum(kept))} nowych bloków.` : undefined}
      link={change.card.type === "change" ? change.card.link : null}
      save={{ plan: picks }}
    >
      <DraftBars title={unit.title} isOff={isOff}>
        {columns.map(({ fixed, added }, n) => (
          <DraftBar
            key={n}
            label={card.kind === "week" ? shortDay(card.days[n]).split(" ")[0] : `Tydzień ${n + 1}`}
            value={unit.text(fixed + added)}
            added={added / highest}
            fixed={fixed / highest}
            {...(card.kind === "training" && { isPressed: n === openWeek, onPress: () => setOpenWeek(n) })}
          />
        ))}
      </DraftBars>
      <div className={cn(isOff && "opacity-60")}>
        {groups.map(({ title, items }) => (
          <div key={title} className="border-t border-border">
            <div aria-hidden="true" className="px-3.5 pt-2 pb-1 text-[12.5px] leading-[18px] font-medium text-[#52525b]">
              {title}
            </div>
            <ul aria-label={title} className="m-0 list-none p-0">
              {items.map(({ i, name, detail, slot, slots }) => (
                <DraftRow key={i} draft={draft} index={i} name={name} detail={detail} meta={metaOf(slot)} options={slots.length} swapLabel="Zamień" onSwap={() => swap(i)} />
              ))}
            </ul>
          </div>
        ))}
      </div>
    </DraftCard>
  );
}
