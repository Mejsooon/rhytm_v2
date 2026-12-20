"use client";

import { useState, type ReactNode } from "react";
import { Check, ChevronRight, Database, ListChecks } from "lucide-react";

import { cn } from "@/lib/utils";
import { localDate } from "./chat-texts";
import type { ChatClock } from "./conversation-groups";
import { SOURCES, sourceLabel } from "./sources";
import { currentText, secondsLabel, stepsLabel } from "./step-lines";
import type { ChatMessage } from "./use-assistant-chat";

// Before the first step comes, and after a reload in the middle of an answer, when its steps are not known
export const WAITING = "Przygotowuję odpowiedź";

// A light goes over the words that say what is going on now
const Sweep = ({ children }: { children: ReactNode }) => (
  <span className="animate-[assistant-reading_2.4s_linear_infinite] bg-[linear-gradient(90deg,#71717a_0%,#71717a_38%,#18181b_50%,#71717a_62%,#71717a_100%)] bg-[length:200%_100%] bg-clip-text text-transparent motion-reduce:animate-none motion-reduce:bg-none motion-reduce:text-foreground">
    {children}
  </span>
);
const Dot = () => (
  <span aria-hidden="true" className="grid size-[13px] flex-none place-items-center">
    <i className="size-[7px] rounded-full bg-brand" />
  </span>
);
const Done = () => <Check size={13} aria-hidden="true" className="flex-none text-[#a1a1aa]" />;

// What the assistant is doing, one line under another. They stay for a moment under the first words of the answer, where
// they fade out, so nothing on the page moves. Screen readers hear them from the status in ChatScreen.
export function LiveSteps({ message }: { message: ChatMessage }) {
  const isWorking = message.text === "";
  const steps = message.steps ?? [];
  return (
    <ul
      aria-label="Co robi asystent"
      aria-hidden={!isWorking || undefined}
      className={cn(
        "m-0 flex list-none flex-col p-0 text-[13px] leading-5",
        !isWorking && "pointer-events-none invisible absolute inset-x-0 top-0 opacity-0 transition-[opacity,visibility] duration-150 motion-reduce:transition-none",
      )}
    >
      {steps.length === 0 && (
        <li className="flex min-h-[26px] items-center gap-2">
          <Dot />
          <Sweep>{WAITING}</Sweep>
        </li>
      )}
      {steps.map(({ id, text, now, isCurrent }) => (
        <li key={id} className="flex min-h-[26px] animate-[assistant-appear_.25s_ease-out_both] items-center gap-2 text-muted-foreground motion-reduce:animate-none">
          {isCurrent ? <Dot /> : <Done />}
          {isCurrent ? <Sweep>{now ?? text}</Sweep> : text}
        </li>
      ))}
    </ul>
  );
}

// One row for what was done and what was read, which unfolds. Answers from before the steps have only the second.
export function AnswerSteps({ message, clock }: { message: ChatMessage; clock: ChatClock }) {
  const [open, setOpen] = useState(false);
  const steps: { text: string; seconds?: number }[] = message.details?.steps ?? message.steps ?? [];
  const counts = message.details?.counts ?? [];
  if (steps.length === 0 && counts.length === 0) return null;
  const date = localDate(message.createdAt, clock.timezone);
  const used = `Użyto ${counts.length} ${counts.length === 1 ? "źródła" : "źródeł"} danych`;
  // The model can still use a tool after its first words
  const now = currentText(message.steps);
  const Icon = steps.length > 0 ? ListChecks : Database;
  return (
    <div className="flex flex-col">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className="-ml-1 inline-flex h-[26px] cursor-pointer items-center gap-1.5 self-start rounded-md border-0 bg-transparent pr-1.5 pl-1 text-[12.5px] text-muted-foreground outline-none hover:bg-black/[.04] hover:text-foreground focus-visible:shadow-focus"
      >
        {now ? <Dot /> : <Icon size={13} aria-hidden="true" />}
        {now ? <Sweep>{now}</Sweep> : steps.length > 0 ? stepsLabel(steps) : used}
        <ChevronRight size={13} aria-hidden="true" className={cn("transition-transform duration-[260ms] ease-[cubic-bezier(.4,0,.2,1)] motion-reduce:transition-none", open && "rotate-90")} />
      </button>
      {/* The row grows from 0 to the full height; hidden also for the keyboard and screen readers */}
      <div
        className={cn(
          "grid transition-[grid-template-rows,opacity,visibility] duration-[260ms] ease-[cubic-bezier(.4,0,.2,1)] motion-reduce:transition-none",
          open ? "visible grid-rows-[1fr] opacity-100" : "invisible grid-rows-[0fr] opacity-0",
        )}
      >
        <div className="min-h-0 overflow-hidden text-[12.5px] leading-5 text-[#3f3f46] [&>:last-child]:pb-2">
          {steps.length > 0 && (
            <ol aria-label="Co było sprawdzane" className="m-0 flex list-none flex-col gap-0.5 p-0 pt-1">
              {steps.map(({ text, seconds = 0 }, i) => (
                <li key={i} className="flex items-center gap-1.5">
                  <Done />
                  {text}
                  <span className="text-muted-foreground tabular-nums">{secondsLabel(seconds)}</span>
                </li>
              ))}
            </ol>
          )}
          {counts.length > 0 && (
            <>
              {steps.length > 0 && <p className="m-0 pt-2 pl-[19px] text-muted-foreground">{used}</p>}
              <ul className="m-0 flex list-none flex-col gap-0.5 pt-1 pr-0 pb-0 pl-[19px]">
                {counts.map(([source, count]) => (
                  <li key={source} className="flex items-center gap-2">
                    <i aria-hidden="true" className="size-[7px] rounded-[2px]" style={{ background: SOURCES[source].color }} />
                    {sourceLabel(source, date, message.deep)}
                    <span className="text-muted-foreground">{count}</span>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
