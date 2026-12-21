"use client";

// The assistant comes back to something: at most one card a day, under the header
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { History } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { answerReturn, endReturn, postponeReturn } from "@/features/assistant/actions";
import type { DailyCard } from "@/features/assistant/returns/shown-card";
import type { ActionResult } from "@/lib/action-result";
import type { ReturnCardData } from "./load-return-card";

const SAVE_ERROR = "Nie udało się zapisać. Spróbuj ponownie.";
const BTN = "h-8 px-3 text-[13.5px]";
// The card pushes the page down, so it waits until nobody is aiming at anything
const QUIET_MS = 1000;
const INPUT_EVENTS = ["pointermove", "pointerdown", "pointerup", "pointercancel", "wheel", "keydown"];

function labelOf({ kind, since }: DailyCard): string {
  if (kind === "data") return "Asystent · uzbierało się";
  if (kind === "review") return "Asystent · przegląd nawyków";
  if (kind === "resume") return "Asystent · wracam do odłożonego nawyku";
  return `Asystent · wracam do ustalenia z ${Number(since.slice(8, 10))}.${since.slice(5, 7)}`;
}

// Not a server action, because that would hold up the clicks
async function prepareCard(): Promise<DailyCard | null> {
  let lastInput = 0;
  const onInput = (e: Event) => {
    // A held button (a drag) lasts until it is let go
    lastInput = "buttons" in e && Number(e.buttons) > 0 ? Infinity : Date.now();
  };
  for (const type of INPUT_EVENTS) window.addEventListener(type, onInput, { capture: true, passive: true });
  try {
    const response = await fetch("/api/rozmowy/powrot", { method: "POST", headers: { "content-type": "application/json" }, body: "{}" });
    const card = response.ok ? ((await response.json()) as { card: DailyCard | null }).card : null;
    while (card && Date.now() - lastInput < QUIET_MS) await new Promise((resolve) => setTimeout(resolve, 200));
    return card;
  } catch {
    return null;
  } finally {
    for (const type of INPUT_EVENTS) window.removeEventListener(type, onInput, { capture: true });
  }
}

// Mounted with the day as the key: a card put off until tomorrow keeps its id
export function ReturnCard({ data }: { data: ReturnCardData }) {
  const { refresh } = useRouter();
  const [fetched, setFetched] = useState<DailyCard | null>(null);
  const [closedId, setClosedId] = useState<string | null>(null);
  const [seen, setSeen] = useState(data);
  // Newer data of the page knows the card too, and also that it was closed elsewhere. While it still says that a card may
  // be prepared, it was read before the fetched one was there.
  if (seen !== data) {
    setSeen(data);
    if (data.card || !data.mayPrepare) setFetched(null);
  }
  const current = data.card ?? fetched;
  const card = current?.id === closedId ? null : current;

  // State and refs outlive <Activity>, effects do not: coming back asks no second time
  const isAsked = useRef(false);
  const shouldAsk = data.mayPrepare && !data.card;
  useEffect(() => {
    if (!shouldAsk || isAsked.current) return;
    isAsked.current = true;
    void prepareCard().then(setFetched);
  }, [shouldAsk]);

  const statusRef = useRef<HTMLSpanElement>(null);
  function hide(id: string) {
    // The buttons go away together with the focus
    statusRef.current?.focus({ preventScroll: true });
    setClosedId(id);
  }
  async function settle(saving: Promise<ActionResult | null>, said?: string) {
    const result = await saving.catch(() => null);
    if (result?.ok) {
      if (said) toast(said);
      return;
    }
    setClosedId(null);
    toast.error(result?.message ?? SAVE_ERROR);
    // It could have been closed in another window
    refresh();
  }
  function close(save: (id: string) => Promise<ActionResult>, said: string) {
    if (!card) return;
    hide(card.id);
    void settle(save(card.id), said);
  }
  // Also for a new tab. The link must stay in the page until the browser has followed it.
  async function answer() {
    if (!card) return;
    const saving = answerReturn(card.id).catch(() => null);
    await new Promise((resolve) => setTimeout(resolve));
    hide(card.id);
    await settle(saving);
  }

  return (
    <>
      <span ref={statusRef} role="status" tabIndex={-1} className="sr-only">
        {card && card === fetched ? `${labelOf(card)}. ${card.lead}` : ""}
      </span>
      {card && (
        <section
          key={card.id}
          aria-label={labelOf(card)}
          data-testid="return-card"
          className="grid animate-[rh-rise_.5s_cubic-bezier(.16,1,.3,1)_both] grid-cols-[auto_minmax(0,1fr)_auto] items-start gap-4 rounded-[12px] border border-brand/30 bg-[#f6f9f6] px-5 py-[18px] shadow-xs [animation-delay:20ms]"
        >
          <span aria-hidden="true" className="grid size-8 place-items-center rounded-lg bg-[#eef4ef] text-[#2f5239]">
            <History size={16} />
          </span>
          <div className="flex min-w-0 flex-col gap-1.5 break-words">
            <span className="kk-12">:: {labelOf(card)}</span>
            <p className="m-0 text-sm leading-[21px] text-[#3f3f46]">
              <b className="font-medium text-[#18181b]">{card.lead}</b> {card.body}
            </p>
            <p className="m-0 text-[15px] leading-[21px] font-medium text-[#1d3527]">{card.question}</p>
          </div>
          <div className="flex gap-1.5 self-center">
            <Button asChild className={BTN}>
              <Link href={`/rozmowy/${card.conversationId}`} onClick={() => void answer()} onAuxClick={(e) => void (e.button === 1 && answer())}>
                Odpowiedz
              </Link>
            </Button>
            <Button variant="ghost" className={BTN} onClick={() => close(postponeReturn, "Wrócę do tego jutro")}>
              Jutro
            </Button>
            <Button variant="ghost" className={BTN} onClick={() => close(endReturn, "Nie będę do tego wracać")}>
              Nie wracaj do tego
            </Button>
          </div>
        </section>
      )}
    </>
  );
}
