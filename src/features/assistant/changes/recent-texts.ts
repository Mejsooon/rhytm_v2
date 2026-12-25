// What the list of the last changes says about each one, the same in Settings on the web and on the phone
import { addDays } from "@/features/calendar/view-range";
import { shortDay } from "@/features/sport/week-model";
import { localClock } from "@/features/travel/model";
import { formatClockTime } from "@/lib/time/timezones";
import { localDate } from "../chat-texts";
import type { ChatClock } from "../conversation-groups";
import { rowsText, titleOf as cardTitle } from "./card-texts";
import type { ChangeView } from "./change-store";

type Clock = Pick<ChatClock, "timezone" | "today" | "clock">;

// The title first: "Termin zmieniony", because a name and two dates do not say what they are.
// "Jutro" on an older card is another day than tomorrow.
export function titleParts(change: ChangeView, { timezone, today }: Clock): string[] {
  const { card, createdAt } = change;
  if (card.type !== "change") return [card.title];
  const made = localDate(createdAt, timezone);
  const days = ["wczoraj", "dziś", "jutro"];
  const dated = (text: string) => (made === today ? text : text.replace(/^(wczoraj|dziś|jutro)(?=\s|$)/, (word) => shortDay(addDays(made, days.indexOf(word) - 1))));
  return [cardTitle(change), rowsText(card.rows.map(([name, before, after]) => [name, dated(before), dated(after)]))];
}

export function detailParts({ state, kind, appliedAt, createdAt, isFilled }: ChangeView, { timezone, today, clock }: Clock): string[] {
  if (state === "undone") return ["cofnięte", "wróciło jak było"];
  if (state === "applying") return ["zapisuję…"];
  if (state === "undoing") return ["cofam…"];
  const { today: date, nowMin } = localClock(timezone, new Date(appliedAt ?? createdAt));
  const when = date >= today ? `dziś, ${formatClockTime(Math.floor(nowMin / 60), nowMin % 60, clock)}` : shortDay(date);
  return [when, state === "failed" ? "nie udało się do końca" : isFilled ? "uzupełnione przez Ciebie" : kind === "proposal" ? "propozycja, zastosowana przez Ciebie" : "na Twoją prośbę"];
}

// The one button of the list
export function buttonOf({ canUndo, state, isExpired }: ChangeView): { label: string; kind: "undo" | "redo" } | null {
  if (state === "applying" || state === "undoing") return null;
  if (canUndo) return { label: "Cofnij", kind: "undo" };
  return state === "undone" && !isExpired ? { label: "Przywróć", kind: "redo" } : null;
}
