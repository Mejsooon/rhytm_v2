"use client";

// What the cards of made plans share (meals, a week, training): the picks, the states, the rows and the buttons.
// Nothing is saved before "Dodaj wybrane".
import { useState, type ReactNode } from "react";
import Link from "next/link";
import { ArrowLeftRight, type LucideIcon } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Pill } from "@/features/settings/section";
import { cn } from "@/lib/utils";
import { isWorking, statusOf, type Tone } from "./changes/card-texts";
import type { ChangeView } from "./changes/change-store";
import { NO_PICKS, type MenuPicks } from "./changes/menu";
import { useChange, type Click } from "./changes/use-change";
import type { ChatClock } from "./conversation-groups";
import { SOURCE_ICONS } from "./source-icons";
import { SOURCES, type SourceKey } from "./sources";
import type { AssistantChat } from "./use-assistant-chat";

// above: the sentence over the card, which must not be repeated on it. isOld: a newer plan of this kind is further down,
// so this one has to be opened again before it can be saved
export type CardProps = { change: ChangeView; above: string; chat: AssistantChat; clock: ChatClock; isOld?: boolean };

export const CARD_BOX = "mt-1 overflow-hidden rounded-[10px] border border-input bg-white shadow-[0_1px_2px_rgba(0,0,0,.05)] outline-none focus-visible:shadow-focus";
export const CARD_FOOT = "flex min-h-12 flex-wrap items-center justify-end gap-2 border-t border-border bg-[#fafaf9] py-2 pr-2.5 pl-3.5";
export const CARD_LINK = "mr-auto text-[13px] font-medium text-[#2f5239] underline underline-offset-2 outline-none focus-visible:shadow-focus";
const NOTE = "m-0 text-[12.5px] leading-[18px]";
const BAR_PX = 44;

export function CardHead({ icon: Icon, color, title, tone, status }: { icon: LucideIcon; color: string; title: string; tone: Tone; status: string }) {
  return (
    <div className="flex min-h-12 items-center gap-2.5 py-2 pr-3.5 pl-2.5">
      <span aria-hidden="true" className="grid size-7 flex-none place-items-center rounded-[7px]" style={{ color, background: `color-mix(in srgb, ${color} 14%, #fff)` }}>
        <Icon size={14} />
      </span>
      <b className="min-w-0 flex-1 text-sm leading-5 font-medium break-words">{title}</b>
      <Pill tone={tone} dot>
        {status}
      </Pill>
    </div>
  );
}

// saved: the picks of the last save
export function useDraft({ change, chat, isOld = false }: CardProps, saved: MenuPicks | null) {
  const actions = useChange(change, { onResult: chat.putChanges, reload: chat.reloadChanges, say: chat.say });
  const { state, canUndo, isExpired } = change;
  const [draft, setPicks] = useState<MenuPicks>(saved ?? NO_PICKS);
  const [isReopened, setIsReopened] = useState(false);
  const isDraft = !isExpired && !canUndo && !isWorking(change) && (((state === "open" || state === "failed") && !isOld) || isReopened);
  return {
    ...actions,
    // What was saved can come from another window
    picks: canUndo && saved ? saved : draft,
    isOld,
    isReopened,
    setIsReopened,
    // For the buttons that disappear with their click and would take the focus with them
    reopen(value: boolean) {
      actions.boxRef.current?.focus();
      setIsReopened(value);
    },
    isBusy: actions.pending || isWorking(change),
    isDraft,
    isOff: !isDraft && (isOld || state === "declined" || state === "undone") && !canUndo,
    toggle: (i: number) => setPicks((p) => ({ ...p, off: p.off.includes(i) ? p.off.filter((x) => x !== i) : [...p.off, i].sort((a, b) => a - b) })),
    choose: (i: number, option: number) => setPicks((p) => ({ ...p, swaps: { ...p.swaps, [i]: option } })),
  };
}
type Draft = ReturnType<typeof useDraft>;

// added: "7 bloków". note: under a draft; warnings: above it. save: what the button sends
export function DraftCard({
  change,
  above,
  draft,
  title,
  source,
  count,
  added,
  note,
  warnings,
  link,
  save,
  children,
}: {
  change: ChangeView;
  above: string;
  draft: Draft;
  title: string;
  source: SourceKey;
  count: number;
  added: string;
  note?: string;
  warnings?: ReactNode;
  link: { href: string; label: string } | null;
  save: Click;
  children: ReactNode;
}) {
  const { boxRef, pending, problem, click, leave, isOld, isReopened, setIsReopened, reopen, isBusy, isDraft, isOff } = draft;
  const { state, canUndo, isExpired } = change;
  const [status, tone]: [string, Tone] = isBusy ? statusOf({ ...change, state: pending && !isWorking(change) ? "applying" : state }) : canUndo && state === "applied" ? [`dodane: ${added}`, "ok"] : isDraft && state !== "failed" ? ["szkic", "gray"] : isOff && isOld && (state === "open" || state === "failed") ? ["niżej jest nowszy", "gray"] : state === "declined" ? ["nic nie dodane", "gray"] : statusOf(change);
  const reason = change.note && !above.includes(change.note) ? change.note : null;
  const text = reason ?? (isDraft ? note : undefined);

  return (
    <div ref={boxRef} role="group" aria-label={title} aria-busy={isBusy} tabIndex={-1} className={CARD_BOX}>
      <CardHead icon={SOURCE_ICONS[source]} color={SOURCES[source].color} title={title} tone={tone} status={status} />
      {children}
      <div className={CARD_FOOT}>
        {problem && (
          <p role="alert" className={cn(NOTE, "flex-[1_1_240px] text-[#7a271a]")}>
            {problem.message}
          </p>
        )}
        {!problem && warnings}
        {!problem && text && <p className={cn(NOTE, "flex-[1_1_240px] text-[#52525b]")}>{text}</p>}
        {state === "applied" && !problem && link && (
          <Link href={link.href} className={CARD_LINK}>
            {link.label}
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
            {(state !== "failed" || (isOld && isReopened)) && (
              <Button type="button" size="sm" variant="ghost" disabled={isBusy} onClick={() => (isReopened ? reopen(false) : void click("decline"))} className="text-[13.5px]">
                Nie teraz
              </Button>
            )}
            <Button type="button" size="sm" disabled={isBusy || count === 0} onClick={() => void click(save).then((isSaved) => isSaved && setIsReopened(false))} className="text-[13.5px]">
              {`Dodaj wybrane (${count})`}
            </Button>
          </>
        ) : canUndo ? (
          <Button type="button" size="sm" variant="outline" disabled={isBusy} onClick={() => void click("undo")} className="bg-white text-[13.5px]">
            Cofnij wszystko
          </Button>
        ) : isOff && !isExpired ? (
          <Button type="button" size="sm" variant="outline" disabled={isBusy} onClick={() => reopen(true)} className="bg-white text-[13.5px]">
            Wróć do szkicu
          </Button>
        ) : null}
      </div>
    </div>
  );
}

