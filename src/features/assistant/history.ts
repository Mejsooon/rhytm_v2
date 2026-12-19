import type { SourceKey } from "./sources";

// A row of assistant_messages. Users can edit their own rows, so role, status and sources can be anything.
export type StoredMessage = { role: string; status: string; text: string; sources: string[] };
export type HistoryMessage = { role: "user" | "assistant"; text: string };

// allowed: the sources the user lets the assistant read now; withdrawing consent also works for older answers
export function historyForModel(messages: StoredMessage[], allowed: SourceKey[]): HistoryMessage[] {
  return messages.flatMap(({ role, status, text, sources }): HistoryMessage[] => {
    if (role === "user") return text.trim() ? [{ role, text }] : [];
    if (role !== "assistant" || status !== "done" || !sources.every((s) => (allowed as string[]).includes(s))) return [];
    const plain = text.replace(/ *\[\[[^\]]*\]\]/g, "").trim();
    return plain ? [{ role, text: plain }] : [];
  });
}
