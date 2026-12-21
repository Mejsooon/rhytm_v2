import { shortDay } from "@/features/sport/week-model";
import type { ChangeState, ChangeView } from "./changes/change-store";
import { describePlan } from "./simple/plans/describe-plan";
import { questionSchema } from "./simple/plans/question";
import { repeatsChange } from "./repeats-change";
import type { SourceKey } from "./sources";

// A row of assistant_messages. Users can edit their own rows, so role, status and sources can be anything.
export type StoredMessage = { role: string; status: string; text: string; sources: string[]; id?: string; details?: unknown };
export type HistoryMessage = { role: "user" | "assistant"; text: string };

export const MAX_HISTORY_MESSAGES = 12;

const STATE_TEXT: Record<ChangeState, string> = {
  open: "czeka na decyzję, nic się jeszcze nie zmieniło",
  applying: "jeszcze się zapisuje",
  applied: "zrobione",
  declined: "odrzucone, nic się nie zmieniło",
  undoing: "właśnie cofane",
  undone: "cofnięte",
  failed: "nie udało się",
};

// The card in one line, as it is now, without its note: that can name a thing from a source that is not attached.
// day: of the card, because its texts say "dziś" and "jutro"
function changeLine({ card, state, chosen, menu, plan }: ChangeView, day: string): string {
  const what =
    card.type === "choice"
      ? `${card.title} ${chosen === null ? card.options.map((o) => o.label).join(" / ") : `Wybrane: ${card.options[chosen]?.label}`}`
      : card.type === "fill"
        ? `${card.title}: ${card.rows.map((r) => `${r.label} (${[r.date && shortDay(r.date), r.detail].filter(Boolean).join(", ")})`).join(", ")}`
        : `${state === "applied" ? card.title : card.openTitle} ${card.rows.map(([name, before, after]) => `${name}${before && ` z: ${before}`}${after && ` na: ${after}`}`).join(", ")}`;
  const days = menu ? ` ${menu.card.days.map((d) => `${shortDay(d.date)} (${d.date}): ${d.variants[0].dishes.map(([name]) => name).join(", ")}`).join("; ")}` : "";
  const items = plan ? ` ${describePlan(plan.card, plan.picks).replaceAll("\n", "; ")}` : "";
  return `(Karta w aplikacji z dnia ${day}: ${what}${days}${items}; ${STATE_TEXT[state]})`;
}

// The model gets the cards as they are now next to its own text. The sentence that the app wrote over an older card is from
// the moment of the question, so it goes.
export function withChanges<T extends StoredMessage>(messages: T[], changes: ChangeView[], dayOf: (createdAt: string) => string): T[] {
  return messages.map((m) => {
    const own = m.id === undefined || m.role !== "assistant" ? [] : changes.filter((c) => c.messageId === m.id);
    // A card without a row: the function died before the change
    if (own.length === 0) return m.role === "assistant" && repeatsChange([{ details: m.details }]) ? { ...m, text: "(zmiana nie doszła do skutku)" } : m;
    const reason = m.text !== own[0].text ? [m.text] : [];
    return { ...m, text: [...reason, ...own.map((c) => changeLine(c, dayOf(c.createdAt)))].join("\n") };
  });
}

// The buttons are not in the text of the answer, and "Po równo" alone means nothing
function askLine(details: unknown): string {
  const { data } = questionSchema.safeParse((details as { ask?: unknown } | null | undefined)?.ask);
  return data ? `\n(Karta w aplikacji z pytaniem: ${data.title} Odpowiedzi do kliknięcia: ${data.options.join(" / ")})` : "";
}

// allowed: the sources the user lets the assistant read now; withdrawing consent also works for older answers
export function historyForModel(messages: StoredMessage[], allowed: SourceKey[]): HistoryMessage[] {
  const history: HistoryMessage[] = [];
  // From the newest, so that a long conversation is not cleaned only to be dropped
  for (let i = messages.length - 1; i >= 0 && history.length < MAX_HISTORY_MESSAGES; i--) {
    const { role, status, text, sources, details } = messages[i];
    if (role === "user") {
      if (text.trim()) history.push({ role, text });
    } else if (role === "assistant" && status === "done" && sources.every((s) => (allowed as string[]).includes(s))) {
      const plain = text.replace(/ ?\[\[[^[\]]*\]\]/g, "").trim();
      if (plain) history.push({ role, text: `${plain}${askLine(details)}` });
    }
  }
  return history.reverse();
}
