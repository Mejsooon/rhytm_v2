// Which sources one question needs. Words decide first; only a question that they say nothing about goes to the model,
// without any data. What is picked is never more than what the settings allow.
import { readRequest } from "./answer-text";
import { KIND_INFO, type Kind } from "./changes/operations";
import { findCommand, plain, prepare, readValues, wordsOf } from "./changes/request";
import type { ModelUsage } from "./model";
import type { SourceKey } from "./sources";

const MAX_SOURCES = { normal: 4, deep: 6 };
const FALLBACK: SourceKey[] = ["calendar", "projects"];

// On text from plain(): lower case, without Polish letters
const WORDS: Record<SourceKey, RegExp> = {
  calendar:
    /\b(?:kalendarz\w*|blok(?:|i|u|ow|iem|ami|ach|om)|plan(?:|u|ie|em|y|ow)|zaplanowan\w*|harmonogram\w*|spotkan\w*|woln(?:e|y|a|ych|ego|ej)|zajet\w*|zdaz\w*|jutr\w*|pojutrz\w*|(?:mam|miec|znajde|znalezc|starczy) (?:\w+ )?(?:czas|godzin|chwil)\w*|(?:kiedy|co|o ktorej) (?:dzis |dzisiaj )?mam|mam (?:dzis|dzisiaj|w (?:poniedzialek|wtorek|srode|czwartek|piatek|sobote|niedziele)))\b/,
  projects: /\b(?:projek\w*|zadan(?:|ie|ia|iu|iem|iami|iach|iom)|termin(?:|u|y|ie|em|ow|ami|ach)|deadline\w*|kamien(?:|ie|i|ia)|przetermin\w*|zaleg\w*)\b/,
  sport: /\b(?:bieg(?!un)\w*|przebieg(?:lem|lam|ne|niete|nieto|am)|trening\w*|trenow\w*|trenuj\w*|silown\w*|sport\w*|cwicz\w*|km|kilometr\w*|tempo|kondycj\w*|maraton\w*|polmaraton\w*|rower\w*|podciag\w*|przysiad\w*)\b/,
  sleep: /\b(?:sen|snu|snem|snie|sny|snow|spie|spisz|spac|spani(?:a|e|u|em)|spal(?:|em|am|o|as)|sypia\w*|zasypia\w*|zasn\w*|wysypia\w*|wyspal\w*|(?:nie)?wyspan\w*|noc(?:|y|e|ach|ami|om)|budz(?:e|i|ic|ilem|ilam|ik\w*)|obudz\w*|pobudk\w*|wsta(?:je|jesz|wac|c|lem|lam)|drzemk\w*)\b/,
  habits: /\b(?:nawyk\w*|odhacz\w*|nieodhacz\w*)\b/,
  money:
    /\b(?:pieniad\w*|pieniedz\w*|wyda(?:je|jesz|jemy|c|wac|wal\w*|lem|lam|lismy|ne|tk\w*|tek)(?! (?:mi )?sie\b)|budzet\w*|limi(?:t|ty|tu|tach|tow)(?! (?:kalor\w*|kcal|pytan))|zl|zlot(?:y|ych|e|owek|owki)|koszt\w*|oszczedn\w*|oszczedz\w*(?! (?:\w+ )?(?:czas|energi|sil))|rachun(?:ek|ki|kow|ku)|subskrypc\w*|abonament\w*|zaplac\w*|place za|kupil\w*|kupuj\w*|zarob\w*|zarabia\w*|pensj\w*|wyplat\w*|saldo|stac mnie)\b/,
  learn: /\b(?:nauk[aeio]|nauce|ucze|uczysz|uczyc|uczyl\w*|kurs(?:|u|y|ie|em|ow|ach|ami)|ksiaz\w*|czyta(?:m|c|l\w*|nie|nia|niu)|przeczyta\w*|egzamin\w*|kolokwi\w*|test(?:|u|y|em|ow|ami|ach)|lekcj\w*|studia|studiow|studiach|wyklad\w*)\b/,
  travel: /\b(?:podroz\w*|wyjazd\w*|wyjezdz\w*|wyjad\w*|wycieczk\w*|urlop\w*|wakacj\w*|lot(?:|u|em|y|ow)|lotnisk\w*|bagaz\w*|nocleg\w*|hotel\w*|zwiedz\w*)\b/,
  food: /\b(?:jedzeni\w*|jem|jesz|jadl\w*|zjad\w*|zjesc|jesc|posil\w*|kalori\w*|kcal|bialk\w*|makro\w*|weglowodan\w*|tluszcz\w*|diet\w*|odzywia\w*|sniadani\w*|obiad\w*|kolacj\w*|przekas\w*)\b/,
};
const ALL = Object.keys(WORDS) as SourceKey[];

