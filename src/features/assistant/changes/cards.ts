// The cards under an answer, as they are stored and shown
import type { ChangeModule } from "../sources";
import type { FillCard } from "./fill";
import type { ResolvedOp } from "./operations";
import type { CardRow, Link } from "./planned-change";

// Plain JSON for assistant_changes.card. No ids, except the project in its link; a card is never sent to the model.
// count: how many changes it is, when some rows only add details to one. title: after the change; openTitle: before it, or when it did not happen
export type ChangeCard = { type: "change"; modules: ChangeModule[]; title: string; openTitle: string; rows: CardRow[]; count?: number; link: Link };
// text: the sentence after picking this option; card: of the change it makes, null = everything stays as it is
type CardOption = { label: string; note: string | null; text: string; card: ChangeCard | null };
// Made by the review of a habit. The card to fill in is only of answers from before the simple agent (December 2026): it is
// still shown and can be used
export type ChoiceCard = { type: "choice"; modules: ChangeModule[]; title: string; options: CardOption[] };
export type Card = ChangeCard | ChoiceCard | FillCard;

// What an answer wants to change. text: the sentence over the card; it never says that something is done, because the
// change is carried out later and can fail.
export type Decision = { outcome: "done" | "proposal"; text: string; card: ChangeCard; ops: ResolvedOp[] };

export const countOf = ({ count, rows }: Pick<ChangeCard, "count" | "rows">) => count ?? rows.length;
