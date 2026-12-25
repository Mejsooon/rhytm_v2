"use client";

// The card of a meal plan: the days with their kcal, unticking and another dinner. Every number was counted when the
// plan was made.
import { thousands } from "@/features/learn/model";
import { shortDay } from "@/features/sport/week-model";
import { cn } from "@/lib/utils";
import { menuTitle } from "./changes/menu";
import { MENU_NOTE, menuLink, viewMenu } from "./changes/menu-view";
import { DraftBar, DraftBars, DraftCard, DraftRow, DraftWarning, useDraft, type CardProps } from "./draft-card";

export function MenuChangeCard(props: CardProps) {
  const { change, above, chat, clock } = props;
  const { card, picks: saved } = change.menu!;
  const { days } = card;
  const draft = useDraft(props, saved);
  const { picks, isDraft, isOff } = draft;
  const { count, added, shown, highest, warnings, first } = viewMenu(card, picks, isDraft);

  function swap(i: number) {
    const next = ((picks.swaps[i] ?? 0) + 1) % days[i].variants.length;
    draft.choose(i, next);
    chat.say(`Zamienione: ${days[i].variants[next].dishes.at(-1)![0]}`);
  }

  return (
    <DraftCard
      change={change}
      above={above}
      draft={draft}
      title={menuTitle(days.map((d) => d.date))}
      source="food"
      count={count}
      added={added}
      note={MENU_NOTE}
      warnings={warnings.map(({ isBad, text }) => (
        <DraftWarning key={text} isBad={isBad}>
          {text}
        </DraftWarning>
      ))}
      link={menuLink(first, clock)}
      save={picks}
    >
      <DraftBars title="Kcal względem zapotrzebowania" isOff={isOff}>
        {shown.map((d) => (
          <DraftBar key={d.date} label={shortDay(d.date).split(" ")[0]} value={d.percent} added={d.isOn ? d.kcal / highest : 0} />
        ))}
      </DraftBars>
      <ul className={cn("m-0 list-none border-t border-border p-0", isOff && "opacity-60")}>
        {shown.map(({ i, date, training, detail, kcal, need, isRough, variants }) => (
          <DraftRow
            key={date}
            draft={draft}
            index={i}
            name={`${shortDay(date)} · ${training ?? "bez treningu"}`}
            detail={detail}
            meta={`${isRough ? "ok. " : ""}${thousands(kcal)} / ${thousands(need)} kcal`}
            options={variants.length}
            swapLabel="Zamień kolację"
            onSwap={() => swap(i)}
          />
        ))}
      </ul>
    </DraftCard>
  );
}
