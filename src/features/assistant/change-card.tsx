"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowRight } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Pill } from "@/features/settings/section";
import { cn } from "@/lib/utils";
import { isDeletion, isWorking, statusOf, titleOf } from "./changes/card-texts";
import type { ChangeView } from "./changes/change-store";
import type { GapKind } from "./changes/fill";
import { useChange, type Click } from "./changes/use-change";
import type { ChatClock } from "./conversation-groups";
import { FillRows, readDraft, type Draft } from "./fill-rows";
import { MenuChangeCard } from "./menu-card";
import { SOURCE_ICONS } from "./source-icons";
import { SOURCES, type SourceKey } from "./sources";
import type { AssistantChat } from "./use-assistant-chat";

// The icon and the colour
const GAP_SOURCES: Record<GapKind, SourceKey> = { due: "projects", blocks: "calendar", habits: "habits", nights: "sleep" };

// Also in the middle: "… Najpierw ta jedna zmiana, reszta czeka." may follow
const withoutNothingYet = (text: string) => text.replace(/\s*Nic się jeszcze nie zmieniło\.(?=\s|$)/, "").trim();
// The sentence over a card is from before the click
export function textOver(text: string, change: ChangeView | undefined): string {
  if (!change || change.state === "open") return text;
  if (change.kind === "request" && change.appliedAt !== null) {
    // Cards from before the agent have a sentence of their own. Without one the answer stays, unless the change failed at
    // first: then the server has put the reason in its place, which is no longer true.
    return change.text || (text.includes("Nic się nie zmieniło.") ? "" : text);
  }
  return withoutNothingYet(text);
}

export const CARD_LINK = "mr-auto text-[13px] font-medium text-[#2f5239] underline underline-offset-2 outline-none focus-visible:shadow-focus";

type CardProps = { change: ChangeView; above: string; chat: AssistantChat; clock: ChatClock; isOld?: boolean };
// above: the sentence over the card, which must not be repeated on it
export const ChangeCard = (props: CardProps) => (props.change.menu ? <MenuChangeCard {...props} /> : <PlanChangeCard {...props} />);

function PlanChangeCard({ change, above, chat, clock }: CardProps) {
  const { boxRef, pending, problem, click, leave } = useChange(change, { onResult: chat.putChanges, reload: chat.reloadChanges, say: chat.say });
  const { card, state, canUndo, isExpired } = change;
  // Here and not in the rows, which are gone while another card is shown in their place
  const [draft, setDraft] = useState<Draft>({});
  const [isReopened, setIsReopened] = useState(false);
  const fill = card.type === "fill" && !isExpired && (state !== "declined" || isReopened) ? card : null;
  const { values, isBroken } = readDraft(draft);
  const [status, tone] = pending ? (["zapisuję…", "gray"] as const) : statusOf(fill && state === "declined" ? { ...change, state: "open" } : change);
  const title = titleOf(change);
  const rows = card.type === "change" ? card.rows : [];
  const isOff = state === "declined" || state === "undone" || (state === "failed" && !canUndo);
  const source = card.type === "fill" ? GAP_SOURCES[card.gap] : card.modules[0];
  const Icon = SOURCE_ICONS[source];
  const { color } = SOURCES[source];

  const isOpen = state === "open" && !isExpired;
  const isDelete = isDeletion(change);
  const buttons: { label: string; kind: Click; variant?: "ghost" | "default" | "outline" }[] =
    isWorking(change) || problem?.isConflict || card.type === "fill"
      ? []
      : card.type === "choice"
        ? isOpen
          ? card.options.map(({ label }, i) => ({ label, kind: i }))
          : []
        : canUndo
          ? [{ label: "Cofnij", kind: "undo" }]
          : isOpen
            ? isDelete
              ? [{ label: "Nie usuwaj", kind: "decline", variant: "ghost" }, { label: "Przenieś do Kosza", kind: "apply", variant: "default" }]
              : [{ label: "Nie teraz", kind: "decline", variant: "ghost" }, { label: "Zastosuj", kind: "apply", variant: "default" }]
            : state === "declined" && !isExpired
              ? [{ label: isDelete ? "Jednak usuń" : "Jednak zastosuj", kind: "apply" }]
              : state === "undone" && !isExpired
                ? [{ label: "Przywróć zmianę", kind: "redo" }]
                : [];
  const reason = change.note ?? (state === "open" ? withoutNothingYet(change.text) : null);
  const notes = [
    ...(fill ? [`${card.type === "fill" && card.total > card.rows.length ? `Pokazane ${card.rows.length} z ${card.total}. ` : ""}${isBroken ? "Wpisz obie godziny, np. 23:30 i 7:00, albo wyczyść pole." : "Puste zostaną bez zmian."}`] : []),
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
      {fill && <FillRows card={fill} draft={draft} onChange={setDraft} disabled={pending} clock={clock} />}
      {(problem || card.type === "fill" || notes.length > 0 || link || buttons.length > 0) && (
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
          {fill && (
            <>
              {state !== "failed" && (
                <Button type="button" size="sm" variant="ghost" disabled={pending} onClick={() => (isReopened ? setIsReopened(false) : void click("decline"))} className="text-[13.5px]">
                  Nie teraz
                </Button>
              )}
              <Button type="button" size="sm" disabled={pending || isBroken || values.length === 0} onClick={() => void click(values)} className="text-[13.5px]">
                {`Zapisz (${values.length})`}
              </Button>
            </>
          )}
          {card.type === "fill" && !fill && !isExpired && (
            <Button type="button" size="sm" variant="outline" disabled={pending} onClick={() => setIsReopened(true)} className="bg-white text-[13.5px]">
              Jednak uzupełnij
            </Button>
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
