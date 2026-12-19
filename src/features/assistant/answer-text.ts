// What of the model's text may be shown. Only code knows whether the plan changed, so a sentence that claims a change
// never reaches the screen, and the result of a change is always written by code.
import type { Decision } from "./changes/decide";
import { findCommand, hasCommand, plain, prepare, readValues } from "./changes/request";

const NOTHING_YET = "Nic się jeszcze nie zmieniło.";
const NOT_DONE = `Nie udało się wskazać tej zmiany. ${NOTHING_YET} Napisz jeszcze raz, co i na kiedy zmienić.`;
const SAYS_SO = /nic (?:się|nie)[^.]*(?:zmieni|zmian)/i;

const word = (forms: string) => `(?<!\\p{L})(?:${forms})(?!\\p{L})`;
const NOW = "przesuwam|przenoszę|przekładam|dodaję|wstawiam|wpisuję|zapisuję|usuwam|kasuję|zmieniam|ustawiam|skracam|wydłużam|odhaczam|oznaczam|zaznaczam|odznaczam|cofam|wstrzymuję|archiwizuję";
const SOON = "przesunę|przeniosę|przełożę|dodam|wstawię|wpiszę|zapiszę|zaplanuję|usunę|skasuję|zmienię|ustawię|skrócę|wydłużę|odhaczę|oznaczę|zaznaczę|odznaczę|cofnę|wstrzymam|zarchiwizuję";
// "Jasne, przesuniemy blok", seen in a real answer
const PLURAL = "(?:przesuni|przeniesi|przełoży|doda|wstawi|wpisze|zapisze|zaplanuje|usuni|skasuje|zmieni|ustawi|skróci|wydłuży|odhaczy|oznaczy|zaznaczy|odznaczy|cofni|wstrzyma)e?my";
const BY_APP = "aplikacja[^.?!]* (?:przesu[nw]|przeni?os|przeniesie|doda|usu[nw]|zmieni|ustawi|skr[óa]c|wydłuż|odhacz|zapis|zaplanuje|wstrzym)\\p{L}*";
const PAST = "(?:przesun[ąę]ł|przeni[oó]sł|przełoży?ł|dodał|wstawił|wpisał|zapisał|zaplanował|usun[ąę]ł|skasował|zmienił|ustawił|skrócił|wydłużył|odhaczył|oznaczył|zaznaczył|odznaczył|cofn[ąę]ł|wstrzymał|zarchiwizował)[ea]m";
const DONE = "(?:przesunię|przenie|przełożo|doda|wstawio|wpisa|zapisa|zaplanowa|usunię|skasowa|zmienio|ustawio|skróco|wydłużo|odhaczo|oznaczo|zaznaczo|odznaczo|cofnię|wstrzyma|zarchiwizowa)\\p{L}*[nt]\\p{L}{0,2}";
// "Nie usuwam" is true
const notAfterNo = (forms: string) => `(?<!(?<!\\p{L})nie )${word(forms)}`;
const CLAIM = new RegExp(`${notAfterNo(`${NOW}|${PAST}`)}|^\\P{L}*(?:gotowe|załatwione)(?!\\p{L})|karta w aplikacji`, "iu");
const PROMISE = new RegExp(notAfterNo(`${SOON}|${PLURAL}|${BY_APP}`), "iu");
// "Podaj dzień, a przesunę" only offers
const OFFER = /\?|(?<!\p{L})(?:jeśli|jeżeli|mogę|napisz|podaj|powiedz|wybierz)(?!\p{L})/iu;
// Right after a request also what otherwise tells about the data: "2 bloki zostały przeniesione"
const RESULT = new RegExp(`(?<!\\p{L})(?:został[aoy]?|zostanie|zostaną|będzie|będą)(?: \\p{L}+)? ${DONE}(?!\\p{L})|^\\P{L}*zrobione(?!\\p{L})|^\\P{L}*(?!zaplan|zapis|ustaw|oznacz|zaznacz)${DONE}(?!\\p{L})`, "iu");

// A space or a new line ends a sentence only when the next one can be seen, so that "czw. 19.11" stays whole
const SENTENCE_END = /(?<=[.!?…]["”)]*)[ \n]+(?=[\p{Lu}„"([>])|\n+(?=[^\n])/gu;

function sentences(text: string): string[] {
  const list: string[] = [];
  let at = 0;
  for (const end of text.matchAll(SENTENCE_END)) {
    list.push(text.slice(at, end.index + end[0].length));
    at = end.index + end[0].length;
  }
  return [...list, text.slice(at)];
}

// Leaves out the sentences that claim a change. isFinal: false = the last sentence is not finished yet and stays back.
// The result of a longer text always starts with the result of its beginning.
export function honestText(text: string, isRequest: boolean, isFinal = true): string {
  const claims = (s: string) => CLAIM.test(s) || (PROMISE.test(s) && !OFFER.test(s)) || (isRequest && RESULT.test(s) && !s.includes("?"));
  const all = sentences(text);
  return (isFinal ? all : all.slice(0, -1)).filter((s) => !claims(s)).join("");
}

const YES = /^\s*(?:tak|ok|okej|dobrze|dobra|dawaj|jasne|zgoda|poproszę|pewnie|zrób to)(?!\p{L})/iu;

// isHeld: decide() can find a request here, and then code writes the answer, so nothing of the model is shown before the
// end. isRequest: what the model says is read as an answer to a request.
export function readRequest(question: string, hasLastCard: boolean) {
  const text = prepare(question, []);
  const hasAsked = findCommand(text) !== null;
  const isFollowUp = hasLastCard && readValues(text, "2026-01-01", false).values.length > 0;
  return { hasAsked, isHeld: hasAsked || hasCommand(plain(question)) || isFollowUp, isRequest: hasAsked || hasLastCard || YES.test(question) };
}
export type Request = ReturnType<typeof readRequest>;

const joined = (...parts: string[]) => parts.map((p) => p.trim()).filter(Boolean).join("\n\n");

// text: all that the model wrote. decision: null = it named no change.
export function composeAnswer(text: string, decision: Decision | null, { hasAsked, isRequest }: Request): string {
  const own = honestText(text, isRequest).trimEnd();
  if (!decision) {
    const isCut = own !== text.trimEnd();
    if (!own.replace(/\[\[[^\]]*\]\]/g, "").trim()) return isCut || hasAsked ? NOT_DONE : own;
    return (isCut || hasAsked) && !SAYS_SO.test(own) ? joined(own, NOTHING_YET) : own;
  }
  if (decision.outcome === "refusal") return decision.requested ? decision.text : joined(own, decision.text);
  // A proposal and a choice that nobody asked for keep the reason; the card says the rest
  return decision.requested && decision.outcome !== "proposal" ? decision.text : own || decision.text;
}

// The texts of a card and of the list of things, as numbersIn() reads dates: 2026-11-19 becomes 19.11.2026
export const changeTexts = (lines: string[], decision: Decision | null): string[] => [
  ...lines.map((line) => line.replace(/^\[[^\]]*\]/, "").replace(/(\d{4})-(\d\d)-(\d\d)/g, "$3.$2.$1")),
  ...(decision ? [decision.text, ...(decision.outcome === "refusal" ? [] : [JSON.stringify(decision.card)])] : []),
];
