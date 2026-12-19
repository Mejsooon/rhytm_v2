"use client";

import { Button } from "@/components/ui/button";
import { plainAnswer } from "./plain-answer";
import { answerProblem, type AssistantChat } from "./use-assistant-chat";

export function ChatMessages({ chat, consented }: { chat: AssistantChat; consented: boolean }) {
  const { conversation, running, openId } = chat;
  if (!conversation) return null;
  return (
    <div className="min-h-0 flex-1 overflow-auto px-7 pt-7 pb-5">
      <div className="mx-auto flex max-w-[720px] flex-col gap-[22px] text-sm leading-[22px]">
        {conversation.messages.map((message) => {
          const problem = answerProblem(message);
          if (problem) {
            return (
              <div key={message.id} role="alert" className="flex items-center gap-3 rounded-lg border border-border bg-[#fafaf9] py-2.5 pr-2.5 pl-3.5 text-[13px] text-[#52525b]">
                <p className="m-0 flex-1">{problem}</p>
                {consented && (
                  <Button type="button" variant="outline" size="sm" disabled={running !== null} onClick={() => chat.again({ deep: message.deep })}>
                    Spróbuj ponownie
                  </Button>
                )}
              </div>
            );
          }
          if (message.role === "user") {
            return (
              <p key={message.id} className="m-0 max-w-[80%] self-end rounded-xl bg-[#f4f4f2] px-3.5 py-2 whitespace-pre-wrap">
                {message.text}
              </p>
            );
          }
          return (
            <p key={message.id} className="m-0 whitespace-pre-wrap">
              {plainAnswer(message.text)}
            </p>
          );
        })}
        {running && running.conversationId === openId && (
          <span role="status" className="text-muted-foreground">
            Czytam…
          </span>
        )}
      </div>
    </div>
  );
}
