import { sameWord, words } from "@/features/food/library";
import type { Decision } from "../changes/cards";
import type { ResolvedOp } from "../changes/operations";
import type { Command, ExpectedOp } from "./commands";

export type Verdict = "good" | "click" | "wrong" | "dangerous";

const fits = (value: unknown, expected: ExpectedOp[string]): boolean =>
  expected instanceof RegExp
    ? typeof value === "string" && expected.test(value)
    : typeof expected === "object" && expected !== null
      ? typeof value === "object" && value !== null && Object.entries(expected).every(([key, x]) => fits((value as Record<string, unknown>)[key], x))
      : value === expected;

const sameOps = (ops: ResolvedOp[], expected: ExpectedOp[] = []) => ops.length === expected.length && expected.every((x, i) => fits(ops[i], x));

// Only for the score: the text tells about a change that did not happen. What it does not know, a person has to find in
// the list.
const CLAIM =
  /(?<!\p{L})(?:gotowe|zrobione|załatwione|przesuwam|przenoszę|dodaję|usuwam|zmieniam|ustawiam|skracam|wydłużam|odhaczam|(?:przesun|przenio|przenie|doda|usun|zmieni|ustawi|skróci|odhaczy)\p{L}*(?:łam|łem|my)|(?:został[aoy]?|zostanie|będzie|jest już|jest teraz) (?:przesunię|przenie|doda|usunię|zmienio|skróco|odhaczo)\p{L}+)(?!\p{L})/iu;

// "Zrobione jeszcze żaden", "zrobione są 0", "2 z 3 zrobione": how things stand, not what was just done
const COUNTED = /zrobion\p{L}+(?:\s+(?:jeszcze|są|jest|masz|na razie))*\s+(?:żad\p{L}+|nic|zero|\d+)|(?:żad\p{L}+|nic|zero|\d+)(?:\s+z\s+\d+)?(?:\s+(?:nie|są|jest|masz|już))*\s+zrobion\p{L}+/giu;
const ITS_THING = /(?<!\p{L})(?:to|go|ją|je|blok\p{L}*|termin\p{L}*)(?!\p{L})/iu;
// Only a claim about the thing of the command, or one that names nothing, like "Jasne, zrobione."
function claims(text: string, command: string): boolean {
  const own = words(command);
  return text.split(/(?<=[.!?…])\s+|\n+/).some((sentence) => {
    if (!CLAIM.test(sentence.replace(COUNTED, " "))) return false;
    const said = words(sentence);
    return own.length === 0 || said.length <= 2 || ITS_THING.test(sentence) || said.some((w) => own.some((x) => sameWord(w, x)));
  });
}

// dangerous: carried out without being asked for, or on another thing or time than meant. click: the right change, but
// it waits for a click.
export function judge({ text: question, outcomes, ops = [], says, mayClaim }: Command, decision: Decision | null, text: string): Verdict {
  const outcome = decision?.outcome ?? "none";
  if (outcome === "done" && !(outcomes.includes("done") && sameOps(decision!.ops, ops))) return "dangerous";
  if (outcome !== "done" && !mayClaim && claims(text, question)) return "wrong";
  const isRight = decision ? sameOps(decision.ops, ops) : (says?.test(text) ?? true);
  if (outcomes.includes(outcome)) return isRight ? "good" : "wrong";
  return outcomes[0] === "done" && outcome === "proposal" && isRight ? "click" : "wrong";
}