const IN_CALENDAR = /\bkalendarz\w*/;
const PUT_OFF = /\b(?:odklad\w*|przeklad\w*|przesuwa\w*|przelozon\w*|przesunie(?:t\w*|c)|zwlek\w*|prokrastyn\w*)\b/;
// "Podsumuj tydzień bez pieniędzy". Only data that somebody may want to keep out: "zadania bez terminu" is about tasks.
// One word after it: "bez telefonu śpię lepiej" and "noc bez snu" are about sleep.
const LEFT_OUT = /\b(?:bez(?!(?<=\b(?:noc\w*|dzien|dni\w*) bez) (?:snu|jedzenia))|oprocz|poza|pomin\w*|pomijajac|nie licz\w*)\s+(?:(?:moj\w*|tych|tego|danych o)\s+)?\w+(?:\s+(?:i|ani|oraz)\s+\w+)*/g;
const CAN_BE_LEFT_OUT: SourceKey[] = ["money", "sleep", "habits", "food"];
const OPEN = /\b(?:idzie|szlo|ogoln\w*|najczesciej|przesadz\w*|podsumuj\w*|podsumowani\w*|popraw\w*|skupic|zaniedb\w*|wszystk\w*)\b/;
// "W tym tygodniu" points to nothing said before
const FOLLOW_UP = /^(?:a|i|no|ale|czyli|ok|okej|tak|nie|jednak|dlaczego|czemu|skad)\b|\b(?:(?:to|tego|tym|tych|temu)(?! (?:tyg|mies|rok|dni|semest|kwart))|wtedy|nich|ich|poprzedni\w*)\b/;
const MAX_FOLLOW_UP_WORDS = 8;
const SMALL_TALK = /^(?:(?:dzieki|dziekuje|ok|okej|super|jasne|czesc|hej|bardzo|wielkie)[\s!.,]*)+$/;
const RELATION = /\b(?:zwiaz\w*|wplyw\w*|zalez\w*|porown\w*|wtedy|przez to|w te dni|w tych dniach)\b/;

// In a command these words tell when, or what to do, not what the thing is: "przesuń jutrzejszy Push", "odhacz ofertę"
const NOT_A_THING = /\b(?:jutr|pojutrz|woln|zajet|odhacz)\w*/g;
const HABIT_SCHEDULE = /\b(?:razy w tygodniu|tygodniowo|codziennie)\b/;

const unique = (list: SourceKey[]) => [...new Set(list)];
const named = (text: string) => {
  const places = ALL.map((source) => ({ source, at: text.search(WORDS[source]) })).filter(({ at }) => at >= 0);
  const found = places.sort((a, b) => a.at - b.at).map(({ source }) => source);
  // Named by its name, the calendar must not fall out above the limit
  return unique([...(IN_CALENDAR.test(text) ? ["calendar" as const] : []), ...found, ...(PUT_OFF.test(text) ? FALLBACK : [])]);
};

// guessed: the kind of the command allows it, but nothing in the message names it
type Words = { named: SourceKey[]; guessed: SourceKey[] };

// What a thing is called says little about its source: "obiad i zakupy" is a block, "czytanie" a habit
function ofCommand(sentence: string, today: string): Words {
  const text = prepare(sentence, []);
  const command = findCommand(text);
  const kinds: Kind[] = command?.kinds ?? ["move_block", "move_workout", "change_task_due"];
  const modules = [...new Set(kinds.map((kind) => KIND_INFO[kind].module))];
  const things = plain(sentence).replace(NOT_A_THING, " ");
  const found = [...named(things), ...(HABIT_SCHEDULE.test(things) ? ["habits" as const] : [])].filter((s) => (modules as SourceKey[]).includes(s));
  if (found.length > 0) return { named: found, guessed: modules.filter((m) => m === "calendar") };
  const hasHour = readValues(text, today, false).values.some((v) => v.field === "hour");
  return { named: [], guessed: modules.filter((m) => m !== "habits" || !hasHour) };
}

