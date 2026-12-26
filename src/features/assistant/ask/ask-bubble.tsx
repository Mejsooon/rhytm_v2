"use client";

import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowUp, ExternalLink, Mic, X } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import type { Plan } from "@/features/plan/limits";
import { APP_NAME } from "@/lib/brand";
import { cn } from "@/lib/utils";
import { ChatMessages } from "../chat-messages";
import { fromDay } from "../chat-texts";
import type { ChatClock } from "../conversation-groups";
import { MAX_QUESTION_CHARS } from "../instructions";
import { ASSISTANT_LIMITS, COST_LIMITS, limitReached } from "../limits";
import type { AssistantUsage, ConversationSummary } from "../load-conversations";
import type { AskAbout } from "../store-question";
import { useAssistantChat } from "../use-assistant-chat";
import { useDictation } from "../voice/use-dictation";
import { VoiceBar, VoiceError } from "../voice/voice-bar";
import type { PlaceKind } from "./pick-place";
import { suggestionsFor } from "./suggestions";

export type Box = { x: number; y: number; w: number; h: number };
// What GET /api/rozmowy gives
export type AskData = { conversations: ConversationSummary[]; usage: AssistantUsage; access: { plan: Plan; consented: boolean; returnsOn: boolean }; clock: ChatClock; voiceOn: boolean };
// pin: the outline, null when the place is off the screen. anchor: where the bubble stands
export type Opened = { el: Element; kind: PlaceKind; about: AskAbout; key: string; pin: Box | null; anchor: Box };

const WIDTH = 384;
// As in the mockup: the bubble at its usual height decides between above and below
const HEIGHT = 440;
const MARGIN = 16;
const MAX_HEIGHT = 560;

// Beside the place: on the right, on the left when there is no room, and under a row. It grows down to the screen's
// edge and no further, so the field stays on the screen
export function bubbleAt({ x: left, y: top, w, h }: Box, below: boolean) {
  const [screenW, screenH] = [window.innerWidth, window.innerHeight];
  let x = left + w + 12;
  let y = top;
  if (x + WIDTH > screenW - MARGIN) x = left - WIDTH - 12;
  if (x < MARGIN || below) {
    x = Math.min(Math.max(MARGIN, left + w - WIDTH - 24), screenW - WIDTH - MARGIN);
    y = top + h + 10;
  }
  if (y + HEIGHT > screenH - MARGIN) y = Math.max(MARGIN, below ? top - HEIGHT - 10 : screenH - HEIGHT - MARGIN);
  const shownTop = Math.round(Math.max(MARGIN, y));
  return { left: Math.round(x), top: shownTop, maxHeight: Math.min(MAX_HEIGHT, screenH - shownTop - MARGIN) };
}

const ICON = "grid size-7 flex-none cursor-pointer place-items-center rounded-md border-0 bg-transparent p-0 text-[#6b6b73] outline-none hover:bg-black/5 hover:text-foreground focus-visible:shadow-focus";

export function AskBubble({ opened, conversationId, onClose, children }: { opened: Opened; conversationId: string | null; onClose: () => void; children: ReactNode }) {
  const { label, detail } = opened.about;
  const href = conversationId ? `/rozmowy/${conversationId}` : "/rozmowy";
  return (
    <div
      role="dialog"
      aria-label={`Pytanie o: ${label}`}
      data-ask-ui=""
      style={bubbleAt(opened.anchor, opened.kind === "row")}
      className="fixed z-[72] flex w-[384px] animate-[ask-bubble-in_.22s_cubic-bezier(.16,1,.3,1)_both] flex-col rounded-xl border border-border bg-white shadow-[0_1px_2px_rgba(0,0,0,.05),0_24px_48px_-16px_rgba(16,24,40,.28)] motion-reduce:animate-none"
    >
      <div className="flex items-center gap-2 border-b border-border py-2.5 pr-2 pl-3.5">
        <span title={detail} className="inline-flex h-6 min-w-0 items-center gap-1.5 rounded-[5px] bg-[#eef4ef] px-2 text-[12.5px] font-medium text-[#1d3527]">
          <i aria-hidden="true" className="size-[7px] flex-none rounded-[2px] bg-brand" />
          <b className="truncate font-medium">{label}</b>
        </span>
        <span className="flex-1" />
        <Link href={href} aria-label="Otwórz w Rozmowach" title="Otwórz w Rozmowach" className={ICON}>
          <ExternalLink size={15} aria-hidden="true" />
        </Link>
        <button type="button" aria-label="Zamknij" onClick={onClose} className={ICON}>
          <X size={15} aria-hidden="true" />
        </button>
      </div>
      {children}
      <div className="flex justify-center px-3.5 pt-2 pb-2.5 text-xs">
        <Link href={href} className="font-medium text-[#2f5239] no-underline hover:underline">
          Otwórz w Rozmowach
        </Link>
      </div>
    </div>
  );
}

