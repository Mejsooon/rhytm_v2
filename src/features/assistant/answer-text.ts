// Which text an answer gets. Only code knows whether the plan changed: it tells the result of a named change, and a
// wish for which the model named none gets one honest sentence. Undoing is a button on the card, never an answer. Nothing is ever cut out of the model's text.
import type { IsoDate } from "@/components/controls/calendar-math";
import type { Decision } from "./changes/decide";
import { findCommand, hasCommand, isFiller, plain, prepare, readValues, wordsOf } from "./changes/request";

const UNCLEAR = "Nie wiem dokładnie, co zmienić. Napisz, co i na kiedy.";
const NOT_HERE = "Tutaj nie da się teraz nic zmienić.";
const UNDO_BUTTON = "Cofniesz to przyciskiem „Cofnij” na karcie zmiany.";
const NOTHING_TO_UNDO = "W tej rozmowie nie ma teraz czego cofnąć. Wszystkie zmiany są w Ustawieniach → „Ostatnie zmiany”.";
const NOT_YET = "Ta prośba jeszcze nic nie zmieniła.";
// It cannot be done or was not done, or the message was about health
const SAYS_NO = /nic (?:się|nie)[^.]*(?:zmieni|zmian)|nie (?:mogę|da się|można)|wyłączon|w module|nie w rozmowie|nie wiadomo, co|lekarz|specjalist|\b112\b/i;

// All without Polish letters, see plain()
const QUESTION = /\b(?:ile|jak|kiedy|co|czemu|dlaczego|gdzie|skad|kto|ktor\w*|czy (?:musze|chcee?))\b/;
// "Skróć odpowiedź: ile śpię?", "Zapisz mi, ile spałem"
const ASKS_TO_TELL = /[,:]\s*(?:ile|jak|dlaczego|kto|ktor\w*|co\s+\w+)\b|\b(?:podaj|pokaz|powiedz|opisz|podsumuj|porownaj|wypisz|napisz|policz|sprawdz|wyjasnij)\b/;
// Commands that decide() does not take as a consent
const OTHER_COMMAND = /\b(?:anuluj|odwolaj|wywal|wyrzuc|\w{3,}la?bys|zrob(?=.*\b(?:blok|trening|bieg|zadani|miejsc|przerw|spotkani|wolne)))/;
const FOLLOW_UP = /^(?:tak|dawaj|zastosuj|zrob)\b|\b(?:jednak|tez|takze|zamiast)\b/;
// Every word of the message is one of these, so "Cofnij odhaczenie medytacji" is not a wish to undo a card
const UNDO = /\b(?:cofn(?:ij|iesz|ac)|przywroc(?:isz|ic)?|odkrec(?:isz|ic)?|wycofaj|wycofasz|wycofac)\b/;
const UNDO_WORDS =
  /^(?:cofn(?:ij|iesz|ac)|przywroc(?:isz|ic)?|odkrec(?:isz|ic)?|wycofaj|wycofasz|wycofac|jak|czy|mozesz|moglbys|moglabys|da|sie|chcee|prosze|to|te|ta|ten|tego|ja|je|go|mi|a|i|no|nie|tak|jednak|teraz|wszystko|z|powrotem|na|stare|miejsce|do|ostatni\w{0,3}|poprzedni\w{0,3}|star[ayeo]\w{0,2}|zmian[aey]?|godzin[aey]|termin|dzien|czas|stan|dzieki|dziekuje)$/;

// "Skróć to do jednego zdania", "Wstrzymaj się z radami": about the answer, unless a thing of the plan is named too
const OF_ANSWER = /\b(?:odpowied(?:z|zi|zia)|zdani(?:a|e|u|ami)|temat\w{0,2}|rad(?:y|a|ami)?|porownani[aeu]|liczb\w{0,3}|podsumowani[aeu]|wnios\w+|akapit\w{0,2})\b|\b(?:wstrzymaj|wstrzymasz|wstrzymac) sie\b/;
const OF_PLAN = /\b(?:blok\w{0,3}|trening\w{0,3}|bieg\w{0,3}|zadani(?:e|a|u|em)|nawyk\w{0,2}|projek\w{1,3}|kalendarz\w{0,2}|spotkani\w+)\b/;
// "Zaplanuj mi jutro": a whole day or week, which the app cannot plan yet
const WHOLE_TIME = /^(?:tydzien|tygodnia|dzien|dnia|weekend\w{0,2}|popoludnie|poranek|wieczor|cal[ayeo]\w{0,2}|reszt[ey]|nastepn\w{1,3}|przyszl\w{1,3}|kolejn\w{1,3}|najblizsz\w{1,3}|plan)$/;

