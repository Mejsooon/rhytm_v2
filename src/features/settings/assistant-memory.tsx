"use client";

// "Co o Tobie pamiętam": forgetting deletes at once on the server, and "Cofnij" stores the same things again
import * as React from "react";
import { usePathname, useRouter } from "next/navigation";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { editMemory, forgetMemories, forgetMemory, restoreMemories } from "@/features/assistant/actions";
import { useHealthConsent } from "@/features/health/health-gate";
import { localDate } from "@/features/assistant/chat-texts";
import type { ChatClock } from "@/features/assistant/conversation-groups";
import { MAX_MEMORY_CHARS, type MemoryView } from "@/features/assistant/memory/memory-store";
import { plPlural } from "@/features/sport/model";
import { shortDay } from "@/features/sport/week-model";
import type { ActionResult } from "@/lib/action-result";
import { useTrackSave } from "./autosave";
import { BTN_S, Foot, Row, RowError, Section } from "./section";

type Clock = Pick<ChatClock, "timezone" | "today">;
// What a click here has made of a thing. It wins over the data of the page, which can be older.
type Shown = { memory: MemoryView; isForgotten: boolean };
// saving: the number of the save on its way, so an earlier one does not settle a later click
type Change = Shown & { saving: number | null };

const SAVE_ERROR = "Nie udało się zapisać. Spróbuj ponownie.";
const GHOST = "h-8 px-3 text-[13.5px]";

function sourceOf({ conversationTitle, createdAt }: MemoryView, { timezone, today }: Clock): string {
  const date = localDate(createdAt, timezone);
  return `${conversationTitle === null ? "z usuniętej rozmowy" : `z rozmowy „${conversationTitle}”`} · ${date >= today ? "dziś" : shortDay(date)}`;
}

function MemoryItem({ memory, isForgotten, clock, onEdit, onForget, onRestore }: Shown & { clock: Clock; onEdit: (text: string) => Promise<boolean>; onForget: () => void; onRestore: () => void }) {
  // null = not being corrected
  const [draft, setDraft] = React.useState<string | null>(null);
  const [pending, startTransition] = React.useTransition();
  const editRef = React.useRef<HTMLButtonElement>(null);
  const { text } = memory;

  function stop() {
    setDraft(null);
    // Its button comes back with the next render
    setTimeout(() => editRef.current?.focus());
  }
  // The field stays open until it is saved, so a failed save does not lose what was typed
  function save(e: React.FormEvent) {
    e.preventDefault();
    const next = draft!.trim();
    if (!next || next === text) return stop();
    if (pending) return;
    startTransition(async () => {
      if (await onEdit(next)) stop();
    });
  }

  if (draft !== null && !isForgotten) {
    return (
      <form onSubmit={save} aria-busy={pending} className="flex min-h-14 items-center gap-4 border-t border-black/[.07] px-6 py-2">
        <Input
          autoFocus
          aria-label="Popraw zapamiętaną rzecz"
          value={draft}
          maxLength={MAX_MEMORY_CHARS}
          readOnly={pending}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Escape" && !pending) stop();
          }}
          className="h-8 min-w-0 flex-1 rounded-[6px] border-black/10 bg-white px-2.5 text-[13.5px] shadow-xs md:text-[13.5px]"
        />
        <div className="flex flex-none items-center gap-2">
          <Button type="button" variant="ghost" className={GHOST} disabled={pending} onClick={stop}>
            Anuluj
          </Button>
          <Button type="submit" className={GHOST} aria-disabled={pending}>
            Zapisz
          </Button>
        </div>
      </form>
    );
  }
  return (
    <Row
      title={<span className={isForgotten ? "whitespace-normal text-muted-foreground line-through" : "whitespace-normal"}>{text}</span>}
      description={isForgotten ? "zapomniane · możesz cofnąć do wyjścia z Ustawień" : sourceOf(memory, clock)}
    >
      {!isForgotten && (
        <Button key="edit" ref={editRef} variant="ghost" className={GHOST} aria-label={`Popraw: ${text}`} onClick={() => setDraft(text)}>
          Popraw
        </Button>
      )}
      <Button key="forget" variant="outline" className={BTN_S} aria-label={`${isForgotten ? "Cofnij" : "Zapomnij"}: ${text}`} onClick={isForgotten ? onRestore : onForget}>
        {isForgotten ? "Cofnij" : "Zapomnij"}
      </Button>
    </Row>
  );
}

