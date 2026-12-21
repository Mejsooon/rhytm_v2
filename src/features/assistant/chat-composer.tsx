"use client";

import { useLayoutEffect, useRef, useState, type RefObject } from "react";
import Link from "next/link";
import { ArrowUp, AtSign, Check, Lock, Mic, X } from "lucide-react";

import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Textarea } from "@/components/ui/textarea";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { planLabel } from "@/features/plan/limits";
import { cn } from "@/lib/utils";
import { fromDay, onDay } from "./chat-texts";
import type { ChatClock } from "./conversation-groups";
import { MAX_QUESTION_CHARS } from "./instructions";
import { ASSISTANT_LIMITS, COST_LIMITS, usdText } from "./limits";
import type { Access } from "./access";
import { PlanMenu } from "./plan-menu";
import { ASSISTANT_SETTINGS_HREF } from "./settings-href";
import { offeredModules, SOURCES, sourceLabel, type SourceKey } from "./sources";
import type { AssistantChat } from "./use-assistant-chat";
import { useVoice } from "./voice/use-voice";
import { VoiceBar, VoiceError } from "./voice/voice-bar";

const FIRST_QUESTIONS: [text: string, source: SourceKey][] = [
  ["Jak minął mi tydzień?", "calendar"],
  ["Co odkładam najczęściej?", "projects"],
  ["Czy śpię lepiej, kiedy biegam rano?", "sleep"],
  ["Na co idą moje pieniądze?", "money"],
];
const COUNTER_FROM = 2700;
export const TOOL =
  "inline-flex h-[30px] cursor-pointer items-center gap-1.5 rounded-md border-0 bg-transparent px-2.5 text-[13px] font-medium text-[#52525b] outline-none hover:bg-black/5 hover:text-foreground focus-visible:shadow-focus disabled:cursor-not-allowed disabled:opacity-50 aria-expanded:bg-black/5 aria-expanded:text-foreground";
export const PANEL = "rounded-[10px] border border-border bg-white shadow-[0_10px_15px_-3px_rgba(0,0,0,.1),0_4px_6px_-4px_rgba(0,0,0,.1)] motion-reduce:animate-none";

const Dot = ({ source }: { source: SourceKey }) => <i aria-hidden="true" className="block size-[7px] flex-none rounded-[2px]" style={{ background: SOURCES[source].color }} />;

const percentOf = (used: number, max: number) => Math.min(100, Math.round((used / max) * 100));

const Bar = ({ used, max }: { used: number; max: number }) => (
  <span aria-hidden="true" className="block h-[5px] rounded-[2px] bg-brand/15">
    <i className="block h-full rounded-[2px] bg-brand" style={{ width: `${percentOf(used, max)}%` }} />
  </span>
);

function Usage({ chat, plan }: { chat: AssistantChat; plan: Access["plan"] }) {
  const { question, spent, resetsOn } = chat.usage;
  const max = ASSISTANT_LIMITS[plan].question;
  const maxUsd = COST_LIMITS[plan];
  return (
    <Tooltip>
      <TooltipTrigger
        type="button"
        onPointerDown={(e) => e.preventDefault()}
        onClick={(e) => e.preventDefault()}
        className="inline-flex h-[30px] cursor-default items-center gap-1.5 rounded-md border-0 bg-transparent px-2 text-[12.5px] whitespace-nowrap text-muted-foreground tabular-nums outline-none hover:bg-black/[.04] focus-visible:shadow-focus"
      >
        <i aria-hidden="true" className="size-3.5 rounded-full" style={{ background: `conic-gradient(#3f7350 ${percentOf(question, max)}%, rgba(63,115,80,.18) 0)` }} />
        <span>{`${question} / ${max}`}</span>
      </TooltipTrigger>
      <TooltipContent align="end" sideOffset={8} className={cn(PANEL, "flex w-[260px] flex-col gap-2 p-3 text-[12.5px] leading-[18px] text-wrap text-[#3f3f46] [&_svg]:hidden!")}>
        <b className="font-medium text-foreground">{`Model rhytm · plan ${planLabel[plan]}`}</b>
        <span className="flex flex-col gap-1.5">
          {`${question} z ${max} pytań`}
          <Bar used={question} max={max} />
        </span>
        <span className="flex flex-col gap-1.5">
          {`${usdText(spent)} z ${maxUsd} USD zużycia`}
          <Bar used={spent} max={maxUsd} />
        </span>
        <span className="text-muted-foreground">{`W tym miesiącu, od nowa ${onDay(resetsOn)}.`}</span>
      </TooltipContent>
    </Tooltip>
  );
}

// Lists open above the whole field, not above their buttons, which are at its bottom
export const offsetAbove = (button: HTMLElement | null) => {
  const box = button?.closest("[data-chat-field]");
  return button && box ? button.getBoundingClientRect().top - box.getBoundingClientRect().top + 6 : 6;
};

