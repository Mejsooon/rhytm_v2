// The way one question goes: which sources are read before the answer starts, and whether the stronger model writes it. A
// small model decides, without any data; code adds what is certain: the pins, a module
// called by its name and the modules of a command. What is picked is never more than what the settings allow, and the
// model that answers can read the rest by itself.
import { readRequest } from "./answer-text";
import { isFillAny } from "./changes/gaps";
import { KIND_INFO, type Kind } from "./changes/operations";
import { findCommand, plain, prepare, readValues } from "./changes/request";
import type { ModelUsage } from "./model";
import type { ChangeModule, SourceKey } from "./sources";

const MAX_SOURCES = { normal: 4, deep: 6 };
// Pins never take all the room
const MIN_PICKED = 2;
const FALLBACK: SourceKey[] = ["calendar", "projects"];
// Sent only when the question is about them
export const PRIVATE: readonly SourceKey[] = ["money", "sleep", "habits", "food"];

// "W kalendarzu", "ze snu": the module of the app, not the topic. "Projekt Budżet domowy" is not about money.
const MODULE_NAMES: [SourceKey, RegExp][] = [
  ["calendar", /\b(?:w|z|do) kalendarz(?:u|a)\b/],
  ["projects", /\b(?:w projektach|z projektow)\b/],
  ["sport", /\b(?:w sporcie|ze sportu)\b/],
  ["sleep", /\b(?:w|we|z|ze) (?:snu|snie)\b/],
  ["habits", /\b(?:w nawykach|z nawykow)\b/],
  ["money", /\b(?:w pieniadzach|z pieniedzy)\b/],
  ["learn", /\b(?:w nauce|z nauki)\b/],
  ["travel", /\b(?:w podrozach|z podrozy)\b/],
  ["food", /\b(?:w odzywianiu|z odzywiania)\b/],
];

// "Bez pieniędzy", "nie chcę już rozmawiać o pieniądzach", but not "noc bez snu"
const LEFT_OUT = /(?<!\b(?:noc|nocy|dzien|dni) )\b(?:bez|oprocz|poza|pomin|pomijajac|nie liczac|nie licz|nie chcee? (?:\w+ ){0,3}o|nie (?:mow|mowmy|rozmawiajmy) (?:\w+ )?o)\s+(?:(?:moich|mojego|danych o)\s+)?\w+(?:\s+(?:i|ani|oraz)\s+\w+)*/g;
const LEFT_OUT_NAMES: [SourceKey, RegExp][] = [
  ["money", /\b(?:pieniad|pieniedz|wydatk|finans)/],
  ["sleep", /\b(?:sen|snu|snie)\b/],
  ["habits", /\bnawyk/],
  ["food", /\b(?:jedzeni|posilk|odzywiani|kalori)/],
];

// Only for the fallback. On text from plain(): lower case, without Polish letters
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
const PUT_OFF = /\b(?:odklad\w*|przeklad\w*|przesuwa\w*|przelozon\w*|przesunie(?:t\w*|c)|zwlek\w*|prokrastyn\w*)\b/;

const unique = (list: SourceKey[]) => [...new Set(list)];
const matching = (list: [SourceKey, RegExp][], text: string) => list.filter(([, pattern]) => pattern.test(text)).map(([source]) => source);
const byWords = (text: string): SourceKey[] => [...ALL.filter((source) => WORDS[source].test(text)), ...(PUT_OFF.test(text) ? FALLBACK : [])];
// On text from plain(): private sources that the person does not want to hear about
export const leftOut = (text: string) => (text.match(LEFT_OUT) ?? []).flatMap((part) => matching(LEFT_OUT_NAMES, part));

// The modules that the commands of the message can be about. What a thing is called says little: "obiad i zakupy" is a
// block, "czytanie" a habit.
function ofCommands(question: string, hasCard: boolean): { modules: ChangeModule[]; isAboutCard: boolean } {
  // Only for reading "jutro" and the like; which day it is does not matter here
  const today = new Date().toISOString().slice(0, 10);
  const modules: ChangeModule[] = [];
  let isAboutCard = false;
  for (const sentence of question.split(/(?<=[.!?\n])\s+/)) {
    const request = readRequest(sentence, hasCard, today);
    const text = prepare(sentence, []);
    const command = findCommand(text);
    if (hasCard && (request.isUndo || (request.isWish && !command))) isAboutCard = true;
    // Also "przesuń fryzjera i powiedz, ile wydałem", which is a question for readRequest
    else if ((request.isWish || command) && !request.isUndo) {
      const kinds: Kind[] = command?.kinds ?? ["move_block", "move_workout", "change_task_due"];
      const all = [...new Set(kinds.map((kind) => KIND_INFO[kind].module))];
      // "Zmień" can be about a habit too, and that is for the model to say
      const isHabit = !all.includes("calendar") && !/\b(?:zadan|projek)/.test(text) && !readValues(text, today, false).values.some((v) => v.field === "hour");
      modules.push(...all.filter((m) => m !== "habits" || isHabit));
    }
  }
  return { modules, isAboutCard };
}

