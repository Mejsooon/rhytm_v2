"use client";

// The card of a meal plan: the days with their kcal, unticking and another dinner. Nothing is saved before "Dodaj
// wybrane", and every number was counted when the plan was made.
import { useState } from "react";
import Link from "next/link";
import { ArrowLeftRight } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { thousands } from "@/features/learn/model";
import { daysBetween } from "@/features/projects/model";
import { Pill } from "@/features/settings/section";
import { plPlural } from "@/features/sport/model";
import { shortDay } from "@/features/sport/week-model";
import { weekStart } from "@/features/today/model";
import { cn } from "@/lib/utils";
import { isWorking, statusOf, type Tone } from "./changes/card-texts";
import type { ChangeView } from "./changes/change-store";
import { menuTitle, NO_PICKS, type MenuPicks } from "./changes/menu";
import { useChange } from "./changes/use-change";
import { CARD_LINK } from "./change-card";
import type { ChatClock } from "./conversation-groups";
import { SOURCE_ICONS } from "./source-icons";
import { SOURCES } from "./sources";
import type { AssistantChat } from "./use-assistant-chat";

const BAR_PX = 44;
const dayCount = (n: number) => plPlural(n, "dzień", "dni", "dni");
const portion = (qty: number) => (qty === 1 ? "" : ` ×${String(qty).replace(".", ",")}`);

