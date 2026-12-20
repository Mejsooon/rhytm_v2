"use client";

import { useLayoutEffect, useRef, useState, type RefObject } from "react";
import Link from "next/link";
import { ArrowUp, AtSign, Check, Layers, Lock, X } from "lucide-react";

import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Textarea } from "@/components/ui/textarea";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { planLabel } from "@/features/plan/limits";
import { cn } from "@/lib/utils";
import { fromDay, onDay } from "./chat-texts";
import type { ChatClock } from "./conversation-groups";
import { MAX_QUESTION_CHARS } from "./instructions";
import { ASSISTANT_LIMITS, COST_LIMITS, usdText } from "./limits";
import type { Access } from "./access";
import { ASSISTANT_SETTINGS_HREF } from "./settings-href";
import { offeredModules, SOURCES, sourceLabel, type SourceKey } from "./sources";
import type { AssistantChat } from "./use-assistant-chat";

const FIRST_QUESTIONS: [text: string, source: SourceKey][] = [
  ["Jak minął mi tydzień?", "calendar"],
  ["Co odkładam najczęściej?", "projects"],
  ["Czy śpię lepiej, kiedy biegam rano?", "sleep"],
  ["Na co idą moje pieniądze?", "money"],
];
const COUNTER_FROM = 1800;
const TOOL =
  "inline-flex h-[30px] cursor-pointer items-center gap-1.5 rounded-md border-0 bg-transparent px-2.5 text-[13px] font-medium text-[#52525b] outline-none hover:bg-black/5 hover:text-foreground focus-visible:shadow-focus disabled:cursor-not-allowed disabled:opacity-50 aria-expanded:bg-black/5 aria-expanded:text-foreground";
const PANEL = "rounded-[10px] border border-border bg-white shadow-[0_10px_15px_-3px_rgba(0,0,0,.1),0_4px_6px_-4px_rgba(0,0,0,.1)] motion-reduce:animate-none";

const Dot = ({ source }: { source: SourceKey }) => <i aria-hidden="true" className="block size-[7px] flex-none rounded-[2px]" style={{ background: SOURCES[source].color }} />;

const percentOf = (used: number, max: number) => Math.min(100, Math.round((used / max) * 100));

// The stronger answers have a counter of their own, which shows once it matters
function Usage({ chat, plan, deep }: { chat: AssistantChat; plan: Access["plan"]; deep: boolean }) {
  const { usage } = chat;
  const limits = ASSISTANT_LIMITS[plan];
  const counters = [
    { used: usage.question, max: limits.question, short: "", long: "zwykłych pytań" },
    ...(limits.deep > 0 && (deep || usage.deep > 0) ? [{ used: usage.deep, max: limits.deep, short: " mocniejszych", long: "mocniejszych odpowiedzi" }] : []),
  ];
  return (
    <Tooltip>
      <TooltipTrigger
        type="button"
        onPointerDown={(e) => e.preventDefault()}
        onClick={(e) => e.preventDefault()}
        className="inline-flex h-[30px] cursor-default items-center gap-3 rounded-md border-0 bg-transparent px-2 text-[12.5px] whitespace-nowrap text-muted-foreground tabular-nums outline-none hover:bg-black/[.04] focus-visible:shadow-focus"
      >
        {counters.map(({ used, max, short }, i) => (
          <span key={short} className="inline-flex items-center gap-1.5">
            <i aria-hidden="true" className="size-3.5 rounded-full" style={{ background: `conic-gradient(#3f7350 ${percentOf(used, max)}%, rgba(63,115,80,.18) 0)` }} />
            {i > 0 && <span className="sr-only">, </span>}
            {`${used} / ${max}${short}`}
          </span>
        ))}
      </TooltipTrigger>
      <TooltipContent align="end" sideOffset={8} className={cn(PANEL, "flex w-[260px] flex-col gap-2 p-3 text-[12.5px] leading-[18px] text-wrap text-[#3f3f46] [&_svg]:hidden!")}>
        <b className="font-medium text-foreground">{`Model rhytm · plan ${planLabel[plan]}`}</b>
        {counters.map(({ used, max, long }) => (
          <span key={long} className="flex flex-col gap-1.5">
            {`${used} z ${max} ${counters.length > 1 ? long : "pytań"}`}
            <span aria-hidden="true" className="block h-[5px] rounded-[2px] bg-brand/15">
              <i className="block h-full rounded-[2px] bg-brand" style={{ width: `${percentOf(used, max)}%` }} />
            </span>
          </span>
        ))}
        <span className="flex flex-col gap-1.5">
          {`${usdText(usage.spent)} z ${COST_LIMITS[plan]} USD zużycia`}
          <span aria-hidden="true" className="block h-[5px] rounded-[2px] bg-brand/15">
            <i className="block h-full rounded-[2px] bg-brand" style={{ width: `${percentOf(usage.spent, COST_LIMITS[plan])}%` }} />
          </span>
        </span>
        <span className="text-muted-foreground">{`W tym miesiącu, od nowa ${onDay(usage.resetsOn)}.`}</span>
      </TooltipContent>
    </Tooltip>
  );
}

