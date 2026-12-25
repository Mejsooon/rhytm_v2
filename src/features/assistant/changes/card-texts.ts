// What a card says about itself, the same in Rozmowy and in Settings. Only "applied" may say that something is done.
import { plPlural } from "@/features/sport/model";
import type { ChangeView } from "./change-store";
import { countOf, type ChangeCard } from "./cards";

export type Tone = "ok" | "warn" | "gray";

export const isWorking = ({ state }: Pick<ChangeView, "state">) => state === "applying" || state === "undoing";

// Read from the title: not every deletion row says "w Koszu"
// Deleting always waits for a choice, and the other button says where the thing goes
export const isDeletion = ({ card }: Pick<ChangeView, "card">) => card.type === "change" && card.openTitle.startsWith("Usunąć");

export function statusOf({ card, kind, state, chosen, isFilled }: ChangeView): [text: string, tone: Tone] {
  switch (state) {
    case "applying":
      return ["zapisuję…", "gray"];
    case "undoing":
      return ["cofam…", "gray"];
    case "applied":
      return [isFilled ? "zapisane" : kind === "choice" ? "wybrane" : kind === "proposal" ? "zastosowane" : "zrobione", "ok"];
    case "declined":
      return kind === "choice" && chosen !== null ? ["wybrane", "ok"] : ["nic nie zmieniłem", "gray"];
    case "undone":
      return ["cofnięte", "gray"];
    case "failed":
      return ["nie udało się", "warn"];
    default:
      return [card.type === "fill" ? "czekam na Ciebie" : kind === "choice" || isDeletion({ card }) ? "czekam na wybór" : "nic jeszcze nie zmieniłem", "gray"];
  }
}

export function titleOf({ card, state }: ChangeView): string {
  if (card.type !== "change") return card.title;
  if (state === "applied") return card.title;
  if (state !== "undone" && state !== "undoing") return card.openTitle;
  // The common title of a few changes says "Zrobione"
  return countOf(card) > 1 ? plPlural(countOf(card), "zmiana", "zmiany", "zmian") : card.title;
}

// For screen readers: "Blok przesunięty, zrobione"
export const spoken = (change: ChangeView) => `${titleOf(change)}${titleOf(change).endsWith("?") ? "" : ","} ${statusOf(change)[0]}`;

// "Bieg regeneracyjny: czw. 7:00 → jutro 7:30", in one line
export const rowsText = (rows: ChangeCard["rows"]) => rows.map(([name, before, after]) => `${name}: ${[before, after].filter(Boolean).join(" → ")}`).join("; ");

// Also in the middle: "… Najpierw ta jedna zmiana, reszta czeka." may follow
export const withoutNothingYet = (text: string) => text.replace(/\s*Nic się jeszcze nie zmieniło\.(?=\s|$)/, "").trim();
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
