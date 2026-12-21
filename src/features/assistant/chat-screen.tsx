"use client";

import { createContext, useContext, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { MessageCircleQuestionMark, Settings, Trash2 } from "lucide-react";

import { ConfirmDialog } from "@/components/controls";
import { ModuleHeader } from "@/components/shell/module-header";
import { Button } from "@/components/ui/button";
import { hasConsent, isOutdated } from "./access";
import { IconAction } from "./answer-message";
import { ChatComposer } from "./chat-composer";
import { ChatMessages } from "./chat-messages";
import { ConversationList } from "./conversation-list";
import { FirstRun } from "./first-run";
import { limitReached } from "./limits";
import type { ChatData } from "./load-chat";
import type { Conversation } from "./load-conversations";
import { returnDayOf } from "./returns/return-dates";
import { ReturnFlag } from "./returns/return-flag";
import { ASSISTANT_SETTINGS_HREF } from "./settings-href";
import { currentText } from "./step-lines";
import { useAssistantChat, type AssistantChat } from "./use-assistant-chat";

const ReceiveContext = createContext<((conversation: Conversation) => void) | null>(null);

// What /rozmowy/<id> renders. The chat itself is in the layout, so it stays mounted when a new conversation gets its
// address in the middle of an answer.
export function LoadedConversation({ conversation }: { conversation: Conversation }) {
  const receive = useContext(ReceiveContext);
  useLayoutEffect(() => receive?.(conversation), [receive, conversation]);
  return null;
}

// In place of the messages
function NoMessages({ chat }: { chat: AssistantChat }) {
  if (chat.openId) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-3 text-sm text-muted-foreground">
        {chat.loadFailed ? (
          <>
            <p role="alert" className="m-0">
              Nie udało się wczytać rozmowy.
            </p>
            <Button type="button" variant="outline" size="sm" onClick={chat.reload}>
              Spróbuj ponownie
            </Button>
          </>
        ) : (
          <p role="status" className="m-0">
            Wczytuję rozmowę…
          </p>
        )}
      </div>
    );
  }
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-2 p-6 text-center">
      <span aria-hidden="true" className="mb-1 grid size-10 place-items-center rounded-[10px] border border-border bg-white text-[#3f3f46] shadow-[0_1px_2px_rgba(0,0,0,.05)]">
        <MessageCircleQuestionMark size={17} />
      </span>
      <h2 className="m-0 font-[family-name:var(--font-dm-sans)] text-base leading-6 font-medium">O czym chcesz pomyśleć?</h2>
      <p className="m-0 max-w-[420px] text-sm leading-5 text-muted-foreground">Asystent sam dobiera dane do pytania, tylko z tego, na co pozwalasz w Ustawieniach. Najpierw dopyta, potem coś zauważy.</p>
    </div>
  );
}

