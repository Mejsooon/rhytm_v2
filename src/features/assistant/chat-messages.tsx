"use client";

import { useEffect, useLayoutEffect, useRef } from "react";
import { Mic, Pencil } from "lucide-react";

import { Button } from "@/components/ui/button";
import { TooltipProvider } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { ACTIONS, AnswerMessage, Bubble, CopyAction, IconAction } from "./answer-message";
import { AnswerSteps } from "./answer-steps";
import type { ChangeView } from "./changes/change-store";
import { dayTitle, localDate, minutesText } from "./chat-texts";
import type { ChatClock } from "./conversation-groups";
import { repeatsChange } from "./repeats-change";
import { AgreementLine } from "./returns/agreement-line";
import { SOURCES } from "./sources";
import { answerProblem, type ChatConversation } from "./chat-core";
import type { AssistantChat } from "./use-assistant-chat";

// Closer to the bottom than this counts as being there
const BOTTOM_PX = 40;

// A newer draft replaces the older ones of its kind
const draftKind = ({ menu, plan }: ChangeView) => (menu ? "menu" : plan?.card.kind === "training" ? plan.card.sport : plan?.card.kind);
const isOldDraft = (change: ChangeView, changes: ChangeView[]) => draftKind(change) !== undefined && changes.findLast((c) => draftKind(c) === draftKind(change)) !== change;

// canAsk: no answer is running and the limit is not used up. onEdit also moves the focus. waiting: what the answer shows
// before its first step. canReturn: the assistant may come back to it. className: of the scrolled box, for the
// narrow bubble of "Zapytaj"
export function ChatMessages({
  conversation: { messages, changes, returns, memories },
  chat,
  clock,
  consented,
  canAsk,
  canReturn,
  onEdit,
  focusField,
  waiting,
  className,
}: {
  conversation: ChatConversation;
  chat: AssistantChat;
  clock: ChatClock;
  consented: boolean;
  canAsk: boolean;
  canReturn: boolean;
  onEdit: (messageId: string) => void;
  focusField: () => void;
  waiting?: string;
  className?: string;
}) {
  const { running, openId } = chat;
  const boxRef = useRef<HTMLDivElement>(null);
  const atBottom = useRef(true);
  const shownId = useRef(openId);
  const asking = running !== null && running.messageId === null && running.conversationId === openId;

  // New text moves the view only when the end is in sight; an own question and another conversation always do
  useLayoutEffect(() => {
    if (asking || shownId.current !== openId) atBottom.current = true;
    shownId.current = openId;
    const box = boxRef.current;
    if (box && atBottom.current) box.scrollTop = box.scrollHeight;
  }, [messages, changes, openId, asking]);
  // The field below grows and takes the place from the messages
  useEffect(() => {
    const box = boxRef.current;
    if (!box) return;
    const observer = new ResizeObserver(() => {
      if (atBottom.current) box.scrollTop = box.scrollHeight;
    });
    observer.observe(box);
    return () => observer.disconnect();
  }, []);

  return (
    <div
      ref={boxRef}
      // For scrolling with the keyboard
      tabIndex={0}
      role="region"
      aria-label="Wiadomości"
      onScroll={(e) => {
        const { scrollHeight, scrollTop, clientHeight } = e.currentTarget;
        atBottom.current = scrollHeight - scrollTop - clientHeight < BOTTOM_PX;
      }}
      className={cn("min-h-0 flex-1 overflow-auto px-7 pt-7 pb-5 outline-none focus-visible:shadow-[inset_0_0_0_2px_var(--brand)]", className)}
    >
      <TooltipProvider>
        <div className="mx-auto flex max-w-[720px] flex-col gap-[22px] text-sm leading-[22px]">
          {messages.map((message, i) => {
            const isNewDay = i === 0 || localDate(messages[i - 1].createdAt, clock.timezone) !== localDate(message.createdAt, clock.timezone);
            const problem = answerProblem(message);
            return (
              <div key={message.id} className="flex flex-col gap-[22px]">
                {isNewDay && <div className="self-center text-xs leading-5 text-muted-foreground">{dayTitle(message.createdAt, clock)}</div>}
                {message.role === "user" ? (
                  <div className="group/message flex flex-row-reverse items-center gap-2">
                    <div className="flex max-w-[80%] min-w-0 flex-col items-end gap-1.5">
                      {message.about && (
                        <span title={message.about.detail} className="inline-flex h-6 max-w-full min-w-0 items-center gap-1.5 rounded-[5px] bg-[#eef4ef] px-2 text-[12.5px] font-medium text-[#1d3527]">
                          <i aria-hidden="true" className="size-[7px] flex-none rounded-[2px]" style={{ background: SOURCES[message.about.module].color }} />
                          <b className="truncate font-medium">{message.about.label}</b>
                        </span>
                      )}
                      <Bubble>
                        {message.voice && (
                          <span className="mb-0.5 flex items-center gap-[5px] text-xs leading-[18px] text-[#52525b]">
                            <Mic size={12} aria-hidden="true" />
                            {`Głosówka · ${minutesText(message.voice)}`}
                          </span>
                        )}
                        {message.text}
                      </Bubble>
                    </div>
                    <div className={ACTIONS}>
                      <CopyAction text={message.text} say={chat.say} />
                      {consented && !repeatsChange(messages.slice(i), changes) && (
                        <IconAction label="Edytuj" disabled={!canAsk} onClick={() => onEdit(message.id)}>
                          <Pencil size={14} aria-hidden="true" />
                        </IconAction>
                      )}
                    </div>
                  </div>
                ) : problem ? (
                  <div className="flex flex-col gap-2">
                    {message.details?.steps && <AnswerSteps message={message} clock={clock} />}
                    <div
                      role="alert"
                      className={cn(
                        "flex items-center gap-3 rounded-lg border py-2.5 pr-2.5 pl-3.5 text-[13px] leading-[19px]",
                        message.status === "error" ? "border-[rgba(180,35,24,.2)] bg-[#fef6f5] text-[#7a271a]" : "border-border bg-[#fafaf9] text-[#52525b]",
                      )}
                    >
                      <p className="m-0 flex-1">{problem}</p>
                      {consented && i === messages.length - 1 && (
                        <Button type="button" variant="outline" size="sm" disabled={!canAsk} onClick={() => {
                            chat.retry();
                            focusField();
                          }} className="text-[13.5px] text-foreground">
                          Spróbuj ponownie
                        </Button>
                      )}
                    </div>
                  </div>
                ) : (
                  <AnswerMessage message={message} cards={changes.filter((c) => c.messageId === message.id)} isOldDraft={changes.some((c) => c.messageId === message.id && isOldDraft(c, changes))} returns={returns.filter((r) => r.messageId === message.id)} memories={memories.filter((m) => m.messageId === message.id)} canReturn={canReturn} chat={chat} clock={clock} isLast={i === messages.length - 1} waiting={waiting} onAgain={
                      consented && canAsk
                        ? () => {
                            chat.again();
                            focusField();
                          }
                        : null
                    }
                    onAnswer={
                      consented && canAsk
                        ? (text) => {
                            chat.send(text);
                            focusField();
                          }
                        : null
                    }
                  />
                )}
                {returns.map((r) => r.messageId === message.id && r.kind === "agreement" && <AgreementLine key={r.id} text={r.text} />)}
              </div>
            );
          })}
        </div>
      </TooltipProvider>
    </div>
  );
}