// isOld: a newer plan is further down, so this one has to be opened again before it can be saved
export function MenuChangeCard({ change, above, chat, clock, isOld = false }: { change: ChangeView; above: string; chat: AssistantChat; clock: ChatClock; isOld?: boolean }) {
  const { boxRef, pending, problem, click, leave } = useChange(change, { onResult: chat.putChanges, reload: chat.reloadChanges, say: chat.say });
  const { state, canUndo, isExpired, note } = change;
  const { days, unchecked, uncounted, guessed, newProducts } = change.menu!.card;
  const [draft, setPicks] = useState<MenuPicks>(change.menu!.picks ?? NO_PICKS);
  const [isReopened, setIsReopened] = useState(false);
  // What was saved can come from another window
  const picks = canUndo && change.menu!.picks ? change.menu!.picks : draft;
  const isBusy = pending || isWorking(change);
  const isDraft = !isExpired && !canUndo && !isWorking(change) && ((state === "open" && !isOld) || state === "failed" || isReopened);
  const isOff = !isDraft && (isOld || state === "declined" || state === "undone") && !canUndo;
  const count = days.length - picks.off.length;
  const shown = days.map((day, i) => ({ ...day, i, isOn: !picks.off.includes(i), ...day.variants[picks.swaps[i] ?? 0] }));
  const highest = Math.max(...shown.map((d) => Math.max(d.kcal, d.need)));

  const [text, tone]: [string, Tone] = isBusy ? statusOf({ ...change, state: pending && !isWorking(change) ? "applying" : state }) : canUndo && state === "applied" ? [`dodane: ${dayCount(count)}`, "ok"] : isDraft && state !== "failed" ? ["szkic", "gray"] : isOld && state === "open" ? ["niżej jest nowszy", "gray"] : state === "declined" ? ["nic nie dodane", "gray"] : statusOf(change);
  const title = menuTitle(days.map((d) => d.date));
  const Icon = SOURCE_ICONS.food;
  const { color } = SOURCES.food;

  const toggle = (i: number) => setPicks((p) => ({ ...p, off: p.off.includes(i) ? p.off.filter((x) => x !== i) : [...p.off, i].sort((a, b) => a - b) }));
  function swap(i: number) {
    const next = ((picks.swaps[i] ?? 0) + 1) % days[i].variants.length;
    setPicks((p) => ({ ...p, swaps: { ...p.swaps, [i]: next } }));
    chat.say(`Zamienione: ${days[i].variants[next].dishes.at(-1)![0]}`);
  }
  const first = shown.find((d) => d.isOn)?.date ?? days[0].date;
  const week = daysBetween(weekStart(clock.today, clock.weekStart), weekStart(first, clock.weekStart)) / 7;
  const reason = problem || !note || above.includes(note) ? null : note;

  return (
    <div ref={boxRef} role="group" aria-label={title} aria-busy={isBusy} tabIndex={-1} className="mt-1 overflow-hidden rounded-[10px] border border-input bg-white shadow-[0_1px_2px_rgba(0,0,0,.05)] outline-none focus-visible:shadow-focus">
      <div className="flex min-h-12 items-center gap-2.5 py-2 pr-3.5 pl-2.5">
        <span aria-hidden="true" className="grid size-7 flex-none place-items-center rounded-[7px]" style={{ color, background: `color-mix(in srgb, ${color} 14%, #fff)` }}>
          <Icon size={14} />
        </span>
        <b className="min-w-0 flex-1 text-sm leading-5 font-medium">{title}</b>
        <Pill tone={tone} dot>
          {text}
        </Pill>
      </div>
      <div className="kk border-t border-border px-3.5 pt-2.5">Kcal względem zapotrzebowania</div>
      <div className={cn("grid auto-cols-fr grid-flow-col gap-1.5 px-3.5 pt-2 pb-3", isOff && "opacity-60")}>
        {shown.map((d) => (
          <div key={d.date} className="flex flex-col items-center gap-1 py-1.5 text-xs leading-4 text-[#52525b]">
            <span aria-hidden="true" className="flex h-[46px] w-[22px] flex-col justify-end">
              <i className="block rounded-t-[3px] bg-brand transition-[height] duration-300 motion-reduce:transition-none" style={{ height: d.isOn ? (d.kcal / highest) * BAR_PX : 0 }} />
            </span>
            <span>{shortDay(d.date).split(" ")[0]}</span>
            <b className="font-mono font-medium text-[#18181b]">{d.isOn ? `${Math.round((d.kcal / d.need) * 100)}%` : "—"}</b>
          </div>
        ))}
      </div>
      <ul className={cn("m-0 list-none border-t border-border p-0", isOff && "opacity-60")}>
        {shown.map(({ i, date, training, fixed, dishes, kcal, need, isOn, isRough, variants }) => {
          const name = `${shortDay(date)} · ${training ?? "bez treningu"}`;
          const struck = !isOn && "text-[#6b6b73] line-through";
          return (
            <li key={date} className="flex min-h-11 items-center gap-2.5 border-border py-[5px] pr-2 pl-3.5 [&+li]:border-t">
              <Checkbox aria-label={`${isOn ? "Pomiń" : "Dodaj"}: ${name}`} checked={isOn} disabled={!isDraft || isBusy} onCheckedChange={() => toggle(i)} className="size-[18px] border-[#a1a1aa] data-[state=checked]:border-brand data-[state=checked]:bg-brand" />
              <div className="min-w-0 flex-1">
                <b className={cn("block text-[13.5px] leading-[19px] font-medium break-words", struck)}>{name}</b>
                <small className={cn("block text-[12.5px] leading-[17px] break-words text-[#52525b]", struck)}>
                  {dishes.map(([dish, qty]) => `${dish}${portion(qty)}`).join(", ")}
                  {fixed.length > 0 && ` · już w planie: ${fixed.join(", ")}`}
                </small>
              </div>
              <span className={cn("flex-none font-mono text-[12.5px] whitespace-nowrap text-[#1d3527]", struck)}>{`${isRough ? "ok. " : ""}${thousands(kcal)} / ${thousands(need)} kcal`}</span>
              {/* The place stays, so that the numbers keep their column */}
              <Button type="button" variant="ghost" size="icon-sm" aria-label={`Zamień kolację: ${name}`} title="Zamień" disabled={isBusy} onClick={() => swap(i)} className={cn("text-[#52525b]", (!isDraft || !isOn || variants.length < 2) && "invisible")}>
                <ArrowLeftRight size={14} aria-hidden="true" />
              </Button>
            </li>
          );
        })}
      </ul>
      <div className="flex min-h-12 flex-wrap items-center justify-end gap-2 border-t border-border bg-[#fafaf9] py-2 pr-2.5 pl-3.5">
        {problem && (
          <p role="alert" className="m-0 flex-[1_1_240px] text-[12.5px] leading-[18px] text-[#7a271a]">
            {problem.message}
          </p>
        )}
        {!problem && uncounted.length > 0 && <p className="m-0 flex-[1_1_100%] text-[12.5px] leading-[18px] text-[#7a271a]">{`Niepoliczone, bo brak wartości: ${uncounted.join(", ")}.`}</p>}
        {!problem && isDraft && guessed.length > 0 && <p className="m-0 flex-[1_1_100%] text-[12.5px] leading-[18px] text-[#52525b]">{`Policzone jako podobne: ${guessed.join(", ")}.`}</p>}
        {!problem && isDraft && newProducts.length > 0 && <p className="m-0 flex-[1_1_100%] text-[12.5px] leading-[18px] text-[#52525b]">{`Nowe w Twojej bazie produktów: ${newProducts.join(", ")}. Wartości są przybliżone, poprawisz je w Przepisach.`}</p>}
        {!problem && unchecked.length > 0 && <p className="m-0 flex-[1_1_100%] text-[12.5px] leading-[18px] text-[#7a271a]">{`Tego aplikacja nie umie sprawdzić, więc obejrzyj skład: ${unchecked.join(", ")}.`}</p>}
        {!problem && (reason || isDraft) && <p className="m-0 flex-[1_1_240px] text-[12.5px] leading-[18px] text-[#52525b]">{reason ?? "Zamiana dotyczy kolacji. Nowe potrawy trafią do Przepisów, a lista zakupów ułoży się sama."}</p>}
        {state === "applied" && !problem && (
          <Link href={week > 0 ? `/odzywianie/plan?tydzien=${week}` : "/odzywianie/plan"} className={CARD_LINK}>
            Pokaż w Odżywianiu
          </Link>
        )}
        {problem?.isConflict ? (
          <>
            <Button type="button" size="sm" variant="ghost" onClick={() => void click("force")} className="text-[13.5px]">
              Cofnij mimo to
            </Button>
            <Button type="button" size="sm" variant="outline" onClick={leave} className="bg-white text-[13.5px]">
              Zostaw
            </Button>
          </>
        ) : isDraft ? (
          <>
            {state !== "failed" && (
              <Button type="button" size="sm" variant="ghost" disabled={isBusy} onClick={() => (isReopened ? setIsReopened(false) : void click("decline"))} className="text-[13.5px]">
                Nie teraz
              </Button>
            )}
            <Button type="button" size="sm" disabled={isBusy || count === 0} onClick={() => void click(picks).then(() => setIsReopened(false))} className="text-[13.5px]">
              {`Dodaj wybrane (${count})`}
            </Button>
          </>
        ) : canUndo ? (
          <Button type="button" size="sm" variant="outline" disabled={isBusy} onClick={() => void click("undo")} className="bg-white text-[13.5px]">
            Cofnij wszystko
          </Button>
        ) : isOff && !isExpired ? (
          <Button type="button" size="sm" variant="outline" disabled={isBusy} onClick={() => setIsReopened(true)} className="bg-white text-[13.5px]">
            Wróć do szkicu
          </Button>
        ) : null}
      </div>
    </div>
  );
}