// Lists open above the whole field, not above their buttons, which are at its bottom
const offsetAbove = (button: HTMLElement | null) => {
  const box = button?.closest("[data-chat-field]");
  return button && box ? button.getBoundingClientRect().top - box.getBoundingClientRect().top + 6 : 6;
};

// In Free the button only explains what it would do
function DeepOffer() {
  const buttonRef = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [offset, setOffset] = useState(0);
  // Next keeps the left screen in <Activity>; its menus must not wait there open
  useLayoutEffect(() => () => setOpen(false), []);
  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        if (next) setOffset(offsetAbove(buttonRef.current));
        setOpen(next);
      }}
    >
      <PopoverTrigger ref={buttonRef} type="button" title="Mocniejszy model: plany Pro i Ultra" className={TOOL}>
        <Layers size={15} aria-hidden="true" />
        Mocniejszy model
        <span className="rounded-[4px] border border-black/[.14] px-[5px] font-mono text-[10.5px] leading-4 text-muted-foreground">Pro</span>
      </PopoverTrigger>
      <PopoverContent side="top" align="start" sideOffset={offset} aria-label="Mocniejszy model" className={cn(PANEL, "flex w-[348px] flex-col gap-2.5 px-4 pt-3.5 pb-3")}>
        <b className="text-sm leading-5 font-medium">Mocniejszy model jest w planach Pro i Ultra</b>
        <p className="m-0 text-[13px] leading-[19px] text-[#52525b]">
          {`Sam włącza się przy jedzeniu, planach i porównywaniu wielu danych naraz. Odpowiada dokładniej, ale dłużej, i ma osobny limit: ${ASSISTANT_LIMITS.pro.deep} odpowiedzi w miesiącu w Pro i ${ASSISTANT_LIMITS.ultra.deep} w Ultra.`}
        </p>
        <p className="m-0 text-[13px] leading-[19px] text-[#52525b]">Przy pytaniu o jedną rzecz zwykły model wystarczy.</p>
        <div className="mt-0.5 flex justify-end gap-1.5">
          <Button type="button" variant="ghost" size="sm" onClick={() => setOpen(false)}>
            Nie teraz
          </Button>
          <Button asChild size="sm">
            <Link href="/ustawienia/plan">Porównaj plany</Link>
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}

