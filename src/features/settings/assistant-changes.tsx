"use client";

// "Ostatnie zmiany": what the assistant changed within 30 days, with the same undoing as on the cards in Rozmowy
import * as React from "react";
import { useRouter } from "next/navigation";

import { listChanges } from "@/features/assistant/changes/change-actions";
import type { ChangeView } from "@/features/assistant/changes/change-store";
import { isWorking } from "@/features/assistant/changes/card-texts";
import { buttonOf, detailParts, titleParts } from "@/features/assistant/changes/recent-texts";
import { useChange } from "@/features/assistant/changes/use-change";
import type { ChatClock } from "@/features/assistant/conversation-groups";
import { plPlural } from "@/features/sport/model";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { BTN_S, Row, Section } from "./section";

type Clock = Pick<ChatClock, "timezone" | "today" | "clock">;

function ChangeRow({ change, clock, ...callbacks }: { change: ChangeView; clock: Clock } & Parameters<typeof useChange>[1]) {
  const { boxRef, pending, problem, click, leave } = useChange(change, callbacks);
  const title = titleParts(change, clock).join(" · ");
  const button = problem?.isConflict ? null : buttonOf(change);
  const message = problem?.message ?? change.note;
  return (
    <div ref={boxRef} role="group" aria-label={title} aria-busy={pending || isWorking(change)} tabIndex={-1} className="outline-none focus-visible:shadow-focus-inset">
      <Row title={<span title={title}>{title}</span>} description={detailParts(change, clock).join(" · ")}>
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