// Counted from the own data, and a search would only cost. The model asks the web anyway, so code decides.
const OWN_GOAL = /\bcel\w*\b.*\bkalor|\bkalor\w*\b.*\bcel|\bjem (?:za|zbyt) (?:malo|duzo)\b|\bjadlospis/;
const ASKS_WEB = /\bbada(?:n|ni)\w*|\bintern(?:et|ec)|\bw sieci\b|\bnaukow|\bzrodl|\bdanymi\b|\bwyszuk|\bwygoogl/;

type Certain = Pick<PickInput, "question" | "pinned" | "allowed">;
// The answer gets these whatever the model picks
export function namedSources({ question, pinned, allowed }: Certain): SourceKey[] {
  const text = plain(question);
  const excluded = leftOut(text);
  return unique([...pinned, ...matching(MODULE_NAMES, text)]).filter((s) => allowed.includes(s) && !excluded.includes(s));
}
// Known without the model, so it can be read while the model picks. The calendar is needed most often, but not always.
export const certainSources = (input: Certain): SourceKey[] => unique([...namedSources(input), ...(input.allowed.includes("calendar") ? (["calendar"] as const) : [])]);

// previousSources: only those that may be read now; today: for the year in a query
export type ChooseInput = { question: string; previousQuestions: string[]; today: string; previousSources: SourceKey[]; max: number; deep: boolean };
export type PickInput = {
  question: string;
  pinned: SourceKey[];
  // Sources the user lets the assistant read now
  allowed: SourceKey[];
  deep: boolean;
  today: string;
  // The questions before, the newest last, the sources the last answer really read and whether it came with a card
  previous: { questions: string[]; sources: SourceKey[]; hasCard: boolean } | null;
  askModel: (input: ChooseInput) => Promise<RouteAnswer>;
};
// strong: a plan, food or a comparison that the ordinary model does badly. web: it cannot be answered well without the
// internet, and then the stronger one answers too, but only when the settings allow a search. queries: for that search.
export type RouteAnswer = { sources: SourceKey[]; strong: boolean; web: boolean; queries: string[]; usage: ModelUsage };
// unavailable: the question needs it, but it may not be read. The pinned sources come first.
export type Picked = { sources: SourceKey[]; unavailable: SourceKey[]; strong: boolean; web: boolean; queries: string[]; usage: ModelUsage | null };

export async function pickSources({ question, pinned, allowed, deep, today, previous, askModel }: PickInput): Promise<Picked> {
  const text = plain(question);
  const max = MAX_SOURCES[deep ? "deep" : "normal"];
  const excluded = leftOut(text);
  const isAllowed = (s: SourceKey) => allowed.includes(s);
  const before = (previous?.sources ?? []).filter(isAllowed);
  const { modules, isAboutCard: isOfCard } = ofCommands(question, previous?.hasCard ?? false);
  // "Tak, uzupełnijmy" is about what the last answer found missing
  const isAboutCard = isOfCard || isFillAny(question);

  let chosen: SourceKey[];
  let usage: ModelUsage | null = null;
  // Without the choice of the model the cheaper one answers
  let strong = false;
  let web = false;
  let queries: string[] = [];
  try {
    const answer = await askModel({ question, previousQuestions: previous?.questions ?? [], today, previousSources: before, max, deep });
    ({ usage, strong, web, queries = [] } = answer);
    if (web && OWN_GOAL.test(text) && !ASKS_WEB.test(text)) [web, queries] = [false, []];
    chosen = answer.sources.filter((s) => ALL.includes(s));
  } catch {
    // Never the error itself: it can quote the question
    console.error("Assistant: sources not chosen by the model");
    const words = byWords(text.replace(LEFT_OUT, " "));
    chosen = words.length > 0 ? words : modules.length > 0 ? [] : [...FALLBACK, ...before.filter((s) => !PRIVATE.includes(s))];
  }

  const pins = unique(pinned).filter((s) => isAllowed(s) && !excluded.includes(s));
  const needed = unique([...matching(MODULE_NAMES, text), ...(isAboutCard ? before : []), ...chosen]).filter((s) => !excluded.includes(s));
  // The kinds of a command are a guess, so they come last, and one that may not be read is worth a word only when nothing is left
  const wanted = unique([...needed, ...modules]).filter((s) => !pins.includes(s));
  const added = wanted.filter(isAllowed).slice(0, Math.max(max - pins.length, MIN_PICKED));
  const sources = [...pins, ...added];
  return { sources, unavailable: (sources.length > 0 ? needed : wanted).filter((s) => !isAllowed(s)), strong, web, queries, usage };
}
