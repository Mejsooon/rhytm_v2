// Does the person ask for a change, and which days, times and amounts do they name? Decided by code, because the model
// also reads names typed by anyone. Every doubt means "no": the change is then only proposed.
import type { IsoDate } from "@/components/controls/calendar-math";
import { isoDateSchema } from "@/features/calendar/schemas";
import { addDays, weekdayOf } from "@/features/calendar/view-range";
import { KINDS, type Kind } from "./operations";

// Lower case without Polish letters: many people type without them
export const plain = (text: string) =>
  text.toLowerCase().replace(/ł/g, "l").normalize("NFD").replace(/\p{M}/gu, "").replace(/\p{Z}/gu, " ");

// A quoted name is not a command; without the closing mark the rest is dropped
const withoutQuotes = (text: string) => text.replace(/[„“][^”"“]*(?:[”"“]|$)|"[^"]*(?:"|$)|«[^»]*(?:»|$)|(^|\s)['‘’][^'‘’]*(?:['‘’]|$)/g, "$1 , ");

function prepare(question: string, names: readonly string[]): string {
  // "że" would read as "ze" (from) without its letter
  let text = plain(withoutQuotes(question).replace(/(?<![\p{L}\p{N}])że(?![\p{L}\p{N}])/giu, ", "));
  // From the longest, so that "Bieg" does not break "Bieg na 10 km"
  for (const name of names.map(plain).filter((n) => n.trim().length > 2).sort((a, b) => b.length - a.length)) {
    const escaped = name.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    text = text.replace(new RegExp(`(?<![\\p{L}\\p{N}])${escaped}(?![\\p{L}\\p{N}])`, "gu"), " ");
  }
  return text.trim();
}

// [imperative, "will you", infinitive] without Polish letters, and what each group may change
const MOVES: Kind[] = ["move_block", "move_workout", "change_task_due", "change_project_due"];
const ADDS: Kind[] = ["add_block", "plan_run", "plan_gym", "add_task", "resize_block", "change_distance"];
const COMMANDS: { forms: [string, string, string]; kinds: Kind[] }[] = [
  { forms: ["przesun|przenies|przeloz|odloz|przestaw", "przesuniesz|przeniesiesz|przelozysz|odlozysz|przestawisz", "przesunac|przeniesc|przelozyc|odlozyc|przestawic"], kinds: MOVES },
  { forms: ["dodaj|wstaw|wpisz|zaplanuj|zapisz", "dodasz|wstawisz|wpiszesz|zaplanujesz|zapiszesz", "dodac|wstawic|wpisac|zaplanowac|zapisac"], kinds: ADDS },
  { forms: ["wrzuc", "wrzucisz", "wrzucic"], kinds: [...MOVES, ...ADDS] },
  { forms: ["skroc|wydluz|przedluz|zmniejsz|zwieksz", "skrocisz|wydluzysz|przedluzysz|zmniejszysz|zwiekszysz", "skrocic|wydluzyc|przedluzyc|zmniejszyc|zwiekszyc"], kinds: ["resize_block", "change_distance", "change_habit"] },
  { forms: ["zmien|ustaw", "zmienisz|ustawisz", "zmienic|ustawic"], kinds: [...MOVES, "resize_block", "change_distance", "change_habit", "complete_task"] },
  { forms: ["odhacz|oznacz|zaznacz|zakoncz|ukoncz|zamknij", "odhaczysz|oznaczysz|zaznaczysz|zakonczysz|ukonczysz|zamkniesz", "odhaczyc|oznaczyc|zaznaczyc|zakonczyc|ukonczyc|zamknac"], kinds: ["check_habit", "complete_task"] },
  { forms: ["odznacz|cofnij", "odznaczysz|cofniesz", "odznaczyc|cofnac"], kinds: ["uncheck_habit"] },
  { forms: ["usun|skasuj|wykresl|skresl", "usuniesz|skasujesz|wykreslisz|skreslisz", "usunac|skasowac|wykreslic|skreslic"], kinds: ["delete_block", "uncheck_habit"] },
  { forms: ["wstrzymaj|zawies|zarchiwizuj", "wstrzymasz|zawiesisz|zarchiwizujesz", "wstrzymac|zawiesic|zarchiwizowac"], kinds: ["pause_habit"] },
];

const ANY_COMMAND = new RegExp(`\\b(?:${COMMANDS.flatMap((c) => c.forms).join("|")})\\b`);

const NEGATED = /\bnie\s+(?:\w+\s+){0,3}(?:przesu|przenos|przenies|przeklad|przeloz|przestaw|odklad|odloz|doda|wstaw|wpis|planow|zaplan|zapis|wrzuc|skrac|skroc|wydluz|przedluz|zmniejsz|zwieksz|zmien|ustaw|usun|usuw|kasuj|kasow|skasuj|wykresl|skresl|odhacz|oznacz|zaznacz|odznacz|zakoncz|wstrzym|zawies|rusz|dotyk|zamyk|zamkn|cofa|cofn)/;
// "Przesuń na 16. Albo nie, zostaw."
const TAKEN_BACK = /\b(?:(?:jednak|albo|a|moze) nie|zostaw|anuluj|niewazne|stop)\b/;
// Somebody's words told again, also the person's own: "wczoraj pisałem, przesuń…"
const TOLD = /\b(?:(?:na|za|prze|od)?(?:pisal|prosil|mowil)|powiedzial|obiecal|myslal)\w*\b/;
// Questions, conditions, alternatives and asking for advice. "co drugi dzień" and "jak najszybciej" are none of them.
const UNSURE =
  /\b(?:kiedy|gdzie|dlaczego|czemu|ile|kto|kogo|skad|ktor\w+|jaki\w*|jaka|jak(?! (?:naj\w+|zwykle|zawsze)\b)|co(?! (?:tydzien|dzien\w*|drug\w+|trzeci\w*|najmniej|najwyzej|rano|wieczor|\d))|jesli|jezeli|gdyby\w*|jakby\w*|gdy|zanim|dopoki|skoro|chyba|moze|albo|lub|ewentualnie|powiedz|zobacz|sprawdz|doradz|poradz|zaproponuj|podpowiedz|wyjasnij|napisz|pokaz|zastanaw\w+)\b/;
const POLITE = "mozesz|moglbys|moglabys|chce|chcialbym|chcialabym|prosze|poprosze|potrafisz";
const OTHER_VERB = /\b(?:\w+(?:ac|ic|yc|ec|sc)|czy|nie)\b/;

// Sentences without the final "ok?"; a dot after "czw." or "godz." does not end one
const sentences = (text: string) =>
  text
    .split(/(?<=[!?;]|(?<!\b(?:pon|pn|wt|sr|czw|cz|pt|sob|sb|niedz|nd|godz|g|np|min|tyg))\.)\s+|\n+/)
    .map((s) => s.replace(/[,\s]+(?:ok|okej|dobrze|dobra|prosze|dzieki)\s*\?+\s*$/, "").trim());

function commandKinds(sentence: string): Kind[] {
  if (UNSURE.test(sentence) || TOLD.test(sentence)) return [];
  const asks = /\?\s*$/.test(sentence);
  // "Czy przesuniesz…" asks for it, "nie wiem, czy chcę przesunąć" does not
  const startsWithWhether = /^(?:(?:a|ale|hej|no),? )?czy\b/.test(sentence);
  const s = sentence.replace(/^(?:(?:a|ale|hej|no),? )?czy\b/, "");
  if (/\bczy\b/.test(s)) return [];
  return COMMANDS.flatMap(({ forms: [imperative, future, infinitive], kinds }) => {
    // Somebody else's words: "Trener napisał: przesuń bieg"
    const own = (index: number) => !/:\s/.test(s.slice(0, index)) || /^(?:ok|dobra|dobrze|prosze)?\s*:/.test(s);
    const command = new RegExp(`\\b(?:${imperative})\\b`).exec(s);
    if (command && !asks && !startsWithWhether && own(command.index)) return kinds;
    const will = new RegExp(`\\b(?:${future})\\b`).exec(s);
    if (will && own(will.index)) return kinds;
    const polite = new RegExp(`\\b(${POLITE})\\s+((?:[^\\s,.?!]+\\s+){0,6}?)(?:${infinitive})\\b`).exec(s);
    const aboutSelf = polite !== null && /^(?:chce|chcial)/.test(polite[1]) && (startsWithWhether || asks);
    return polite && !aboutSelf && !OTHER_VERB.test(polite[2]) && own(polite.index) ? kinds : [];
  });
}

const hasMention = (text: string) => {
  // Any day: only whether something is named
  const { dates, times } = scan(text, "2026-01-01");
  return isNamed(dates) || isNamed(times);
};

// "I siłownię w piątek na 16", right after a card of a change
function isFollowUp(text: string): boolean {
  const [s, ...more] = sentences(text).filter(Boolean);
  if (s === undefined || more.length > 0 || s.split(/\s+/).length > 12) return false;
  if (/\?\s*$/.test(s) || /\b(?:czy|nie)\b/.test(s) || UNSURE.test(s)) return false;
  // Telling about the day: "a jutro mam egzamin o 8"
  if (/\b(?:mam|mialem|mialam|mamy|ide|jade|jestem|bede|bylem|bylam|wracam|musze|ma|jest|to)\b/.test(s)) return false;
  return (/^(?:i|a|oraz|jeszcze|potem)\b|\b(?:tez|takze)\b/.test(s) || /\bna\b/.test(s)) && hasMention(s);
}

// What the message asks for. afterCard: the previous assistant message had a card of a change. names: of the things the
// assistant may change, so that a block called "Usuń pliki" is not a command.
export function requestedKinds(question: string, afterCard: boolean, names: readonly string[] = []): Set<Kind> {
  // Only names with a command: one called "Nie" must not take the word out of "nie chcę przesunąć"
  const text = prepare(question, names.filter((name) => ANY_COMMAND.test(plain(name))));
  if (NEGATED.test(text) || TAKEN_BACK.test(text)) return new Set();
  const kinds = sentences(text).flatMap(commandKinds);
  return new Set(kinds.length === 0 && afterCard && isFollowUp(text) ? KINDS : kinds);
}

export const isRequest = (question: string, afterCard: boolean, names: readonly string[] = []) => requestedKinds(question, afterCard, names).size > 0;

// from: what is now ("czwartkowy", "z 17"); to: what should be ("na jutro"); any: not clear which ("w piątek o 16").
// vague: named in a way that code does not understand for sure ("po 18", "o 4", "w przyszły piątek")
// shared: several operations share the message, so a value may belong to another of them
export type Named<T> = { from: Set<T>; any: Set<T>; to: Set<T>; vague: boolean; shared?: true };
export const isNamed = ({ from, any, to, vague }: Named<unknown>) => vague || from.size + any.size + to.size > 0;
// by: "o 30 minut", to: "do 45 minut" or just "45 minut"
type Amount = { by: Set<number>; to: Set<number> };
export type Mentions = {
  dates: Named<IsoDate>;
  times: Named<number>;
  // "do 18"
  ends: Set<number>;
  minutes: Amount;
  km: Amount;
  weekdays: Set<number>;
  numbers: Set<number>;
  // "co tydzień", "w piątki", "całą serię": more than one day
  repeats: boolean;
};

export const mentions = (question: string, today: IsoDate, names: readonly string[] = []): Mentions => scan(prepare(question, names), today);

const WEEKDAY_PATTERNS = ["poniedzial\\w+|pon|pn", "wtor\\w+|wt", "srod(?:a|e|y|ow\\w+|zie)|sr", "czwart(?:ek|k)\\w*|czw|cz", "piat(?:ek|k)\\w*|pt", "sobo\\w+|sob|sb", "niedziel\\w+|niedz|nd"];
const WEEKDAY = WEEKDAY_PATTERNS.join("|");
const MONTHS = ["stycz", "lut", "mar", "kwie", "maj", "czerw", "lip", "sierp", "wrze", "pazdz", "listopad", "grud"];
const HOURS = ["pierwsz", "drug", "trzeci", "czwart", "piat", "szost", "siodm", "osm", "dziewiat", "dziesiat", "jedenast", "dwunast", "trzynast", "czternast", "pietnast", "szesnast", "siedemnast", "osiemnast", "dziewietnast", "dwudziest"];
const COUNTS = new Map([["pol", 0.5], ["raz", 1], ["jeden", 1], ["poltorej", 1.5], ["dwa", 2], ["dwie", 2], ["trzy", 3], ["cztery", 4], ["piec", 5], ["szesc", 6], ["siedem", 7]]);
const NEAR_DAYS = new Map([["przedwczoraj", -2], ["wczoraj", -1], ["dzis", 0], ["jutr", 1], ["pojutrz", 2]]);
const PREPOSITION = "(?:\\b(na|do|z|ze|od|w|we|o|po|przed|godzin\\w*|godz\\.?)\\s+)?";

const weekdayIn = (text: string) => WEEKDAY_PATTERNS.findIndex((p) => new RegExp(`^(?:${p})$`).test(text)) + 1;

function scan(question: string, today: IsoDate): Mentions {
  let text = question;
  const dates: Named<IsoDate> = { from: new Set(), any: new Set(), to: new Set(), vague: false };
  const times: Named<number> = { from: new Set(), any: new Set(), to: new Set(), vague: false };
  const minutes: Amount = { by: new Set(), to: new Set() };
  const km: Amount = { by: new Set(), to: new Set() };
  const ends = new Set<number>();
  // Every pass takes its words out, so that "8 km" is not read again as an hour
  const take = (pattern: string, use: (groups: (string | undefined)[]) => void) => {
    text = text.replace(new RegExp(pattern, "g"), (...args) => {
      use(args.slice(1, args.findIndex((a, i) => i > 0 && typeof a === "number")));
      return " # ";
    });
  };
  const number = (s: string) => COUNTS.get(s) ?? Number(s.replace(",", "."));

  const weekdays = new Set([...text.matchAll(new RegExp(`\\b(?:${WEEKDAY})\\b`, "g"))].map((m) => weekdayIn(m[0])));
  if (/\b(?:codziennie|co ?dzien|kazdego dnia)\b/.test(text)) for (let d = 1; d <= 7; d++) weekdays.add(d);
  if (/\b(?:robocz\w+|powszedni\w*)\b/.test(text)) for (let d = 1; d <= 5; d++) weekdays.add(d);
  if (/\bweekend\w*\b/.test(text)) weekdays.add(6).add(7);
  const numbers = new Set([...text.matchAll(/\d+(?:[.,]\d+)?|[a-z]+/g)].map((m) => number(m[0])).filter((n) => !Number.isNaN(n)));

  const repeats =
    /\b(?:cal[aey]j? seri\w*|codziennie|co ?dzien|co tydzien|kazd\w+|zawsze|na stale|wszystkie|od teraz|poniedzialki|wtorki|czwartki|piatki|w (?:srody|soboty))\b/.test(text);
  const afternoon = /\b(?:po poludniu|popoludni\w+|wieczor\w*)\b/.test(text);
  const morning = /\b(?:rano|z rana|nad ranem|w nocy)\b/.test(text);
  take("\\bpo poludniu\\b", () => {});

  take("\\b(?:(o|na|do|przez)\\s+)?(\\d+(?:[.,]\\d+)?|pol|poltorej|dwie|trzy|cztery)\\s*(?:(h|godz(?:in[aye]?)?)\\b(?:\\s*(?:i\\s+)?(\\d+)\\s*min\\w*)?|min(?:ut\\w*)?\\b)", ([role, amount, hour, rest]) => {
    minutes[role === "o" ? "by" : "to"].add(number(amount!) * (hour ? 60 : 1) + Number(rest ?? 0));
  });
  take(`\\b(?:(o|na|do|przez)\\s+)?(godzine|kwadrans)\\b(?!\\s*(?:\\d|(?:${HOURS.join("|")})a\\b))`, ([role, unit]) => minutes[role === "o" ? "by" : "to"].add(unit === "kwadrans" ? 15 : 60));
  take("\\b(?:(o|na|do)\\s+)?(\\d+(?:[.,]\\d+)?)\\s*(?:km|kilometr\\w*)\\b", ([role, amount]) => km[role === "o" ? "by" : "to"].add(number(amount!)));
  take("\\b\\d+\\s*(?:x|razy|raz)\\b", () => {});

  const addDate = (role: string | undefined, found: IsoDate[]) => {
    if (found.length === 0 || role === "po" || role === "przed") dates.vague = true;
    else for (const d of found) dates[role === "na" || role === "do" ? "to" : role === "z" || role === "ze" || role === "od" ? "from" : "any"].add(d);
  };
  // Without a year the nearest such day from today on
  const onDay = (day: number, month: number, year?: string): IsoDate[] => {
    const at = (y: number) => `${y}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
    const thisYear = Number(today.slice(0, 4));
    return [at(year ? Number(year) : at(thisYear) < today ? thisYear + 1 : thisYear)].filter((d) => isoDateSchema.safeParse(d).success);
  };
  take(`${PREPOSITION}\\b(\\d{4}-\\d{2}-\\d{2})\\b`, ([role, date]) => addDate(role, [date!]));
  take(`${PREPOSITION}\\b(\\d{1,2})\\.(0?[1-9]|1[0-2])(?:\\.(\\d{4}))?\\b(?!:)`, ([role, day, month, year]) => addDate(role, onDay(Number(day), Number(month), year)));
  take(`${PREPOSITION}\\b(\\d{1,2})\\s+(${MONTHS.join("|")})\\w*(?:\\s+(\\d{4}))?\\b`, ([role, day, month, year]) => addDate(role, onDay(Number(day), MONTHS.indexOf(month!) + 1, year)));
  const weekAway = /\bza (?:tydzien|\w+ tygodni\w*)\b/.test(text);
  if ((weekAway && weekdays.size > 0) || /\b(?:przyszl|nastepn|kolejn|zeszl|ostatni)\w*\b/.test(text)) dates.vague = true;
  take("\\bza (\\w+) dni\\b", ([amount]) => addDate("na", Number.isNaN(number(amount!)) ? [] : [addDays(today, number(amount!))]));
  take("\\bza (?:(dwa|trzy|\\d) )?tydzien\\b|\\bza (dwa|trzy|\\d) tygodnie\\b", ([, amount]) => addDate("na", [addDays(today, 7 * number(amount ?? "1"))]));
  // "jutrzejszy", "dzisiejszy" can only be about now
  take(`${PREPOSITION}\\b(${[...NEAR_DAYS.keys()].join("|")})(\\w*sz)?\\w*\\b`, ([role, day, adjective]) => {
    addDate(adjective ? "z" : role, [addDays(today, NEAR_DAYS.get(day!)!)]);
  });
  take(`${PREPOSITION}\\b(${WEEKDAY})\\b\\.?`, ([role, word]) => {
    // "w piątki" is a habit, not a day
    if (/(?:alki|orki|artki|iatki)$/.test(word!)) return;
    const ahead = (weekdayIn(word!) - weekdayOf(today) + 7) % 7;
    const adjective = /(?:owy|owa|owe|owego|owej|owym|ni|nia|nie|niego|niej|nim|lny|lna|lne|lnego|lnej|lnym)$/.test(word!) && !/^niedz(?:iel[aeiy])?$/.test(word!);
    addDate(adjective ? "z" : role, ahead === 0 ? [today, addDays(today, 7)] : [addDays(today, ahead)]);
    // "Na wtorek" said on a Tuesday: today or in a week?
    if (ahead === 0 && !adjective && role !== "z" && role !== "ze") dates.vague = true;
  });

  // An hour as the person means it; null = better ask
  const hour = (h: number, m: number, exact: boolean): number | null => {
    if (h > 23 || m > 59 || (h === 12 && morning)) return null;
    if (afternoon) return (h < 12 ? h + 12 : h) * 60 + m;
    return h >= 1 && h <= 5 && !morning && !exact ? null : h * 60 + m;
  };
  const addTime = (role: string | undefined, min: number | null) => {
    if (min === null || role === "po" || role === "przed") times.vague = true;
    else if (role === "do") ends.add(min);
    else times[role === "na" ? "to" : role === "z" || role === "ze" ? "from" : "any"].add(min);
  };
  // "na godzinę 16"
  text = text.replace(/\b(na|o|od|do|z|po|przed)\s+(?:godzin\w*|godz\.?|g\.)\s+/g, "$1 ");
  const clock = "(\\d{1,2})(?:[:.](\\d{2}))?";
  take(`${PREPOSITION}\\b${clock}\\s*[-–—]\\s*${clock}\\b`, ([role, h, m, endH, endM]) => {
    addTime(role === "na" ? "na" : "o", hour(Number(h), Number(m ?? 0), h!.startsWith("0")));
    addTime("do", hour(Number(endH), Number(endM ?? 0), endH!.startsWith("0")));
  });
  take(`${PREPOSITION}\\b(\\d{1,2})[:.](\\d{2})\\b`, ([role, h, m]) => addTime(role, hour(Number(h), Number(m), h!.startsWith("0"))));
  take("\\b(na|do|z|ze|od|o|po|przed|godzin\\w*|godz\\.?)\\s+(\\d{1,2})\\b(?![.,:]?\\d)", ([role, h]) => addTime(role, hour(Number(h), 0, false)));
  take(`\\b(na|do|od|o|po|przed|godzin\\w*)\\s+(${HOURS.join("|")})(?:a|ej)\\b(\\s+(?:pierwsz|drug|trzeci|piec|dziesiec|pietnascie|dwadziescia|trzydziesci|czterdziesci|piecdziesiat)\\w*)?`, ([role, word, more]) => {
    const h = HOURS.indexOf(word!) + 1;
    addTime(role, more ? null : hour(h, 0, false));
  });
  take("\\bw poludnie\\b", () => addTime("o", 720));
  if (/\bpolnoc\w*\b/.test(text)) times.vague = true;

  return { dates, times, ends, minutes, km, weekdays, numbers, repeats };
}