export function ChatScreen({ data, children }: { data: ChatData; children: ReactNode }) {
  const { access, clock } = data;
  const chat = useAssistantChat({ ...data, today: clock.today, allowed: access.sources });
  const { openId, conversation } = chat;
  const consented = hasConsent(access);
  const fieldRef = useRef<HTMLTextAreaElement>(null);
  const newRef = useRef<HTMLButtonElement>(null);
  // A field that is off or missing cannot take the focus
  const focusField = () => (fieldRef.current && !fieldRef.current.disabled ? fieldRef : newRef).current?.focus();
  const [started, setStarted] = useState(false);
  // Nothing under the messages may take the place of a dictation
  const [voiceOpen, setVoiceOpen] = useState(false);
  // The open conversation in which the consent form was asked for
  const [consentFor, setConsentFor] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  // Next keeps the left screen in <Activity>, and a question about deleting must not wait there
  useLayoutEffect(() => () => setDeletingId(null), []);
  // For example the browser's Back with the dialog open: it must not ask about one conversation and delete another
  if (deletingId !== null && deletingId !== openId) setDeletingId(null);
  // The question that is being answered may be the last one, so the notice waits for its end
  const limited = chat.running ? null : limitReached(access.plan, chat.usage);
  const title = conversation?.title ?? chat.entries.find((e) => e.id === openId)?.title ?? (openId ? "Rozmowa" : "Nowa rozmowa");

  // What is going on, for screen readers: once for every line, and nothing more when the text begins
  const working = conversation?.messages.at(-1);
  const step = working?.status === "pending" ? currentText(working.steps) : "";

  return (
    <div className="flex h-dvh min-h-0 flex-col bg-white">
      <span role="status" className="sr-only">
        {chat.announcement || step}
      </span>
      <ModuleHeader
        title="Rozmowy"
        webAction={
          <Button asChild variant="outline">
            <Link href={ASSISTANT_SETTINGS_HREF}>
              <Settings aria-hidden="true" />
              Ustawienia asystenta
            </Link>
          </Button>
        }
      />
      <div className="grid min-h-0 flex-1 grid-cols-[272px_minmax(0,1fr)]">
        <ConversationList
          entries={chat.entries}
          openId={openId}
          clock={clock}
          showReturns={access.returnsOn}
          newRef={newRef}
          onOpen={chat.open}
          onNew={() => {
            chat.openNew();
            focusField();
          }}
        />
        <section aria-label={title} className="flex min-h-0 flex-col">
          {!consented && (!openId || consentFor === openId) ? (
            <FirstRun
              accountModules={access.accountModules}
              isRenewed={isOutdated(access)}
              addressForm={access.addressForm}
              onStarted={() => setStarted(true)}
            />
          ) : (
            <>
              {(openId || conversation) && (
                <div className="flex min-h-14 items-center gap-2 border-b border-border py-2 pr-4 pl-7">
                  <h2 className="m-0 min-w-0 flex-1 truncate font-[family-name:var(--font-dm-sans)] text-[15px] leading-[22px] font-semibold">{title}</h2>
                  {openId && conversation && access.returnsOn && (
                    <ReturnFlag key={openId} day={returnDayOf(conversation.returns, clock.today)} today={clock.today} onPick={(date) => void chat.setReturn(date)} onDrop={() => void chat.dropReturn()} />
                  )}
                  {openId && conversation && (
                    <IconAction label="Usuń rozmowę" aria-haspopup="dialog" className="size-[30px]" onClick={() => setDeletingId(openId)}>
                      <Trash2 size={15} aria-hidden="true" />
                    </IconAction>
                  )}
                </div>
              )}
              {conversation ? (
                <ChatMessages
                  conversation={conversation}
                  chat={chat}
                  clock={clock}
                  consented={consented}
                  canAsk={!chat.running && !limited && !voiceOpen}
                  canReturn={access.returnsOn}
                  onEdit={(id) => {
                    chat.edit(id);
                    focusField();
                  }}
                  focusField={focusField}
                />
              ) : (
                <NoMessages chat={chat} />
              )}
              {consented ? (
                <ChatComposer chat={chat} access={access} clock={clock} limited={limited} voiceOn={data.voiceOn} onVoiceOpen={setVoiceOpen} fieldRef={fieldRef} autoFocus={started} />
              ) : (
                // Old conversations can still be read, and a typed question waits in the draft
                <div className="px-7 pt-1 pb-[18px]">
                  <div className="mx-auto flex max-w-[720px] items-center gap-3 rounded-[10px] border border-border bg-[#fafaf9] py-3 pr-3 pl-4">
                    <p className="m-0 flex-1 text-[13px] leading-[18px] text-[#52525b]">{isOutdated(access) ? "Zgoda ma nową treść. Żeby pytać dalej, wybierz jeszcze raz, co asystent może czytać." : "Żeby pytać dalej, wybierz, co asystent może czytać."}</p>
                    <Button type="button" size="sm" onClick={() => setConsentFor(openId)}>
                      Wybierz
                    </Button>
                  </div>
                </div>
              )}
            </>
          )}
        </section>
      </div>
      <ConfirmDialog
        open={deletingId !== null}
        onOpenChange={() => setDeletingId(null)}
        title="Usunąć rozmowę na zawsze?"
        description={`„${title}” zniknie razem z ustaleniami i nie trafi do Kosza. Tego nie da się cofnąć. Zapamiętane rzeczy zostają w Ustawieniach.`}
        confirmLabel="Usuń rozmowę"
        onConfirm={() => {
          if (deletingId) void chat.remove(deletingId);
          setDeletingId(null);
          // After the dialog has given the focus back to its button, which is gone by then
          setTimeout(focusField);
        }}
      />
      <ReceiveContext value={chat.receive}>{children}</ReceiveContext>
    </div>
  );
}