export const DraftWarning = ({ isBad = false, children }: { isBad?: boolean; children: string }) => <p className={cn(NOTE, "flex-[1_1_100%]", isBad ? "text-[#7a271a]" : "text-[#52525b]")}>{children}</p>;

export const DraftBars = ({ title, isOff, children }: { title: string; isOff: boolean; children: ReactNode }) => (
  <>
    <div className="kk-12 border-t border-border px-3.5 pt-2.5">{title}</div>
    <div className={cn("grid auto-cols-fr grid-flow-col gap-1.5 px-3.5 pt-2 pb-3", isOff && "opacity-60")}>{children}</div>
  </>
);

// added, fixed: shares of the highest bar, 0–1. onPress: the column is a button
export function DraftBar({ label, value, added, fixed = 0, isPressed, onPress }: { label: string; value: string; added: number; fixed?: number; isPressed?: boolean; onPress?: () => void }) {
  const column = "flex min-w-0 flex-col items-center gap-1 py-1.5 text-center text-xs leading-4 text-[#52525b]";
  const content = (
    <>
      <span aria-hidden="true" className="flex h-[46px] w-[22px] flex-col justify-end [&>i]:block [&>i]:transition-[height] [&>i]:duration-300 motion-reduce:[&>i]:transition-none">
        <i className="rounded-t-[3px] bg-brand" style={{ height: added * BAR_PX }} />
        <i className={cn("bg-[#d8dbd6]", added === 0 && "rounded-t-[3px]")} style={{ height: fixed * BAR_PX }} />
      </span>
      <span>{label}</span>
      <b className="font-mono font-medium text-[#18181b]">{value}</b>
    </>
  );
  if (!onPress) return <div className={column}>{content}</div>;
  return (
    <button
      type="button"
      aria-pressed={isPressed}
      onClick={onPress}
      className={cn(column, "cursor-pointer rounded-lg border border-border bg-transparent px-0.5 outline-none hover:bg-[#fafaf9] focus-visible:shadow-focus aria-pressed:border-brand aria-pressed:bg-[#eef4ef] aria-pressed:text-[#1d3527]")}
    >
      {content}
    </button>
  );
}

// options: how many there are to swap between
export function DraftRow({ draft, index, name, detail, meta, options, swapLabel, onSwap }: { draft: Draft; index: number; name: string; detail: string; meta: string; options: number; swapLabel: string; onSwap: () => void }) {
  const { picks, isDraft, isBusy, toggle } = draft;
  const isOn = !picks.off.includes(index);
  const canSwap = isDraft && isOn && options > 1;
  const struck = !isOn && "text-[#6b6b73] line-through";
  return (
    <li className="flex min-h-11 items-center gap-2.5 border-border py-[5px] pr-2 pl-3.5 [&+li]:border-t">
      <Checkbox
        aria-label={`${isOn ? "Pomiń" : "Dodaj"}: ${name}`}
        checked={isOn}
        disabled={!isDraft || isBusy}
        onCheckedChange={() => toggle(index)}
        className="size-[18px] border-[#a1a1aa] data-[state=checked]:border-brand data-[state=checked]:bg-brand"
      />
      <div className="min-w-0 flex-1">
        <b className={cn("block text-[13.5px] leading-[19px] font-medium break-words", struck)}>{name}</b>
        {detail && <small className={cn("block text-[12.5px] leading-[17px] break-words text-[#52525b]", struck)}>{detail}</small>}
      </div>
      <span className={cn("flex-none font-mono text-[12.5px] whitespace-nowrap text-[#1d3527]", struck)}>{meta}</span>
      {/* The place stays, so that the numbers keep their column */}
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        data-swap={index}
        aria-label={`${swapLabel}: ${name}`}
        title="Zamień"
        disabled={isBusy || !canSwap}
        onClick={onSwap}
        className={cn("text-[#52525b]", !canSwap && "invisible")}
      >
        <ArrowLeftRight size={14} aria-hidden="true" />
      </Button>
    </li>
  );
}