// isOn: the switch, false also without a consent
export function AssistantMemory({ memories, isOn, hasConsent, clock }: { memories: MemoryView[]; isOn: boolean; hasConsent: boolean; clock: Clock }) {
  const { refresh } = useRouter();
  const health = useHealthConsent();
  const track = useTrackSave();
  const [changes, setChanges] = React.useState<Record<string, Change>>({});
  const [error, setError] = React.useState("");
  const [seen, setSeen] = React.useState(memories);
  // New data of the page has everything that was saved, except what was forgotten here
  if (seen !== memories) {
    setSeen(memories);
    setChanges((all) => Object.fromEntries(Object.entries(all).filter(([, c]) => c.isForgotten || c.saving !== null)));
  }
  // Next keeps the left screen in <Activity>, and other tabs are still Settings
  const isInSettings = usePathname().startsWith("/ustawienia");
  if (!isInSettings && Object.keys(changes).length > 0) setChanges({});

  const shown: Shown[] = [...new Map([...memories.map((memory): [string, Shown] => [memory.id, { memory, isForgotten: false }]), ...Object.entries(changes)]).values()].sort((a, b) => {
    const [x, y] = [`${a.memory.createdAt} ${a.memory.id}`, `${b.memory.createdAt} ${b.memory.id}`];
    return x < y ? 1 : -1;
  });
  const live = shown.filter((s) => !s.isForgotten);

  const saves = React.useRef(0);
  // Shown at once; a failed save goes back. Next sends server actions one after another, so quick clicks keep their order.
  async function change(rows: Shown[], save: () => Promise<ActionResult>): Promise<boolean> {
    const number = ++saves.current;
    const before = new Map(shown.map((s) => [s.memory.id, s]));
    setError("");
    setChanges((all) => ({ ...all, ...Object.fromEntries(rows.map((row) => [row.memory.id, { ...row, saving: number }])) }));
    const settle = (of: (change: Change) => Shown) =>
      setChanges((all) => Object.fromEntries(Object.entries(all).map(([id, c]) => [id, c.saving === number ? { ...of(c), saving: null } : c])));
    const result = await track(save()).catch(() => null);
    if (result?.ok) {
      settle((saved) => saved);
      return true;
    }
    settle(({ memory }) => before.get(memory.id)!);
    setError(result?.message ?? SAVE_ERROR);
    // The reply could have been lost, or another window has changed it
    refresh();
    return false;
  }
  const forget = (rows: Shown[], save: () => Promise<ActionResult>) => void change(rows.map(({ memory }) => ({ memory, isForgotten: true })), save);
  const restore = (rows: Shown[]) => void change(rows.map(({ memory }) => ({ memory, isForgotten: false })), () => restoreMemories(rows.map((r) => r.memory)));

  return (
    <Section
      testId="assistant-memory-card"
      nr="08"
      title="Co o Tobie pamiętam"
      name="Pamięć"
      description="Krótkie rzeczy z rozmów, które asystent bierze pod uwagę później. Każdą możesz poprawić albo usunąć."
      meta={live.length > 0 ? plPlural(live.length, "rzecz", "rzeczy", "rzeczy") : "nic nie pamiętam"}
    >
      {!isOn && (
        <Row
          title="Pamięć jest wyłączona"
          description={`${shown.length > 0 ? "Te rzeczy zostają zapisane, ale asystent z nich nie korzysta." : "Asystent niczego nie zapamiętuje."} ${!hasConsent ? "Najpierw potrzebuje Twojej zgody." : health ? "Włączysz ją wyżej." : "Działa tylko ze zgodą na dane o zdrowiu, w zakładce Konto."}`}
        />
      )}
      <RowError>{error}</RowError>
      {shown.map((row) => (
        <MemoryItem
          key={row.memory.id}
          memory={row.memory}
          isForgotten={row.isForgotten}
          clock={clock}
          onEdit={(text) => change([{ memory: { ...row.memory, text }, isForgotten: false }], () => editMemory(row.memory.id, text))}
          onForget={() => forget([row], () => forgetMemory(row.memory.id))}
          onRestore={() => restore([row])}
        />
      ))}
      <Foot text="Ze snu i zdrowia zapamiętuję tylko to, co powiesz mi wprost">
        {shown.length > 0 && (
          <Button variant="outline" className={BTN_S} onClick={() => (live.length > 0 ? forget(live, () => forgetMemories(live.map((s) => s.memory.id))) : restore(shown))}>
            {live.length > 0 ? "Zapomnij wszystko" : "Przywróć wszystko"}
          </Button>
        )}
      </Foot>
    </Section>
  );
}