function isNotOfPlan(sentence: string, today: IsoDate): boolean {
  const command = findCommand(sentence);
  if (!command) return false;
  const { values, rest } = readValues(command.rest, today, false);
  if (values.some((v) => v.field !== "day")) return false;
  if (command.imperative === "dodaj" && command.verb.startsWith("zaplan") && wordsOf(rest).every((w) => isFiller(w) || WHOLE_TIME.test(w))) return true;
  return OF_ANSWER.test(sentence) && !OF_PLAN.test(sentence);
}

// isWish: it looks like a wish for a change. Wide, only for choosing the text, never a consent. isHeld: code may write
// this answer, so nothing of the model is shown before the end.
// isUndo: it asks to take back a change without naming one.
export function readRequest(question: string, hasLastCard: boolean, today: IsoDate) {
  const text = prepare(question, []);
  const hasValues = readValues(text, today, false).values.length > 0;
  const isCommand = text.split(/[.!?\n]+(?=\s|$)/).some((sentence) => {
    const before = findCommand(sentence)?.before ?? OTHER_COMMAND.exec(sentence)?.input.split(OTHER_COMMAND)[0];
    return before !== undefined && !isNotOfPlan(sentence, today) && !QUESTION.test(before) && !/\bczy (?:musze|chcee?)\b/.test(sentence) && !ASKS_TO_TELL.test(sentence);
  });
  const isAsking = QUESTION.test(text) || ASKS_TO_TELL.test(text);
  const isShort = !isAsking && !isNotOfPlan(text, today) && ((hasValues && /\b(?:po)?prosze\b/.test(text)) || (hasLastCard && !question.includes("?") && (hasValues || FOLLOW_UP.test(text))));
  const isUndo = UNDO.test(text) && wordsOf(text).every((w) => UNDO_WORDS.test(w));
  const isWish = isCommand || isShort;
  return { isWish, isUndo, isHeld: isUndo || isWish || hasCommand(plain(question)) || findCommand(text) !== null || (hasLastCard && hasValues) };
}

// text: all that the model wrote. decision: null = it named no change. canUndo: the last change of the conversation.
export function composeAnswer(text: string, decision: Decision | null, { isWish, isUndo }: { isWish: boolean; isUndo: boolean }, { canChange, canUndo, hasUsedWeb = false }: { canChange: boolean; canUndo: boolean; hasUsedWeb?: boolean }): string {
  if (isUndo && (!decision || decision.outcome === "refusal")) return canUndo ? UNDO_BUTTON : NOTHING_TO_UNDO;
  if (!decision) {
    if (!isWish || SAYS_NO.test(text)) return text;
    return text.includes("?") ? `${text}\n\n${NOT_YET}` : canChange ? UNCLEAR : NOT_HERE;
  }
  if (decision.outcome === "refusal" && !decision.requested) return [text, decision.text].filter(Boolean).join("\n\n");
  // The person asked for a change and gets only a proposal, so the reason for that is said too
  if (hasUsedWeb && decision.requested && decision.outcome === "proposal" && text) return `${text}\n\n${decision.text}`;
  // A proposal and a choice that nobody asked for keep the reason; the card says the rest
  return decision.requested && decision.outcome !== "proposal" ? decision.text : text || decision.text;
}

// The end of a sentence with its markers, or of a row of a table
// "Ok. 5", "wt. 3" and "np. Kraków" go on
const WHOLE = /^[\s\S]*(?:(?<!(?<!\p{L})(?:np|ok|tzn|tj|in|godz|min|pon|pn|wt|śr|czw|pt|sob|niedz|nd|dr|prof|ul|nr|str|ww|tzw|zob|por|św))[.!?…][*”"»)]*(?:\s?\[\[[A-Z]\d+\]\])*(?=\s+[\p{Lu}*„"|-]|\s*\n|\s*$)|\|(?=\s*\n|\s*$))/u;
// What is complete of an answer that broke off. "" = not even one sentence
export function wholeSentences(text: string): string {
  // "2." alone in its line is the start of the next point
  const whole = (WHOLE.exec(text.replace(/(?:^|\n)\|[^\n]*[^|\s]\s*$/, "\n"))?.[0] ?? "").replace(/(?:^|\n)\s*\d+[.)]$/, "").trimEnd();
  return whole.split("**").length % 2 === 0 ? `${whole}**` : whole;
}

// The texts of a card and of the list of things, as numbersIn() reads dates: 2026-11-19 becomes 19.11.2026
export const changeTexts = (lines: string[], decision: Decision | null): string[] => [
  ...lines.map((line) => line.replace(/^\[[^\]]*\]/, "").replace(/(\d{4})-(\d\d)-(\d\d)/g, "$3.$2.$1")),
  ...(decision ? [decision.text, ...(decision.outcome === "refusal" ? [] : [JSON.stringify(decision.card)])] : []),
];
