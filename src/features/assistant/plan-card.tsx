"use client";

// The card of a made week or of four weeks of training. Swapping gives another free time that code has found.
import { useState } from "react";
import { flushSync } from "react-dom";

import { shortDay } from "@/features/sport/week-model";
import { cn } from "@/lib/utils";
import { countText, planTitle } from "./changes/plan";
import { hoursOf, viewPlan } from "./changes/plan-view";
import { DraftBar, DraftBars, DraftCard, DraftRow, useDraft, type CardProps } from "./draft-card";

export function MadePlanCard(props: CardProps) {
  const { change, above, chat } = props;
  const { card, picks: saved } = change.plan!;
  const draft = useDraft(props, saved);
  const { picks, isOff, boxRef } = draft;
  const [openWeek, setOpenWeek] = useState(0);
  const { title, shown, count, bars, groups, note } = viewPlan(card, picks, openWeek);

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
      count={count}
      added={countText(card, count)}
      note={note}
      link={change.card.type === "change" ? change.card.link : null}
      save={{ plan: picks }}
    >
      <DraftBars title={title} isOff={isOff}>
        {bars.map((bar, n) => (
          <DraftBar key={n} {...bar} {...(card.kind === "training" && { isPressed: n === openWeek, onPress: () => setOpenWeek(n) })} />
        ))}
      </DraftBars>
      <div className={cn(isOff && "opacity-60")}>
        {groups.map(({ title, items }) => (
          <div key={title} className="border-t border-border">
            <div aria-hidden="true" className="px-3.5 pt-2 pb-1 text-[12.5px] leading-[18px] font-medium text-[#52525b]">
              {title}
            </div>
            <ul aria-label={title} className="m-0 list-none p-0">
              {items.map(({ i, name, detail, meta, slots }) => (
                <DraftRow key={i} draft={draft} index={i} name={name} detail={detail} meta={meta} options={slots.length} swapLabel="Zamień" onSwap={() => swap(i)} />
              ))}
            </ul>
          </div>
        ))}
      </div>
    </DraftCard>
  );
}
