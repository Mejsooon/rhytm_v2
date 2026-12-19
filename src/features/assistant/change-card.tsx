"use client";

import Link from "next/link";
import { ArrowRight } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Pill } from "@/features/settings/section";
import { cn } from "@/lib/utils";
import { isWorking, statusOf, titleOf } from "./changes/card-texts";
import type { ChangeView } from "./changes/change-store";
import { useChange, type Click } from "./changes/use-change";
import { SOURCE_ICONS } from "./source-icons";
import { SOURCES } from "./sources";
import type { AssistantChat } from "./use-assistant-chat";

// Also in the middle: "… Najpierw ta jedna zmiana, reszta czeka." may follow
const withoutNothingYet = (text: string) => text.replace(/\s*Nic się jeszcze nie zmieniło\.(?=\s|$)/, "").trim();
// The sentence over a card is from before the click
export function textOver(text: string, change: ChangeView | undefined): string {
  if (!change || change.state === "open") return text;
  // At first it failed, and the answer still says why
  if (change.kind === "request" && change.appliedAt !== null) return change.text;
  return withoutNothingYet(text);
}

export const CARD_LINK = "mr-auto text-[13px] font-medium text-[#2f5239] underline underline-offset-2 outline-none focus-visible:shadow-focus";

// above: the sentence over the card, which must not be repeated on it
export function ChangeCard({ change, above, chat }: { change: ChangeView; above: string; chat: AssistantChat }) {
  const { boxRef, pending, problem, click, leave } = useChange(change, { onResult: chat.putChanges, reload: chat.reloadChanges, say: chat.say });
  const { card, state, canUndo, isExpired } = change;
  const [status, tone] = pending ? (["zapisuję…", "gray"] as const) : statusOf(change);
  const title = titleOf(change);
  const rows = card.type === "change" ? card.rows : [];
  const isOff = state === "declined" || state === "undone" || (state === "failed" && !canUndo);
  const Icon = SOURCE_ICONS[card.modules[0]];
  const { color } = SOURCES[card.modules[0]];

  const isOpen = state === "open" && !isExpired;
  const buttons: { label: string; kind: Click; variant?: "ghost" | "default" | "outline" }[] =
    isWorking(change) || problem?.isConflict
      ? []
      : card.type === "choice"
        ? isOpen
          ? card.options.map(({ label }, i) => ({ label, kind: i }))
          : []
        : canUndo
          ? [{ label: "Cofnij", kind: "undo" }]
          : isOpen
            ? [{ label: "Nie teraz", kind: "decline", variant: "ghost" }, { label: "Zastosuj", kind: "apply", variant: "default" }]
            : state === "declined" && !isExpired
              ? [{ label: "Jednak zastosuj", kind: "apply" }]
              : state === "undone" && !isExpired
                ? [{ label: "Przywróć zmianę", kind: "redo" }]
                : [];
  const reason = change.note ?? (state === "open" ? withoutNothingYet(change.text) : null);
  const notes = [
    ...(problem ? [] : reason && !above.includes(reason) ? [reason] : []),
    ...(card.type === "choice" && isOpen ? card.options.flatMap(({ label, note }) => (note ? [`${label}: ${note}`] : [])) : []),
  ];
  const link = card.type === "change" && state === "applied" && !problem ? card.link : null;

  return (
    <div ref={boxRef} role="group" aria-label={title} aria-busy={pending || isWorking(change)} tabIndex={-1} className="mt-1 overflow-hidden rounded-[10px] border border-input bg-white shadow-[0_1px_2px_rgba(0,0,0,.05)] outline-none focus-visible:shadow-focus">
      <div className="flex min-h-12 items-center gap-2.5 py-2 pr-3.5 pl-2.5">
        <span aria-hidden="true" className="grid size-7 flex-none place-items-center rounded-[7px]" style={{ color, background: `color-mix(in srgb, ${color} 14%, #fff)` }}>
          <Icon size={14} />
        </span>
        <b className="min-w-0 flex-1 text-sm leading-5 font-medium break-words">{title}</b>
        <Pill tone={tone} dot>
          {status}
        </Pill>
      </div>
      {rows.map(([name, before, after], i) => (
        <div key={i} className={cn("flex min-h-10 items-center gap-2.5 border-t border-border px-3.5 py-1.5 text-[13.5px] leading-5", isOff && "opacity-60")}>
          <span className="min-w-[35%] flex-1 break-words">{name}</span>
          {before && (
            <>
              <span className="min-w-0 font-mono text-[12.5px] break-words text-[#6b6b73]">{before}</span>
              <ArrowRight size={14} aria-hidden="true" className="flex-none text-[#6b6b73]" />
              <span className="sr-only">na</span>
            </>
          )}
          <span className={cn("min-w-0 text-right font-mono text-[12.5px] break-words text-[#1d3527]", isOff ? "line-through" : "font-medium")}>{after}</span>
        </div>
      ))}
      {(problem || notes.length > 0 || link || buttons.length > 0) && (
        <div className="flex min-h-12 flex-wrap items-center justify-end gap-2 border-t border-border bg-[#fafaf9] py-2 pr-2.5 pl-3.5">
          {problem && (
            <p role="alert" className="m-0 flex-[1_1_240px] text-[12.5px] leading-[18px] text-[#7a271a]">
              {problem.message}
            </p>
          )}
          {notes.length > 0 && (
            <div className="flex-[1_1_240px] text-[12.5px] leading-[18px] text-[#52525b]">
              {notes.map((note) => (
                <p key={note} className="m-0">
                  {note}
                </p>
              ))}
            </div>
          )}
          {link && (
            <Link href={link.href} className={CARD_LINK}>
              {link.label}
            </Link>
          )}
          {problem?.isConflict && (
            <>
              <Button type="button" size="sm" variant="ghost" onClick={() => void click("force")} className="text-[13.5px]">
                Cofnij mimo to
              </Button>
              {/* Where "Cofnij" was, so an impatient second click does no harm */}
              <Button type="button" size="sm" variant="outline" onClick={leave} className="bg-white text-[13.5px]">
                Zostaw
              </Button>
            </>
          )}
          {buttons.map(({ label, kind, variant = "outline" }) => (
            <Button key={label} type="button" size="sm" variant={variant} disabled={pending} onClick={() => void click(kind)} className={cn("h-auto min-h-8 py-1 text-[13.5px] whitespace-normal", variant === "outline" && "bg-white")}>
              {label}
            </Button>
          ))}
        </div>
      )}
    </div>
  );
}
