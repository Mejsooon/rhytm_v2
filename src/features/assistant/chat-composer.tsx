"use client";

import type { Ref } from "react";
import { ArrowUp, Square } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { MAX_QUESTION_CHARS } from "./instructions";
import type { AssistantChat } from "./use-assistant-chat";

export function ChatComposer({ chat, fieldRef, autoFocus }: { chat: AssistantChat; fieldRef: Ref<HTMLTextAreaElement>; autoFocus: boolean }) {
  const { draft, running, openId } = chat;
  return (
    <div className="px-7 pt-1 pb-[18px]">
      <div className="mx-auto flex max-w-[720px] flex-col gap-2">
        <div className="flex items-end gap-2 rounded-xl border border-input bg-white p-2 shadow-[0_1px_2px_rgba(0,0,0,.05)]">
          <Textarea
            ref={fieldRef}
            autoFocus={autoFocus}
            aria-label="Wiadomość"
            placeholder={openId ? "Odpowiedz albo dopytaj" : "Napisz, o czym chcesz pomyśleć"}
            maxLength={MAX_QUESTION_CHARS}
            value={draft.text}
            onChange={(e) => chat.setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key !== "Enter" || e.shiftKey || e.nativeEvent.isComposing) return;
              e.preventDefault();
              chat.send();
            }}
            className="max-h-[180px] min-h-[52px] resize-none border-0 px-1.5 py-1 shadow-none focus-visible:ring-0"
          />
          {running && running.conversationId === openId ? (
            <Button type="button" size="icon-sm" aria-label="Zatrzymaj odpowiedź" title="Zatrzymaj" onClick={chat.stop} className="rounded-full">
              <Square aria-hidden="true" className="size-3 fill-current" />
            </Button>
          ) : (
            <Button type="button" size="icon-sm" aria-label="Wyślij" disabled={!draft.text.trim() || running !== null || (openId !== null && !chat.conversation)} onClick={() => chat.send()} className="rounded-full">
              <ArrowUp aria-hidden="true" />
            </Button>
          )}
        </div>
        <span className="text-center text-xs text-muted-foreground">Asystent może się mylić. Sprawdzaj liczby, zanim coś zmienisz.</span>
      </div>
    </div>
  );
}
