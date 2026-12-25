"use client";

import { useEffect, useLayoutEffect, useRef, useState, type ComponentProps, type ReactNode } from "react";
import Link from "next/link";
import { Check, Copy, RotateCw, ThumbsDown, ThumbsUp } from "lucide-react";
import { toast } from "sonner";

import { cn } from "@/lib/utils";
import { AnswerBody, AnswerSources } from "./answer-body";
import { AnswerSteps, LiveSteps } from "./answer-steps";
import { AskOptions } from "./ask-options";
import { ChangeCard } from "./change-card";
import { textOver } from "./changes/card-texts";
import type { ChangeView } from "./changes/change-store";
import type { ChatClock } from "./conversation-groups";
import { CARD_LINK } from "./draft-card";
import { MemoryRow } from "./memory/memory-row";
import { plainAnswer } from "./plain-answer";
import { repeatsChange } from "./repeats-change";
import { NeedCard } from "./returns/need-card";
import type { ChatConversation, ChatMessage } from "./chat-core";
import type { AssistantChat } from "./use-assistant-chat";
import { citedPages } from "./web-source";

// Inside a .group/message
export const ACTIONS = "flex gap-0.5 opacity-0 transition-opacity group-focus-within/message:opacity-100 group-hover/message:opacity-100";

// Of the user
export const Bubble = ({ children }: { children: ReactNode }) => <div className="max-w-full min-w-0 rounded-xl bg-[#f4f4f2] px-3.5 py-2 break-words whitespace-pre-wrap">{children}</div>;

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

// cards: the card of this answer, and after a choice also the change that the option made. returns, memories: made by
// this answer. canReturn: the assistant may come back to a conversation
export function AnswerMessage({ message, cards: [change, made] = [], returns, memories, canReturn, chat, clock, isLast, isOldDraft, onAgain, onAnswer, waiting }: Pick<ChatConversation, "returns" | "memories"> & { canReturn: boolean; isOldDraft?: boolean; waiting?: string; message: ChatMessage; cards?: ChangeView[]; chat: AssistantChat; clock: ChatClock; isLast: boolean; onAgain: (() => void) | null; onAnswer: ((text: string) => void) | null }) {
  const { id, details, rating } = message;
  const text = textOver(message.text, change);
  const picked = change?.card.type === "choice" && change.chosen !== null ? change.card.options[change.chosen] : undefined;
  const unverified = details?.unverified ?? [];
  const cited = citedPages(text, details?.citations ?? {});
  const pages = cited.length > 0 ? cited : (details?.pages ?? []);
  const finished = message.status === "done";
  const isWorking = !finished && !message.text;
  const boxRef = useRef<HTMLDivElement>(null);
  const workHeight = useRef(0);
  // The first words take the place of the steps. The box keeps its height until the next question, which moves the page
  // anyway, so an answer shorter than its steps does not pull the conversation down.
  useLayoutEffect(() => {
    const box = boxRef.current;
    if (!box) return;
    if (isWorking) workHeight.current = box.offsetHeight;
    box.style.minHeight = isWorking || !isLast ? "" : `${workHeight.current}px`;
  }, [isWorking, isLast, message.steps]);
  const answer = (
    <div ref={boxRef} className="group/message relative flex flex-col gap-2">
      <div className="relative flex flex-col gap-2">
        {!finished && <LiveSteps message={message} waiting={waiting} />}
        {!isWorking && (
          // After the steps have faded out
          <div className={cn("flex min-w-0 flex-col gap-2", message.steps && "animate-[assistant-appear_.2s_ease-out_.15s_both] motion-reduce:animate-none")}>
            {/* While it writes the live steps stay above the text; the finished row goes under it, as in the mockup */}
            {!finished && <AnswerSteps message={message} clock={clock} />}
            <AnswerBody text={text} citations={details?.citations ?? {}} open={!finished} />
          </div>
        )}
      </div>
      {/* The place of the buttons that come with the end */}
      {!finished && !isWorking && <div aria-hidden="true" className="h-7" />}
      {finished && (
        <>
          {pages.length > 0 && <AnswerSources pages={pages} cited={cited.length > 0} />}
          {unverified.length > 0 && (
            <p className="m-0 text-[12.5px] leading-[18px] text-muted-foreground">
              {`${unverified.length === 1 ? "Tej liczby" : "Tych liczb"} nie ma w Twoich danych${pages.length > 0 ? " ani we wskazanym źródle" : ""}: ${unverified.join(", ")}.`}
            </p>
          )}
          {change && <ChangeCard change={change} above={text} chat={chat} clock={clock} isOld={isOldDraft} />}
          {details?.ask && isLast && onAnswer && <AskOptions question={details.ask} onAnswer={onAnswer} />}
          {details?.need && <NeedCard need={details.need} state={returns.findLast((r) => r.kind === "data")?.state} onWait={canReturn ? () => void chat.waitForData(id) : null} />}
          {details?.link && (
            <Link href={details.link.href} className={CARD_LINK}>
              {details.link.label}
            </Link>
          )}
          <AnswerSteps message={message} clock={clock} />
          {memories.map((memory) => (
            <MemoryRow key={memory.id} memory={memory} onForget={() => void chat.forgetMemory(memory.id)} />
          ))}
          <div className={cn(ACTIONS, "-ml-1.5", isLast && !picked ? "opacity-100" : "absolute top-full left-0 mt-0.5")}>
            <CopyAction text={[plainAnswer(text), ...(pages.length > 0 ? [`${cited.length > 0 ? "Źródła" : "Znalezione strony"}:\n${pages.map((p) => `${p.title}, ${p.url}`).join("\n")}`] : [])].join("\n\n")} say={chat.say} />
            <IconAction label="Dobra odpowiedź" aria-pressed={rating === "up"} onClick={() => void chat.rate(id, rating === "up" ? null : "up")}>
              <ThumbsUp size={14} aria-hidden="true" />
            </IconAction>
            <IconAction label="Słaba odpowiedź" aria-pressed={rating === "down"} onClick={() => void chat.rate(id, rating === "down" ? null : "down")}>
              <ThumbsDown size={14} aria-hidden="true" />
            </IconAction>
            {isLast && onAgain && !details?.self && !repeatsChange([message], change && [change]) && (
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
        <div className="flex max-w-[80%] min-w-0">
          <Bubble>{picked.label}</Bubble>
        </div>
      </div>
      <div className="flex flex-col gap-2">
        <p className="m-0 break-words">{picked.text}</p>
        {made && <ChangeCard change={made} above={picked.text} chat={chat} clock={clock} />}
      </div>
    </>
  );
}
