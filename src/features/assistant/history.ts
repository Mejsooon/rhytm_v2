import type { SourceKey } from "./sources";

// A row of assistant_messages. Users can edit their own rows, so role, status and sources can be anything.
export type StoredMessage = { role: string; status: string; text: string; sources: string[] };
export type HistoryMessage = { role: "user" | "assistant"; text: string };

export const MAX_HISTORY_MESSAGES = 12;

// allowed: the sources the user lets the assistant read now; withdrawing consent also works for older answers
export function historyForModel(messages: StoredMessage[], allowed: SourceKey[]): HistoryMessage[] {
  const history: HistoryMessage[] = [];
  // From the newest, so that a long conversation is not cleaned only to be dropped
  for (let i = messages.length - 1; i >= 0 && history.length < MAX_HISTORY_MESSAGES; i--) {
    const { role, status, text, sources } = messages[i];
    if (role === "user") {
      if (text.trim()) history.push({ role, text });
    } else if (role === "assistant" && status === "done" && sources.every((s) => (allowed as string[]).includes(s))) {
      const plain = text.replace(/ ?\[\[[^[\]]*\]\]/g, "").trim();
      if (plain) history.push({ role, text: plain });
    }
  }
  return history.reverse();
}