// One chat for the whole time the mode is on. A new place starts a new conversation, a place asked about before goes
// back to its own.
// opened: null while no bubble is open
export function AskSession({ data, opened, onClose, onChange }: { data: AskData; opened: Opened | null; onClose: () => void; onChange: () => void }) {
  const { refresh } = useRouter();
  const chat = useAssistantChat({ conversations: data.conversations, usage: data.usage, today: data.clock.today, routed: false, onChange });
  const { open, openNew, openId, conversation, running, usage, draft } = chat;
  const { plan, consented, returnsOn } = data.access;
  const fieldRef = useRef<HTMLTextAreaElement>(null);
  const conversationOf = useRef(new Map<string, string>());
  // The place whose first question waits for the id of its conversation; the ref for the store, the state for the screen
  const askedFromRef = useRef<string | null>(null);
  const [askedFrom, setAskedFrom] = useState<string | null>(null);
  const key = opened?.key ?? null;
  const shownKey = useRef(key);
  // By the place, not by the conversation: the first question of another place moves that one while this one records
  const { voice, voiceOpen, microphoneRef } = useDictation({ chat, resetKey: key, fieldRef });

  useLayoutEffect(() => {
    shownKey.current = key;
    if (key === null) return;
    const id = conversationOf.current.get(key);
    if (id) open(id);
    else openNew();
    fieldRef.current?.focus({ preventScroll: true });
  }, [key, open, openNew]);

  // From the run, not from what is open: the bubble may already show another place
  const { subscribe, getState } = chat;
  useEffect(
    () =>
      subscribe(() => {
        const from = askedFromRef.current;
        const { running: now } = getState();
        if (!from || (now && !now.conversationId)) return;
        askedFromRef.current = null;
        setAskedFrom(null);
        // Refused or lost before the id
        if (!now?.conversationId) return;
        conversationOf.current.set(from, now.conversationId);
        // The list in Rozmowy has to show it
        refresh();
        // The chat opens a new conversation where it was asked, which is now the other place
        if (shownKey.current !== from) openNew();
      }),
    [subscribe, getState, refresh, openNew],
  );

  // The question that is being answered may be the last one, so the notice waits for its end
  const limited = running ? null : limitReached(plan, usage);
  // Another place's first question is still on its way and is not this place's conversation
  const shown = askedFrom !== null && askedFrom !== key ? null : conversation;
  const loading = openId !== null && !shown;
  const length = draft.text.trim().length;
  const canSend = consented && length > 0 && length <= MAX_QUESTION_CHARS && !running && !limited && !loading;
  const voiceBlocked = !!running || limited !== null || loading;
  const max = ASSISTANT_LIMITS[plan].question;
  const focusField = () => fieldRef.current?.focus();

  if (!opened) return null;
  const { kind, about } = opened;

  function send(suggestion?: string) {
    if (!openId && !running) {
      askedFromRef.current = key;
      setAskedFrom(key);
    }
    // A recording that failed is dropped together with its error
    voice.cancel();
    chat.send(suggestion, about);
    focusField();
  }

  let body: ReactNode;
  if (!consented) {
    body = (
      <div className="m-3.5 flex flex-col items-start gap-3 rounded-[10px] border border-border bg-[#fafaf9] p-3.5 text-[13px] leading-[19px] text-[#52525b]">
        <p className="m-0">Żeby zapytać, najpierw wybierz w Rozmowach, co asystent może czytać.</p>
        <Button asChild size="sm">
          <Link href="/rozmowy">Przejdź do Rozmów</Link>
        </Button>
      </div>
    );
  } else if (shown) {
    body = (
      <ChatMessages
        conversation={shown}
        chat={chat}
        clock={data.clock}
        consented
        canAsk={!running && !limited && !voiceOpen}
        canReturn={returnsOn}
        onEdit={(id) => {
          chat.edit(id);
          focusField();
        }}
        focusField={focusField}
        waiting={`Czytam dane: ${about.label}…`}
        className="p-3.5"
      />
    );
  } else if (loading) {
    body = chat.loadFailed ? (
      <div className="flex flex-col items-start gap-3 p-3.5 text-sm text-muted-foreground">
        <p role="alert" className="m-0">
          Nie udało się wczytać rozmowy.
        </p>
        <Button type="button" variant="outline" size="sm" onClick={chat.reload}>
          Spróbuj ponownie
        </Button>
      </div>
    ) : (
      <p role="status" className="m-0 p-3.5 text-sm text-muted-foreground">
        Wczytuję rozmowę…
      </p>
    );
  } else if (!limited) {
    body = (
      <div className="flex flex-col gap-1.5 p-3.5">
        <span className="font-mono text-xs tracking-[.07em] text-muted-foreground uppercase">Na przykład</span>
        <div role="group" aria-label="Podpowiedzi" className="flex flex-wrap gap-1.5">
          {suggestionsFor(kind).map((text) => (
            <button
              key={text}
              type="button"
              disabled={!!running || voiceOpen}
              onClick={() => send(text)}
              className="h-[30px] cursor-pointer rounded-full border border-input bg-white px-3 text-left text-[13px] text-[#3f3f46] shadow-[0_1px_2px_rgba(0,0,0,.04)] outline-none hover:bg-[#f6f6f4] focus-visible:shadow-focus disabled:cursor-default disabled:opacity-60"
            >
              {text}
            </button>
          ))}
        </div>
      </div>
    );
  }

  return (
    <AskBubble opened={opened} conversationId={openId} onClose={onClose}>
      <div className="flex min-h-0 flex-1 flex-col">
        {body}
        {consented && limited && (
          <div role="status" className="m-3.5 mt-0 flex flex-col items-start gap-2.5 rounded-[10px] border border-border bg-[#fafaf9] p-3.5">
            <b className="text-sm font-medium">{limited === "cost" ? "Limit zużycia na ten miesiąc wykorzystany" : "Limit pytań na ten miesiąc wykorzystany"}</b>
            <p className="m-0 text-[13px] leading-[19px] text-[#52525b]">{`Kolejne${limited === "cost" ? " pytania" : ""} ${fromDay(usage.resetsOn)}. Rozmowy możesz dalej czytać.`}</p>
            {(limited === "cost" ? COST_LIMITS[plan] < COST_LIMITS.ultra : plan !== "ultra") && (
              <Button asChild size="sm">
                <Link href="/ustawienia/plan">Porównaj plany</Link>
              </Button>
            )}
          </div>
        )}
      </div>
      {consented && voice.error && (
        <div className="mx-2.5 mb-2">
          <VoiceError voice={voice} disabled={voiceBlocked} />
        </div>
      )}
      {consented && (
        <div className="mx-2.5 flex flex-col rounded-xl border border-input shadow-[0_1px_2px_rgba(0,0,0,.05)] focus-within:border-[#a1a1aa] focus-within:shadow-[0_0_0_3px_rgba(24,24,27,.06)]">
          {voiceOpen ? (
            <VoiceBar voice={voice} bars={20} />
          ) : (
            <>
              <Textarea
                ref={fieldRef}
                rows={2}
                aria-label="Pytanie albo prośba"
                aria-invalid={length > MAX_QUESTION_CHARS || undefined}
                placeholder={limited ? `Kolejne pytania ${fromDay(usage.resetsOn)}` : "Zapytaj albo poproś o zmianę"}
                disabled={limited !== null}
                value={draft.text}
                onChange={(e) => chat.setDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key !== "Enter" || e.shiftKey || e.nativeEvent.isComposing) return;
                  e.preventDefault();
                  if (canSend) send();
                }}
                className="max-h-[120px] min-h-12 resize-none rounded-xl border-0 px-3 pt-2.5 pb-0.5 text-sm leading-5 shadow-none focus-visible:ring-0 disabled:opacity-100 aria-invalid:ring-0 md:text-sm"
              />
              <div className="flex items-center gap-1.5 pt-1 pr-1.5 pb-1.5 pl-2.5">
                <span className="flex-1" />
                <span title={`Model ${APP_NAME} · ${usage.question} z ${max} w tym miesiącu`} className="inline-flex items-center gap-1.5 text-xs whitespace-nowrap text-muted-foreground tabular-nums">
                  <i
                    aria-hidden="true"
                    className="size-[13px] rounded-full"
                    style={{ background: limited ? "#b42318" : `conic-gradient(#3f7350 ${Math.min(100, Math.round((usage.question / max) * 100))}%, rgba(63,115,80,.18) 0)` }}
                  />
                  {`${usage.question} / ${max}`}
                </span>
                {data.voiceOn && (
                  <button
                    ref={microphoneRef}
                    type="button"
                    aria-label="Nagraj głosówkę"
                    title={voice.usedUp ?? "Nagraj głosówkę"}
                    disabled={voiceBlocked || voice.usedUp !== null}
                    onClick={voice.start}
                    className={cn(ICON, "size-[30px] disabled:cursor-not-allowed disabled:opacity-50")}
                  >
                    <Mic size={16} aria-hidden="true" />
                  </button>
                )}
                <button
                  type="button"
                  aria-label="Wyślij"
                  disabled={!canSend}
                  onClick={() => send()}
                  className="grid size-[30px] flex-none cursor-pointer place-items-center rounded-full border-0 bg-primary p-0 text-white outline-none focus-visible:shadow-focus disabled:cursor-default disabled:bg-[#d4d4d8]"
                >
                  <ArrowUp size={16} aria-hidden="true" />
                </button>
              </div>
            </>
          )}
        </div>
      )}
    </AskBubble>
  );
}
