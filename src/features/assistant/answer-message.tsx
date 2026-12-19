"use client";

import { useEffect, useState, type ComponentProps, type ReactNode } from "react";
import Link from "next/link";
import { Check, ChevronRight, Copy, Database, Layers, RotateCw, ThumbsDown, ThumbsUp } from "lucide-react";
import { toast } from "sonner";

import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { plPlural } from "@/features/sport/model";
import { cn } from "@/lib/utils";
import { answerParagraphs } from "./answer-parts";
import { CARD_LINK, ChangeCard, textOver } from "./change-card";
import type { ChangeView } from "./changes/change-store";
import { localDate } from "./chat-texts";
import type { ChatClock } from "./conversation-groups";
import { plainAnswer } from "./plain-answer";
import { repeatsChange } from "./repeats-change";
import { SOURCES, sourceLabel } from "./sources";
import type { AssistantChat, ChatMessage } from "./use-assistant-chat";

// Inside a .group/message
export const ACTIONS = "flex gap-0.5 opacity-0 transition-opacity group-focus-within/message:opacity-100 group-hover/message:opacity-100";

// Of the user
export const Bubble = ({ children }: { children: ReactNode }) => <div className="max-w-[80%] min-w-0 rounded-xl bg-[#f4f4f2] px-3.5 py-2 break-words whitespace-pre-wrap">{children}</div>;

export function IconAction({ label, className, ...props }: { label: string } & ComponentProps<"button">) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className={cn(
        "grid size-7 flex-none cursor-pointer place-items-center rounded-md border-0 bg-transparent p-0 text-muted-foreground outline-none hover:bg-black/5 hover:text-foreground focus-visible:shadow-focus disabled:cursor-default disabled:opacity-45 aria-pressed:bg-[#eef4ef] aria-pressed:text-brand-foreground aria-pressed:[&>svg]:fill-brand/25",
        className,
      )}
      {...props}
    />
  );
}

export function CopyAction({ text, say }: { text: string; say: (text: string) => void }) {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 2500);
    return () => clearTimeout(timer);
  }, [copied]);
  return (
    <IconAction
      label={copied ? "Skopiowano" : "Kopiuj"}
      className={copied ? "bg-[#eef4ef] text-brand-foreground" : undefined}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setCopied(true);
          say("Skopiowano");
        } catch {
          toast.error("Nie udało się skopiować.");
        }
      }}
    >
      {copied ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}
    </IconAction>
  );
}

// A click must not close the tooltip
const keepOpen = (e: { preventDefault: () => void }) => e.preventDefault();

function Citation({ source, facts }: { source: string; facts: string[] }) {
  return (
    <Tooltip>
      <TooltipTrigger
        type="button"
        onPointerDown={keepOpen}
        onClick={keepOpen}
        className="mr-0.5 ml-1.5 inline-flex h-5 cursor-default items-center rounded-[5px] border-0 bg-[#f0f0ee] px-1.5 align-[1px] text-[11.5px] leading-5 font-medium text-[#3f3f46] outline-none hover:bg-[#e7e7e4] focus-visible:bg-[#e7e7e4] focus-visible:shadow-focus"
      >
        {source}
      </TooltipTrigger>
      <TooltipContent
        align="start"
        sideOffset={6}
        // The svg is the arrow, which the mockup does not have
        className="w-60 rounded-lg border border-border bg-white px-3 py-2.5 text-[12.5px] leading-[18px] wrap-anywhere text-wrap text-[#3f3f46] shadow-[0_10px_15px_-3px_rgba(0,0,0,.1)] motion-reduce:animate-none [&_svg]:hidden!"
      >
        <b className="block font-medium text-foreground">{source}</b>
        {facts.map((fact) => (
          <p key={fact} className="m-0 mt-0.5">
            {fact}
          </p>
        ))}
      </TooltipContent>
    </Tooltip>
  );
}