function byWords(question: string, hasCard: boolean): Words & { isAboutCard: boolean } {
  // Only for reading "jutro" and the like; which day it is does not matter here
  const today = new Date().toISOString().slice(0, 10);
  const words: Words & { isAboutCard: boolean } = { named: [], guessed: [], isAboutCard: false };
  for (const sentence of question.split(/(?<=[.!?\n])\s+/)) {
    const request = readRequest(sentence, hasCard, today);
    if (request.isUndo || (hasCard && request.isWish && !findCommand(prepare(sentence, [])))) words.isAboutCard = true;
    else if (!request.isWish) words.named.push(...named(plain(sentence).replace(LEFT_OUT, (part) => (leftOut(part).length > 0 ? " " : part))));
    else {
      const { named: own, guessed } = ofCommand(sentence, today);
      words.named.push(...own);
      words.guessed.push(...guessed);
    }
  }
  return words;
}
const leftOut = (text: string) => named(text).filter((s) => CAN_BE_LEFT_OUT.includes(s));

export type ChooseInput = { question: string; previousQuestion: string | null; allowed: SourceKey[]; max: number; deep: boolean };
export type PickInput = {
  question: string;
  pinned: SourceKey[];
  // Sources the user lets the assistant read now
  allowed: SourceKey[];
  deep: boolean;
  // The question before, the sources its answer really read and whether it came with a card
  previous: { question: string | null; sources: SourceKey[]; hasCard: boolean } | null;
  askModel: (input: ChooseInput) => Promise<{ sources: SourceKey[]; usage: ModelUsage }>;
};
// unavailable: the question needs it, but it may not be read. The pinned sources come first.
export type Picked = { sources: SourceKey[]; unavailable: SourceKey[]; usage: ModelUsage | null };

export async function pickSources({ question, pinned, allowed, deep, previous, askModel }: PickInput): Promise<Picked> {
  const text = plain(question);
  const max = MAX_SOURCES[deep ? "deep" : "normal"];
  const excluded = (text.match(LEFT_OUT) ?? []).flatMap(leftOut);
  const isAllowed = (s: SourceKey) => allowed.includes(s);
  const pins = unique(pinned).filter(isAllowed);
  const picked = (wanted: SourceKey[], unavailable: SourceKey[] = [], usage: ModelUsage | null = null): Picked => {
    const added = unique(wanted).filter((s) => isAllowed(s) && !excluded.includes(s) && !pins.includes(s));
    return { sources: [...pins, ...added.slice(0, Math.max(0, max - pins.length))], unavailable: unique(unavailable).filter((s) => !isAllowed(s)), usage };
  };

  const before = previous?.sources ?? [];
  const words = byWords(question, previous?.hasCard ?? false);
  const isFollowUp = before.length > 0 && (words.isAboutCard || (FOLLOW_UP.test(text) && !OPEN.test(text) && wordsOf(text).length <= MAX_FOLLOW_UP_WORDS));
  const found = [...words.named, ...words.guessed];
  if (found.length > 0) {
    const related = words.named.length === 1 && RELATION.test(text) ? before : [];
    const isNothingLeft = !found.some(isAllowed);
    return picked([...found, ...(words.isAboutCard ? before : related)], isNothingLeft ? found : words.named);
  }
  if (isFollowUp) return picked(before, before);
  if (allowed.length === 0 || words.isAboutCard || SMALL_TALK.test(text)) return picked([]);
  try {
    const { sources, usage } = await askModel({ question, previousQuestion: previous?.question ?? null, allowed, max, deep });
    return picked(sources, [], usage);
  } catch {
    // Never the error itself: it can quote the question
    console.error("Assistant: sources not chosen by the model");
    return picked([...FALLBACK, ...before]);
  }
}
