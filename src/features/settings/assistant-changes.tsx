"use client";

// "Ostatnie zmiany": what the assistant changed within 30 days, with the same undoing as on the cards in Rozmowy
import * as React from "react";
import { useRouter } from "next/navigation";

import { addDays } from "@/features/calendar/view-range";
import { listChanges } from "@/features/assistant/changes/change-actions";
import type { ChangeView } from "@/features/assistant/changes/change-store";
import { isWorking, rowsText, titleOf as cardTitle } from "@/features/assistant/changes/card-texts";
import { useChange, type Click } from "@/features/assistant/changes/use-change";
import { localDate } from "@/features/assistant/chat-texts";
import type { ChatClock } from "@/features/assistant/conversation-groups";
import { plPlural } from "@/features/sport/model";
import { shortDay } from "@/features/sport/week-model";
import { localClock } from "@/features/travel/model";
import { formatClockTime } from "@/lib/time/timezones";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { BTN_S, Row, Section } from "./section";

type Clock = Pick<ChatClock, "timezone" | "today" | "clock">;

// "Jutro" on an older card is another day than tomorrow
function titleOf(change: ChangeView, { timezone, today }: Clock): string {
  const { card, createdAt } = change;
  if (card.type !== "change") return card.title;
  const made = localDate(createdAt, timezone);
  const days = ["wczoraj", "dziś", "jutro"];
  const dated = (text: string) => (made === today ? text : text.replace(/^(wczoraj|dziś|jutro)(?=\s|$)/, (word) => shortDay(addDays(made, days.indexOf(word) - 1))));
  // The title first: "Termin zmieniony", because a name and two dates do not say what they are
  return `${cardTitle(change)} · ${rowsText(card.rows.map(([name, before, after]) => [name, dated(before), dated(after)]))}`;
}

function detailsOf({ state, kind, appliedAt, createdAt, isFilled }: ChangeView, { timezone, today, clock }: Clock): string {
  if (state === "undone") return "cofnięte · wróciło jak było";
  if (state === "applying") return "zapisuję…";
  if (state === "undoing") return "cofam…";
  const { today: date, nowMin } = localClock(timezone, new Date(appliedAt ?? createdAt));
  const when = date >= today ? `dziś, ${formatClockTime(Math.floor(nowMin / 60), nowMin % 60, clock)}` : shortDay(date);
  return `${when} · ${state === "failed" ? "nie udało się do końca" : isFilled ? "uzupełnione przez Ciebie" : kind === "proposal" ? "propozycja, zastosowana przez Ciebie" : "na Twoją prośbę"}`;
}

function ChangeRow({ change, clock, ...callbacks }: { change: ChangeView; clock: Clock } & Parameters<typeof useChange>[1]) {
  const { boxRef, pending, problem, click, leave } = useChange(change, callbacks);
  const title = titleOf(change, clock);
  const button: { label: string; kind: Click } | null = isWorking(change) || problem?.isConflict ? null : change.canUndo ? { label: "Cofnij", kind: "undo" } : change.state === "undone" && !change.isExpired ? { label: "Przywróć", kind: "redo" } : null;
  const message = problem?.message ?? change.note;
  return (
    <div ref={boxRef} role="group" aria-label={title} aria-busy={pending || isWorking(change)} tabIndex={-1} className="outline-none focus-visible:shadow-focus-inset">
      <Row title={<span title={title}>{title}</span>} description={detailsOf(change, clock)}>
        {button && (
          <Button variant="outline" className={BTN_S} aria-label={`${button.label}: ${title}`} disabled={pending} onClick={() => void click(button.kind)}>
            {button.label}
          </Button>
        )}
      </Row>
      {message && (
        <div className="flex flex-wrap items-center justify-end gap-2 bg-[#fafaf9] px-6 py-2">
          <p role={problem ? "alert" : undefined} className={cn("m-0 flex-[1_1_240px] text-[12.5px] leading-[18px]", problem ? "text-[#7a271a]" : "text-[#52525b]")}>
            {message}
          </p>
          {problem?.isConflict && (
            <>
              <Button variant="ghost" className="h-8 px-3 text-[13.5px]" onClick={() => void click("force")}>
                Cofnij mimo to
              </Button>
              <Button variant="outline" className={BTN_S} onClick={leave}>
                Zostaw
              </Button>
            </>
          )}
        </div>
      )}
    </div>
  );
}

export function RecentChanges({ changes, clock }: { changes: ChangeView[]; clock: Clock }) {
  const { refresh } = useRouter();
  const [loaded, setLoaded] = React.useState(changes);
  const [shown, setShown] = React.useState(changes);
  const [said, setSaid] = React.useState("");
  // New data of the page
  if (loaded !== changes) {
    setLoaded(changes);
    setShown(changes);
  }
  // A list read before the last click may be older than its reply
  const clicks = React.useRef(0);
  const reload = React.useCallback(async () => {
    const before = clicks.current;
    const result = await listChanges().catch(() => null);
    if (result?.ok && clicks.current === before) setShown(result.changes);
  }, []);
  React.useEffect(() => {
    const onFocus = () => void reload();
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [reload]);
  React.useEffect(() => {
    if (!said) return;
    const timer = setTimeout(() => setSaid(""), 2500);
    return () => clearTimeout(timer);
  }, [said]);

  function onResult(change: ChangeView) {
    clicks.current++;
    setShown((list) => list.map((c) => (c.id === change.id ? change : c)));
    // Also the other screens, which show the plan
    if (change.state !== shown.find((c) => c.id === change.id)?.state) refresh();
  }

  return (
    <Section
      testId="assistant-recent-card"
      nr="06"
      title="Ostatnie zmiany"
      description="Wszystko, co asystent zmienił, z ostatnich 30 dni. Każdą zmianę możesz stąd cofnąć."
      meta={plPlural(shown.length, "zmiana", "zmiany", "zmian")}
    >
      <span role="status" className="sr-only">
        {said}
      </span>
      {shown.length === 0 ? (
        <Row title="Brak zmian" description="Gdy asystent coś zmieni, zobaczysz to tutaj i w rozmowie." />
      ) : (
        <div className="max-h-[560px] overflow-auto rounded-b-[12px]">
          {shown.map((change) => (
            <ChangeRow key={change.id} change={change} clock={clock} onResult={onResult} reload={reload} say={setSaid} />
          ))}
        </div>
      )}
    </Section>
  );
}
