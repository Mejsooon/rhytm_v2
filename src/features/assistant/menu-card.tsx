"use client";

// The card of a meal plan: the days with their kcal, unticking and another dinner. Every number was counted when the
// plan was made.
import { thousands } from "@/features/learn/model";
import { daysBetween } from "@/features/projects/model";
import { plPlural } from "@/features/sport/model";
import { shortDay } from "@/features/sport/week-model";
import { weekStart } from "@/features/today/model";
import { cn } from "@/lib/utils";
import { menuTitle } from "./changes/menu";
import { DraftBar, DraftBars, DraftCard, DraftRow, DraftWarning, useDraft, type CardProps } from "./draft-card";

const portion = (qty: number) => (qty === 1 ? "" : ` ×${String(qty).replace(".", ",")}`);

export function MenuChangeCard(props: CardProps) {
  const { change, above, chat, clock } = props;
  const { card, picks: saved } = change.menu!;
  const { days, unchecked, uncounted, guessed, newProducts } = card;
  const draft = useDraft(props, saved);
  const { picks, isDraft, isOff } = draft;
  const count = days.length - picks.off.length;
  const shown = days.map((day, i) => ({ ...day, i, isOn: !picks.off.includes(i), ...day.variants[picks.swaps[i] ?? 0] }));
  const highest = Math.max(...shown.map((d) => Math.max(d.kcal, d.need)));

  function swap(i: number) {
    const next = ((picks.swaps[i] ?? 0) + 1) % days[i].variants.length;
    draft.choose(i, next);
    chat.say(`Zamienione: ${days[i].variants[next].dishes.at(-1)![0]}`);
  }
  const first = shown.find((d) => d.isOn)?.date ?? days[0].date;
  const week = daysBetween(weekStart(clock.today, clock.weekStart), weekStart(first, clock.weekStart)) / 7;

  return (
    <DraftCard
      change={change}
      above={above}
      draft={draft}
      title={menuTitle(days.map((d) => d.date))}
      source="food"
      count={count}
      added={plPlural(count, "dzień", "dni", "dni")}
      note="Zamiana dotyczy kolacji. Nowe potrawy trafią do Przepisów, a lista zakupów ułoży się sama."
      warnings={
        <>
          {uncounted.length > 0 && <DraftWarning isBad>{`Niepoliczone, bo brak wartości: ${uncounted.join(", ")}.`}</DraftWarning>}
          {isDraft && guessed.length > 0 && <DraftWarning>{`Policzone jako podobne: ${guessed.join(", ")}.`}</DraftWarning>}
          {isDraft && newProducts.length > 0 && <DraftWarning>{`Nowe w Twojej bazie produktów: ${newProducts.join(", ")}. Wartości są przybliżone, poprawisz je w Przepisach.`}</DraftWarning>}
          {unchecked.length > 0 && <DraftWarning isBad>{`Tego aplikacja nie umie sprawdzić, więc obejrzyj skład: ${unchecked.join(", ")}.`}</DraftWarning>}
        </>
      }
      link={{ href: week > 0 ? `/odzywianie/plan?tydzien=${week}` : "/odzywianie/plan", label: "Pokaż w Odżywianiu" }}
      save={picks}
    >
      <DraftBars title="Kcal względem zapotrzebowania" isOff={isOff}>
        {shown.map((d) => (
          <DraftBar key={d.date} label={shortDay(d.date).split(" ")[0]} value={d.isOn ? `${Math.round((d.kcal / d.need) * 100)}%` : "—"} added={d.isOn ? d.kcal / highest : 0} />
        ))}
      </DraftBars>
      <ul className={cn("m-0 list-none border-t border-border p-0", isOff && "opacity-60")}>
        {shown.map(({ i, date, training, fixed, dishes, kcal, need, isRough, variants }) => (
          <DraftRow
            key={date}
            draft={draft}
            index={i}
            name={`${shortDay(date)} · ${training ?? "bez treningu"}`}
            detail={`${dishes.map(([dish, qty]) => `${dish}${portion(qty)}`).join(", ")}${fixed.length > 0 ? ` · już w planie: ${fixed.join(", ")}` : ""}`}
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