function UsedSources({ message, clock }: { message: ChatMessage; clock: ChatClock }) {
  const [open, setOpen] = useState(false);
  const counts = message.details?.counts ?? [];
  if (counts.length === 0) return null;
  const date = localDate(message.createdAt, clock.timezone);
  return (
    <div className="flex flex-col">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className="-ml-1 inline-flex h-[26px] cursor-pointer items-center gap-1.5 self-start rounded-md border-0 bg-transparent pr-1.5 pl-1 text-[12.5px] text-muted-foreground outline-none hover:bg-black/[.04] hover:text-foreground focus-visible:shadow-focus"
      >
        <Database size={13} aria-hidden="true" />
        {`Użyto ${counts.length} ${counts.length === 1 ? "źródła" : "źródeł"} danych`}
        <ChevronRight size={13} aria-hidden="true" className={cn("transition-transform duration-[260ms] ease-[cubic-bezier(.4,0,.2,1)]", open && "rotate-90")} />
      </button>
      {/* The row grows from 0 to the full height; hidden also for the keyboard and screen readers */}
      <div
        className={cn(
          "grid transition-[grid-template-rows,opacity,visibility] duration-[260ms] ease-[cubic-bezier(.4,0,.2,1)]",
          open ? "visible grid-rows-[1fr] opacity-100" : "invisible grid-rows-[0fr] opacity-0",
        )}
      >
        <div className="min-h-0 overflow-hidden">
          <ul className="m-0 flex list-none flex-col gap-0.5 pt-1 pr-0 pb-0 pl-[22px]">
            {counts.map(([source, count]) => (
              <li key={source} className="flex items-center gap-2 text-[12.5px] leading-5 text-[#3f3f46]">
                <i aria-hidden="true" className="size-[7px] rounded-[2px]" style={{ background: SOURCES[source].color }} />
                {sourceLabel(source, date, message.deep)}
                <span className="text-muted-foreground">{count}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}

// cards: the card of this answer, and after a choice also the change that the option made
export function AnswerMessage({ message, cards: [change, made] = [], chat, clock, isLast, onAgain }: { message: ChatMessage; cards?: ChangeView[]; chat: AssistantChat; clock: ChatClock; isLast: boolean; onAgain: (() => void) | null }) {
  const { id, details, rating, deep } = message;
  const text = textOver(message.text, change);
  const picked = change?.card.type === "choice" && change.chosen !== null ? change.card.options[change.chosen] : undefined;
  const unverified = details?.unverified ?? [];
  const finished = message.status === "done";
  const sourceCount = details?.counts.length ?? 0;
  const answer = (
    <div className="group/message relative flex flex-col gap-2">
      {deep && finished && (
        <span className="inline-flex items-center gap-1.5 text-[12.5px] leading-[18px] font-medium text-brand-foreground">
          <Layers size={13} aria-hidden="true" />
          {["Głęboka analiza", details?.period, sourceCount > 0 && plPlural(sourceCount, "źródło", "źródła", "źródeł")].filter(Boolean).join(" · ")}
        </span>
      )}
      <div className="flex flex-col gap-[18px]">
        {answerParagraphs(text, details?.citations ?? {}).map((parts, i) => (
          <p key={i} className="m-0 break-words whitespace-pre-line">
            {parts.map((part, j) => (typeof part === "string" ? part : <Citation key={j} {...part} />))}
          </p>
        ))}
      </div>
      {finished && (
        <>
          {unverified.length > 0 && (
            <p className="m-0 text-[12.5px] leading-[18px] text-muted-foreground">
              {`${unverified.length === 1 ? "Tej liczby" : "Tych liczb"} nie ma w Twoich danych: ${unverified.join(", ")}.`}
            </p>
          )}
          {change && <ChangeCard change={change} above={text} chat={chat} clock={clock} />}
          {details?.link && (
            <Link href={details.link.href} className={CARD_LINK}>
              {details.link.label}
            </Link>
          )}
          <UsedSources message={message} clock={clock} />
          <div className={cn(ACTIONS, "-ml-1.5", isLast && !picked ? "opacity-100" : "absolute top-full left-0 mt-0.5")}>
            <CopyAction text={plainAnswer(text)} say={chat.say} />
            <IconAction label="Dobra odpowiedź" aria-pressed={rating === "up"} onClick={() => void chat.rate(id, rating === "up" ? null : "up")}>
              <ThumbsUp size={14} aria-hidden="true" />
            </IconAction>
            <IconAction label="Słaba odpowiedź" aria-pressed={rating === "down"} onClick={() => void chat.rate(id, rating === "down" ? null : "down")}>
              <ThumbsDown size={14} aria-hidden="true" />
            </IconAction>
            {isLast && onAgain && !repeatsChange([message], change && [change]) && (
              <IconAction label="Odpowiedz jeszcze raz" onClick={onAgain}>
                <RotateCw size={14} aria-hidden="true" />
              </IconAction>
            )}
          </div>
        </>
      )}
    </div>
  );

  if (!picked) return answer;
  return (
    <>
      {answer}
      <div className="flex flex-row-reverse">
        <Bubble>{picked.label}</Bubble>
      </div>
      <div className="flex flex-col gap-2">
        <p className="m-0 break-words">{picked.text}</p>
        {made && <ChangeCard change={made} above={picked.text} chat={chat} clock={clock} />}
      </div>
    </>
  );
}
