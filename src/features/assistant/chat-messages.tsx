"use client";

import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { Pencil } from "lucide-react";

import { Button } from "@/components/ui/button";
import { TooltipProvider } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { ACTIONS, AnswerMessage, Bubble, CopyAction, IconAction } from "./answer-message";
import { dayTitle, localDate, readingText } from "./chat-texts";
import type { ChatClock } from "./conversation-groups";
import { repeatsChange } from "./repeats-change";
import type { SourceKey } from "./sources";
import { answerProblem, type AssistantChat, type ChatConversation } from "./use-assistant-chat";

// Closer to the bottom than this counts as being there
const BOTTOM_PX = 40;

// canAsk: no answer is running and the limit is not used up. onEdit also moves the focus.
export function ChatMessages({
  conversation: { messages, sources, changes },
  chat,
  clock,
  consented,
  canAsk,
  allowedSources,
  onEdit,
  focusField,
}: {
  conversation: ChatConversation;
  chat: AssistantChat;
  clock: ChatClock;
  consented: boolean;
  canAsk: boolean;
  // What the assistant may read now
  allowedSources: SourceKey[];
  onEdit: (messageId: string) => void;
  focusField: () => void;
}) {
  const { running, openId } = chat;
  const boxRef = useRef<HTMLDivElement>(null);
  const atBottom = useRef(true);
  const cards = useMemo(() => Map.groupBy(changes, (c) => c.messageId), [changes]);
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
      className="min-h-0 flex-1 overflow-auto px-7 pt-7 pb-5 outline-none focus-visible:shadow-[inset_0_0_0_2px_var(--brand)]"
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
                    <Bubble>{message.text}</Bubble>
                    <div className={ACTIONS}>
                      <CopyAction text={message.text} say={chat.say} />
                      {consented && !repeatsChange(messages.slice(i)) && (
                        <IconAction label="Edytuj" disabled={!canAsk} onClick={() => onEdit(message.id)}>
                          <Pencil size={14} aria-hidden="true" />
                        </IconAction>
                      )}
                    </div>
                  </div>
                ) : problem ? (
                  <div
                    role="alert"
                    className={cn(
                      "flex items-center gap-3 rounded-lg border py-2.5 pr-2.5 pl-3.5 text-[13px] leading-[19px]",
                      message.status === "error" ? "border-[rgba(180,35,24,.2)] bg-[#fef6f5] text-[#7a271a]" : "border-border bg-[#fafaf9] text-[#52525b]",
                    )}
                  >
                    <p className="m-0 flex-1">{problem}</p>
                    {consented && (
                      <Button type="button" variant="outline" size="sm" disabled={!canAsk} onClick={() => {
                          chat.retry();
                          focusField();
                        }} className="text-[13.5px] text-foreground">
                        Spróbuj ponownie
                      </Button>
                    )}
                  </div>
                ) : message.text ? (
                  <AnswerMessage message={message} cards={cards.get(message.id)} chat={chat} clock={clock} isLast={i === messages.length - 1} onAgain={
                      consented && canAsk
                        ? () => {
                            chat.again();
                            focusField();
                          }
                        : null
                    }
                  />
                ) : (
                  <span
                    role="status"
                    className="animate-[assistant-reading_1.6s_linear_infinite] self-start bg-[linear-gradient(90deg,#a1a1aa_0%,#a1a1aa_40%,#18181b_50%,#a1a1aa_60%,#a1a1aa_100%)] bg-[length:200%_100%] bg-clip-text text-transparent motion-reduce:animate-none motion-reduce:bg-none motion-reduce:text-muted-foreground"
                  >
                    {readingText(sources.filter((key) => allowedSources.includes(key)), message.deep)}
                  </span>
                )}
              </div>
            );
          })}
        </div>
      </TooltipProvider>
    </div>
  );
}
