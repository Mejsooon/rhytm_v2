// Which text an answer gets. Only code knows whether the plan changed: it tells the result of a named change, and a
// wish for which the model named none gets one honest sentence. Nothing is ever cut out of the model's text.
import type { IsoDate } from "@/components/controls/calendar-math";
import type { Decision } from "./changes/decide";
import { findCommand, hasCommand, plain, prepare, readValues } from "./changes/request";

const UNCLEAR = "Nie wiem dokładnie, co zmienić. Napisz, co i na kiedy.";
const NOT_HERE = "Tutaj nie da się teraz nic zmienić.";
const NOT_YET = "Ta prośba jeszcze nic nie zmieniła.";
// It cannot be done or was not done, or the message was about health
const SAYS_NO = /nic (?:się|nie)[^.]*(?:zmieni|zmian)|nie (?:mogę|da się|można)|wyłączon|w module|nie w rozmowie|@|lekarz|specjalist|\b112\b/i;

// All without Polish letters, see plain()
const QUESTION = /\b(?:ile|jak|kiedy|co|czemu|dlaczego|gdzie|skad|kto|ktor\w*|czy (?:musze|chcee?))\b/;
// "Skróć odpowiedź: ile śpię?", "Zapisz mi, ile spałem"
const ASKS_TO_TELL = /[,:]\s*(?:ile|jak|dlaczego|kto|ktor\w*|co\s+\w+)\b|\b(?:podaj|pokaz|powiedz|opisz|podsumuj|porownaj|wypisz|napisz|policz|sprawdz|wyjasnij)\b/;
// Commands that decide() does not take as a consent
const OTHER_COMMAND = /\b(?:anuluj|odwolaj|wywal|wyrzuc|\w{3,}la?bys|zrob(?=.*\b(?:blok|trening|bieg|zadani|miejsc|przerw|spotkani|wolne)))/;
const FOLLOW_UP = /^(?:tak|dawaj|zastosuj|zrob)\b|\b(?:jednak|tez|takze|zamiast)\b/;

// isWish: it looks like a wish for a change. Wide, only for choosing the text, never a consent. isHeld: code may write
// this answer, so nothing of the model is shown before the end.
export function readRequest(question: string, hasLastCard: boolean, today: IsoDate) {
  const text = prepare(question, []);
  const hasValues = readValues(text, today, false).values.length > 0;
  const isCommand = text.split(/[.!?\n]+(?=\s|$)/).some((sentence) => {
    const before = findCommand(sentence)?.before ?? OTHER_COMMAND.exec(sentence)?.input.split(OTHER_COMMAND)[0];
    return before !== undefined && !QUESTION.test(before) && !/\bczy (?:musze|chcee?)\b/.test(sentence) && !ASKS_TO_TELL.test(sentence);
  });
  const isAsking = QUESTION.test(text) || ASKS_TO_TELL.test(text);
  const isShort = !isAsking && ((hasValues && /\b(?:po)?prosze\b/.test(text)) || (hasLastCard && !question.includes("?") && (hasValues || FOLLOW_UP.test(text))));
  const isWish = isCommand || isShort;
  return { isWish, isHeld: isWish || hasCommand(plain(question)) || findCommand(text) !== null || (hasLastCard && hasValues) };
}

// text: all that the model wrote. decision: null = it named no change.
export function composeAnswer(text: string, decision: Decision | null, { isWish }: { isWish: boolean }, canChange: boolean): string {
  if (!decision) {
    if (!isWish || SAYS_NO.test(text)) return text;
    return text.includes("?") ? `${text}\n\n${NOT_YET}` : canChange ? UNCLEAR : NOT_HERE;
  }
  if (decision.outcome === "refusal" && !decision.requested) return [text, decision.text].filter(Boolean).join("\n\n");
  // A proposal and a choice that nobody asked for keep the reason; the card says the rest
  return decision.requested && decision.outcome !== "proposal" ? decision.text : text || decision.text;
}

// The texts of a card and of the list of things, as numbersIn() reads dates: 2026-11-19 becomes 19.11.2026
export const changeTexts = (lines: string[], decision: Decision | null): string[] => [
  ...lines.map((line) => line.replace(/^\[[^\]]*\]/, "").replace(/(\d{4})-(\d\d)-(\d\d)/g, "$3.$2.$1")),
  ...(decision ? [decision.text, ...(decision.outcome === "refusal" ? [] : [JSON.stringify(decision.card)])] : []),
];