export function ChatComposer({
  chat,
  access,
  clock,
  limited,
  fieldRef,
  autoFocus,
}: {
  chat: AssistantChat;
  access: Access;
  clock: ChatClock;
  // What is used up this month
  limited: "question" | "cost" | null;
  fieldRef: RefObject<HTMLTextAreaElement | null>;
  autoFocus: boolean;
}) {
  const { draft, deep, running, openId, conversation, usage } = chat;
  const { plan } = access;
  const dataRef = useRef<HTMLButtonElement>(null);
  const [listOpen, setListOpen] = useState(false);
  const [listOffset, setListOffset] = useState(0);
  useLayoutEffect(() => () => setListOpen(false), []);
  const focusField = () => fieldRef.current?.focus();

  const answering = running !== null && running.conversationId === openId;
  const deepLeft = usage.deep < ASSISTANT_LIMITS[plan].deep;
  const loading = openId !== null && !conversation;
  // A first question on its way to the server: its sources cannot change any more
  const starting = openId === null && conversation !== null;
  const chosen = conversation?.sources ?? chat.newSources;
  const attached = chosen.filter((key) => access.sources.includes(key));
  const length = draft.text.trim().length;
  const canSend = length > 0 && length <= MAX_QUESTION_CHARS && !running && !limited && !loading;

  const messages = conversation?.messages ?? [];
  const last = messages.at(-1);
  const editedAt = messages.findIndex((m) => m.id === draft.editing);
  const laterQuestions = editedAt >= 0 && messages.slice(editedAt + 1).some((m) => m.role === "user");
  const suggestions: string[] =
    running || limited || loading || editedAt >= 0
      ? []
      : conversation
        ? (last?.details?.suggestions ?? [])
        : FIRST_QUESTIONS.filter(([, source]) => access.sources.includes(source)).map(([text]) => text);

  function openList(open: boolean) {
    if (open) setListOffset(offsetAbove(dataRef.current));
    setListOpen(open);
  }
  const toggle = (key: SourceKey) => void chat.setSources(chosen.includes(key) ? chosen.filter((k) => k !== key) : [...chosen, key]);
  function send() {
    if (!canSend) return;
    chat.send();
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
                  onClick={() => {
                    chat.send(text);
                    focusField();
                  }}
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
          <div data-chat-field="" className="flex flex-col rounded-xl border border-input bg-white shadow-[0_1px_2px_rgba(0,0,0,.05)] focus-within:border-[#a1a1aa] focus-within:shadow-[0_0_0_3px_rgba(24,24,27,.06)]">
            {editedAt >= 0 && (
              <div className="flex items-center justify-between gap-2.5 border-b border-border py-[7px] pr-2 pl-3.5 text-[12.5px] text-[#52525b]">
                <span>{laterQuestions ? "Edytujesz wiadomość. Wszystko pod nią, także późniejsze wiadomości, zniknie." : "Edytujesz wiadomość. Odpowiedź powstanie od nowa."}</span>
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
              </div>
            )}
            {attached.length === 0 && access.sources.length > 0 && <p className="m-0 px-3.5 pt-3 text-[12.5px] leading-4 text-muted-foreground">Dane: dobierane automatycznie</p>}
            {attached.length > 0 && (
              <ul aria-label="Dane zawsze uwzględniane w tej rozmowie" className="m-0 flex list-none flex-wrap gap-1.5 px-2.5 pt-2.5 pb-0">
                {attached.map((key) => {
                  const label = sourceLabel(key, clock.today, deep);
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
            <Textarea
              ref={fieldRef}
              autoFocus={autoFocus}
              rows={2}
              aria-label="Wiadomość"
              aria-invalid={length > MAX_QUESTION_CHARS || undefined}
              placeholder={
                limited
                  ? `Kolejne pytania ${fromDay(usage.resetsOn)}`
                  : deep
                    ? "Zapytaj o plan, dłuższy okres albo kilka rzeczy naraz"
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
                              {sourceLabel(key, clock.today, deep)}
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
                          {sourceLabel(key, clock.today, deep)}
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
              {access.hasOneModel ? null : ASSISTANT_LIMITS[plan].deep > 0 ? (
                <button
                  type="button"
                  aria-pressed={deep}
                  title={deepLeft ? "Sam włącza się przy jedzeniu, planach i szukaniu w sieci. Tu możesz go wymusić." : `Mocniejsze odpowiedzi na ten miesiąc są wykorzystane. Kolejne ${fromDay(usage.resetsOn)}.`}
                  disabled={limited !== null || running !== null || !deepLeft}
                  onClick={() => {
                    chat.setDeep(!deep);
                    focusField();
                  }}
                  className={cn(TOOL, "aria-pressed:bg-[#e3eee6] aria-pressed:text-[#1d3527]")}
                >
                  <Layers size={15} aria-hidden="true" />
                  Mocniejszy model
                </button>
              ) : (
                <DeepOffer />
              )}
              <span className="flex-1" />
              {length >= COUNTER_FROM && (
                <span className={cn("text-[12.5px] tabular-nums", length > MAX_QUESTION_CHARS ? "font-medium text-destructive-foreground" : "text-muted-foreground")}>{`${length} / ${MAX_QUESTION_CHARS} znaków`}</span>
              )}
              <Usage chat={chat} plan={plan} deep={deep} />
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
                  onClick={send}
                  className="grid size-8 flex-none cursor-pointer place-items-center rounded-full border-0 bg-primary p-0 text-white outline-none focus-visible:shadow-focus disabled:cursor-default disabled:bg-[#d4d4d8]"
                >
                  <ArrowUp size={16} aria-hidden="true" />
                </button>
              )}
            </div>
          </div>
          <span className="text-center text-xs text-muted-foreground">Asystent może się mylić. Sprawdzaj liczby, zanim coś zmienisz.</span>
        </div>
      </div>
    </TooltipProvider>
  );
}
