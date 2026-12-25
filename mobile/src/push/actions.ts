import type { NewChange } from "~/data/changes";

export type PushData = { kind?: string; tag?: string; url?: string; sentAt?: string };
type PushAction = { id: "done" | "missed" | "later" | "skip"; label: string; laterMinutes?: number };

// The keys are the categories sent by the server (features/notifications/expo-push.ts)
export const CATEGORIES: Record<"ask" | "habit", PushAction[]> = {
  ask: [
    { id: "done", label: "Zrobiony" },
    { id: "missed", label: "Niezrobiony" },
    { id: "later", label: "Zapytaj za godzinę", laterMinutes: 60 },
  ],
  habit: [
    { id: "done", label: "Zrobiony" },
    { id: "later", label: "Przypomnij za 30 minut", laterMinutes: 30 },
    { id: "skip", label: "Dziś odpuszczam" },
  ],
};

const isoDay = (at: Date) => `${at.getFullYear()}-${String(at.getMonth() + 1).padStart(2, "0")}-${String(at.getDate()).padStart(2, "0")}`;

// What a button should save, null when nothing
export function changeOf(action: string, { tag = "", sentAt }: PushData, title: string): NewChange | null {
  const ask = tag.match(/^ask-([0-9a-f-]{36}):(\d{4}-\d{2}-\d{2})$/);
  if (ask && (action === "done" || action === "missed")) {
    return { kind: "block", blockId: ask[1], date: ask[2], title: title.replace(/^Jak poszło: (.*)\?$/, "$1"), from: { status: null, reason: null }, to: { status: action, reason: null } };
  }
  const habit = tag.match(/^habit-([0-9a-f-]{36})$/);
  if (!habit || action !== "done") return null;
  // The day it was sent: tapped after midnight it is still about yesterday.
  // shortcut: in the time zone of the phone; send the day from the server when someone travels with another zone in the settings
  const sent = sentAt ? new Date(sentAt) : new Date();
  return { kind: "habit", habitId: habit[1], date: isoDay(sent), title: title.replace(/^Pora na: /, ""), from: { done: false, amount: null }, to: { done: true, amount: null } };
}

export const laterMinutes = (action: string, { kind }: PushData) => (action === "later" && (kind === "ask" || kind === "habit") ? CATEGORIES[kind].find(({ id }) => id === "later")?.laterMinutes : undefined);