export function ChatComposer({
  chat,
  access,
  clock,
  limited,
  voiceOn,
  onVoiceOpen,
  fieldRef,
  autoFocus,
}: {
  chat: AssistantChat;
  access: Access;
  clock: ChatClock;
  // What is used up this month
  limited: "question" | "cost" | null;
  voiceOn: boolean;
  // From the question about the microphone to the text
  onVoiceOpen: (open: boolean) => void;
  fieldRef: RefObject<HTMLTextAreaElement | null>;
  autoFocus: boolean;
}) {
  const { draft, running, openId, conversation, usage } = chat;
  const { plan } = access;
  const dataRef = useRef<HTMLButtonElement>(null);
  const [listOpen, setListOpen] = useState(false);
  const [listOffset, setListOffset] = useState(0);
  useLayoutEffect(() => () => setListOpen(false), []);
  const focusField = () => fieldRef.current?.focus();

  const microphoneRef = useRef<HTMLButtonElement>(null);
  // Where the focus goes when the recording bar gives its place back
  const focusAfter = useRef<"field" | "microphone" | null>(null);
  // The field that comes back after a recording must not take the focus by itself
  const [voiceUsed, setVoiceUsed] = useState(false);
  const voice = useVoice({
    onText(text, seconds, usd) {
      if (text) focusAfter.current = "field";
      chat.addVoice(text, seconds, usd);
    },
    resetKey: openId,
  });
  const voiceOpen = voice.state !== "idle" && voice.state !== "failed";
  useLayoutEffect(() => onVoiceOpen(voiceOpen), [voiceOpen, onVoiceOpen]);
  useLayoutEffect(() => {
    if (voiceOpen) {
      focusAfter.current = "microphone";
      return;
    }
    // Someone who went to another field in the meantime stays there
    if (focusAfter.current && document.activeElement === document.body) (focusAfter.current === "field" || microphoneRef.current?.disabled ? fieldRef : microphoneRef).current?.focus();
    focusAfter.current = null;
  }, [voiceOpen, fieldRef]);

  const answering = running !== null && running.conversationId === openId;
  const loading = openId !== null && !conversation;
  // A first question on its way to the server: its sources cannot change any more
  const starting = openId === null && conversation !== null;
  const voiceBlocked = limited !== null || loading || starting || answering;
  const chosen = conversation?.sources ?? chat.newSources;
  const attached = chosen.filter((key) => access.sources.includes(key));
  const length = draft.text.trim().length;
  const canSend = length > 0 && length <= MAX_QUESTION_CHARS && !running && !limited && !loading;

  const messages = conversation?.messages ?? [];
  const last = messages.at(-1);
  const editedAt = messages.findIndex((m) => m.id === draft.editing);
  const laterQuestions = editedAt >= 0 && messages.slice(editedAt + 1).some((m) => m.role === "user");
  const suggestions: string[] =
    running || limited || loading || editedAt >= 0 || voiceOpen
      ? []
      : conversation
        ? (last?.details?.suggestions ?? [])
        : FIRST_QUESTIONS.filter(([, source]) => access.sources.includes(source)).map(([text]) => text);

  function openList(open: boolean) {
    if (open) setListOffset(offsetAbove(dataRef.current));
    setListOpen(open);
  }
  const toggle = (key: SourceKey) => void chat.setSources(chosen.includes(key) ? chosen.filter((k) => k !== key) : [...chosen, key]);
  function send(suggestion?: string) {
    if (suggestion === undefined && !canSend) return;
    // A recording that failed is dropped together with its error
    voice.cancel();
    chat.send(suggestion);
    focusField();
  }
  // Every source that the account can have; those without a consent lead to the settings
  const offered = offeredModules(access.accountModules);
  const listed = (Object.keys(SOURCES) as SourceKey[]).filter((key) => offered.includes(SOURCES[key].module));

  return (
    <TooltipProvider>
      <div className="px-7 pt-1 pb-[18px]">
        <div className="mx-auto flex max-w-[720px] flex-col gap-2">
          {suggestions.length > 0 && (
            <div role="group" aria-label="Podpowiedzi" className="flex flex-wrap gap-1.5">
              {suggestions.map((text) => (
                <button
                  key={text}
                  type="button"
                  onClick={() => send(text)}
                  className="min-h-[30px] max-w-full cursor-pointer rounded-full border border-input bg-white px-3 py-1 text-left text-[13px] leading-5 text-[#3f3f46] outline-none hover:bg-[#f6f6f4] focus-visible:shadow-focus"
                >
                  {text}
                </button>
              ))}
            </div>
          )}
          {limited && (
            <div role="status" className="flex items-center gap-3 rounded-[10px] border border-border bg-[#fafaf9] py-3 pr-3 pl-4">
              <p className="m-0 flex-1 text-[13px] leading-[18px] text-[#52525b]">
                <b className="block text-sm leading-5 font-medium text-foreground">{limited === "cost" ? "Limit zużycia na ten miesiąc wykorzystany" : "Limit pytań na ten miesiąc wykorzystany"}</b>
                {`Kolejne${limited === "cost" ? " pytania" : ""} ${fromDay(usage.resetsOn)}. Rozmowy możesz dalej czytać.`}
              </p>
              {(limited === "cost" ? COST_LIMITS[plan] < COST_LIMITS.ultra : plan !== "ultra") && (
                <Button asChild size="sm">
                  <Link href="/ustawienia/plan">Porównaj plany</Link>
                </Button>
              )}
            </div>
          )}
          <VoiceError voice={voice} disabled={voiceBlocked} />
          <div data-chat-field="" className="flex flex-col rounded-xl border border-input bg-white shadow-[0_1px_2px_rgba(0,0,0,.05)] focus-within:border-[#a1a1aa] focus-within:shadow-[0_0_0_3px_rgba(24,24,27,.06)]">
            {editedAt >= 0 && (
              <div className="flex items-center justify-between gap-2.5 border-b border-border py-[7px] pr-2 pl-3.5 text-[12.5px] text-[#52525b]">
                <span>{laterQuestions ? "Edytujesz wiadomość. Wszystko pod nią, także późniejsze wiadomości, zniknie." : "Edytujesz wiadomość. Odpowiedź powstanie od nowa."}</span>
                {/* It would take away the draft that the dictated text is going to join */}
                {!voiceOpen && (
                  <button
                    type="button"
                    onClick={() => {
                      chat.cancelEdit();
                      focusField();
                    }}
                    className="h-6 cursor-pointer rounded-[5px] border-0 bg-transparent px-2 text-[12.5px] font-medium text-foreground outline-none hover:bg-black/5 focus-visible:shadow-focus"
                  >
                    Anuluj
                  </button>
                )}
              </div>
            )}
            {attached.length > 0 && (
              <ul aria-label="Dane zawsze uwzględniane w tej rozmowie" className="m-0 flex list-none flex-wrap gap-1.5 px-2.5 pt-2.5 pb-0">
                {attached.map((key) => {
                  const label = sourceLabel(key, clock.today);
                  return (
                    <li key={key} className="inline-flex h-7 items-center gap-1.5 rounded-md border border-border bg-[#fafaf9] pr-px pl-2 text-[12.5px] font-medium text-[#3f3f46]">
                      <Dot source={key} />
                      {label}
                      <button
                        type="button"
                        aria-label={`Usuń z rozmowy: ${label}`}
                        disabled={starting}
                        onClick={() => {
                          toggle(key);
                          focusField();
                        }}
                        className="grid size-6 cursor-pointer place-items-center rounded-[4px] border-0 bg-transparent p-0 text-muted-foreground outline-none hover:bg-black/[.06] hover:text-foreground focus-visible:shadow-focus disabled:cursor-default disabled:opacity-45"
                      >
                        <X size={12} aria-hidden="true" />
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
            {voiceOpen ? (
              <VoiceBar voice={voice} />
            ) : (
              <>
                <Textarea
                  ref={fieldRef}
                  autoFocus={autoFocus && !voiceUsed}
                  rows={2}
                  aria-label="Wiadomość"
                  aria-invalid={length > MAX_QUESTION_CHARS || undefined}
                  placeholder={
                    limited
                      ? `Kolejne pytania ${fromDay(usage.resetsOn)}`
                      : openId
                        ? "Odpowiedz albo dopytaj"
                        : "Napisz, o czym chcesz pomyśleć"
                  }
                  disabled={limited !== null}
                  value={draft.text}
                  onChange={(e) => {
                    const { value } = e.target;
                    // Not inside a word, so an e-mail address can be typed
                    if (!loading && !starting && value.length > draft.text.length && /(^|\s)@$/.test(value)) {
                      chat.setDraft(value.slice(0, -1));
                      openList(true);
                    } else chat.setDraft(value);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Escape" && draft.editing) {
                      e.preventDefault();
                      chat.cancelEdit();
                    }
                    if (e.key !== "Enter" || e.shiftKey || e.nativeEvent.isComposing) return;
                    e.preventDefault();
                    send();
                  }}
                  className="max-h-[180px] min-h-14 resize-none rounded-xl border-0 px-3.5 pt-3 pb-1 text-sm leading-5 shadow-none focus-visible:ring-0 disabled:opacity-100 aria-invalid:ring-0 md:text-sm"
                />
                <div className="flex items-center gap-1.5 px-2 pt-1.5 pb-2">
                  <DropdownMenu modal={false} open={listOpen} onOpenChange={openList}>
                    <DropdownMenuTrigger ref={dataRef} type="button" title="Zawsze uwzględnij" disabled={limited !== null || loading || starting} className={TOOL}>
                      <AtSign size={15} aria-hidden="true" />
                      Dane
                    </DropdownMenuTrigger>
                    <DropdownMenuContent
                      side="top"
                      align="start"
                      sideOffset={listOffset}
                      aria-label="Zawsze uwzględnij"
                      onCloseAutoFocus={(e) => {
                        e.preventDefault();
                        focusField();
                      }}
                      className={cn(PANEL, "w-80")}
                    >
                      <DropdownMenuLabel className="px-2 pt-1.5 pb-1 text-xs text-muted-foreground">Zawsze uwzględnij w tej rozmowie</DropdownMenuLabel>
                      {listed.map((key) => {
                        if (!access.sources.includes(key)) {
                          return (
                            <DropdownMenuItem key={key} asChild className="min-h-9 gap-2.5 rounded-md px-2 py-1 text-muted-foreground no-underline">
                              <Link href={ASSISTANT_SETTINGS_HREF}>
                                <span className="opacity-50">
                                  <Dot source={key} />
                                </span>
                                <span className="flex flex-1 flex-col text-[13.5px] leading-5">
                                  {sourceLabel(key, clock.today)}
                                  <small className="text-xs leading-4">Włącz w Ustawieniach</small>
                                </span>
                              </Link>
                            </DropdownMenuItem>
                          );
                        }
                        const on = chosen.includes(key);
                        return (
                          <DropdownMenuCheckboxItem
                            key={key}
                            checked={on}
                            onCheckedChange={() => toggle(key)}
                            className="min-h-9 gap-2.5 rounded-md px-2 py-1 [&>span:first-child]:hidden"
                          >
                            <Dot source={key} />
                            <span className="flex flex-1 flex-col text-[13.5px] leading-5">
                              {sourceLabel(key, clock.today)}
                              <small className="text-xs leading-4 text-muted-foreground">{SOURCES[key].description}</small>
                            </span>
                            <Check size={15} aria-hidden="true" className={cn("text-brand", !on && "invisible")} />
                          </DropdownMenuCheckboxItem>
                        );
                      })}
                      <div className="mt-1 flex min-h-[34px] items-center gap-2.5 border-t border-border px-2 py-1 text-[12.5px] text-muted-foreground">
                        <Lock size={13} aria-hidden="true" />
                        Hasła nigdy nie trafiają do asystenta
                      </div>
                    </DropdownMenuContent>
                  </DropdownMenu>
                  <PlanMenu chat={chat} access={access} disabled={limited !== null || loading || starting || running !== null} focusField={focusField} />
                  <span className="flex-1" />
                  {length >= COUNTER_FROM && (
                    <span className={cn("text-[12.5px] tabular-nums", length > MAX_QUESTION_CHARS ? "font-medium text-destructive-foreground" : "text-muted-foreground")}>{`${length} / ${MAX_QUESTION_CHARS} znaków`}</span>
                  )}
                  <Usage chat={chat} plan={plan} />
                  {voiceOn && (
                    <button
                      ref={microphoneRef}
                      type="button"
                      aria-label="Nagraj głosówkę"
                      title={voice.usedUp ?? "Nagraj głosówkę"}
                      disabled={voiceBlocked || voice.usedUp !== null}
                      onClick={() => {
                        setVoiceUsed(true);
                        voice.start();
                      }}
                      className={cn(TOOL, "w-8 flex-none justify-center px-0")}
                    >
                      <Mic size={16} aria-hidden="true" />
                    </button>
                  )}
                  {answering ? (
                    <button
                      type="button"
                      aria-label="Zatrzymaj odpowiedź"
                      title="Zatrzymaj"
                      onClick={() => {
                        chat.stop();
                        focusField();
                      }}
                      className="grid size-8 flex-none cursor-pointer place-items-center rounded-full border-0 bg-primary p-0 outline-none focus-visible:shadow-focus"
                    >
                      <i aria-hidden="true" className="size-[11px] rounded-[2px] bg-white" />
                    </button>
                  ) : (
                    <button
                      type="button"
                      aria-label="Wyślij"
                      disabled={!canSend}
                      onClick={() => send()}
                      className="grid size-8 flex-none cursor-pointer place-items-center rounded-full border-0 bg-primary p-0 text-white outline-none focus-visible:shadow-focus disabled:cursor-default disabled:bg-[#d4d4d8]"
                    >
                      <ArrowUp size={16} aria-hidden="true" />
                    </button>
                  )}
                </div>
              </>
            )}
          </div>
          <span className="text-center text-xs text-muted-foreground">Asystent może się mylić. Sprawdzaj liczby, zanim coś zmienisz.</span>
        </div>
      </div>
    </TooltipProvider>
  );
}
