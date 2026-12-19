// Does the message ask for exactly this change? Turned around: a change is confirmed only when EVERY word of the message
// is accounted for: the command, the thing, its new or current values, or a word without a meaning of its own. One word
// that code does not understand ("trener chce", "jeśli", "albo", "nie") is enough for a click.
import type { IsoDate } from "@/components/controls/calendar-math";
import { isoDateSchema } from "@/features/calendar/schemas";
import { addDays, weekdayOf } from "@/features/calendar/view-range";
import type { Kind } from "./operations";

// Lower case without Polish letters: many people type without them
export const plain = (text: string) => text.toLowerCase().replace(/ł/g, "l").normalize("NFD").replace(/\p{M}/gu, "").replace(/\p{Z}/gu, " ");

// Words ---------------------------------------------------------------------------------------------------------------

const ENDING = "(?:|[aeiouy]|ie|iem|iu|em|um|om|ami|iami|ach|iach|ow|owi|owie|ej|ego|emu|ym|ymi|ych|im|imi|ich|ze)";
// The last consonant changes too: "nauka" and "nauce", "dentysta" and "dentyście", "Tomek" and "Tomka"
const CHANGES_TO = [["k", "c"], ["t", "ci"], ["d", "dzi"], ["g", "dz"], ["r", "rz"]].map(([a, b]) => [new RegExp(`^${a}${ENDING}$`), new RegExp(`^${b}e$`)]).concat([[/^ek$/, new RegExp(`^ki?${ENDING}$`)]]);
const SIMPLE = new RegExp(`^${ENDING}$`);

// One word in two forms of the Polish declension
export function sameWord(a: string, b: string): boolean {
  if (a === b) return true;
  let same = 0;
  while (same < Math.min(a.length, b.length) && a[same] === b[same]) same++;
  const [x, y] = [a.slice(same), b.slice(same)];
  return same >= 3 && ((SIMPLE.test(x) && SIMPLE.test(y)) || CHANGES_TO.some(([p, q]) => (p.test(x) && q.test(y)) || (p.test(y) && q.test(x))));
}
export const wordsOf = (text: string) => plain(text).match(/[\p{L}\p{N}]+/gu) ?? [];
const FILLERS = new Set("na do z ze od w we o u i a oraz prosze dzieki dziekuje hej czesc ok okej dobra dobrze super mi sobie moj moja moje mojego mojej moim to ten ta te tego tej ja go je jeszcze tylko tez takze jednak".split(" "));
// Words without a meaning only next to some kinds. A habit: "też we wtorek" adds a day, "o 2 razy" is a difference.
const KIND_FILLERS = (kind: Kind) => (word: string) =>
  kind === "change_habit" ? FILLERS.has(word) && !/^(?:tez|takze|jeszcze|o)$/.test(word) : FILLERS.has(word) || (kind !== "add_task" && /^(?:kalendarz[au]?|planu|planie)$/.test(word)) || (/^(?:add_block|plan_)/.test(kind) && /^now(?:y|a|e|ego)$/.test(word)) || (/check_habit$/.test(kind) && word === "za") || (kind === "add_task" && word === "termin");

// A word together with the preposition before it ("z danielem"): the ending tells who it is then
const LINKS = /^(?:z|ze|do|dla|od|u|o|na|w|we|po|za|przed|pod|nad)$/;
export const tokensOf = (text: string) => withLinks(wordsOf(text));
const withLinks = (words: string[]) => words.map((w, i) => (i > 0 && LINKS.test(words[i - 1]) ? `${words[i - 1].replace(/^(z|w)e$/, "$1")} ${w}` : w));
const bare = (token: string) => token.slice(token.indexOf(" ") + 1);
// "Daniela" can be Daniel or Daniela, so a linked word of a name needs the same preposition and the same form
const isCalled = (token: string, nameToken: string) => (nameToken.includes(" ") ? token === nameToken : sameWord(bare(token), nameToken));
// "Nauka" in "Nauka do kolokwium": a thing is not called only by what follows
export function isMain(name: string, tokens: string[]): boolean {
  const all = tokensOf(name);
  const end = all.findIndex((t, i) => i > 0 && LINKS.test(t));
  return tokens.some((t) => (end === -1 ? all : all.slice(0, end)).some((x) => isCalled(t, x)));
}
// A new title is written as in the message; only its first word may be in another case ("dodaj naukę")
export const inTitle = (title: string, token: string) => wordsOf(title).some((w, i) => (i === 0 ? sameWord(w, bare(token)) : w === bare(token)));
export const hasTitle = (title: string, tokens: string[]) => wordsOf(title).every((w, i) => tokens.some((t) => (i === 0 ? sameWord(w, bare(t)) : w === bare(t))));
export const isFiller = (word: string) => FILLERS.has(word);
// The words of a list that are in a name
export const namedBy = (name: string, words: string[]) => words.filter((w) => bare(w).length > 2 && !FILLERS.has(bare(w)) && tokensOf(name).some((n) => isCalled(w, n)));

// What a thing or its value may be called, besides its name
const KIND_WORDS: Partial<Record<Kind, RegExp>> = {
  move_block: /^(?:blok\w{0,3}|godzine)$/,
  resize_block: /^(?:blok\w{0,3}|dlugosc)$/,
  add_block: /^blok\w{0,3}$/,
  move_workout: /^(?:trening\w{0,3}|godzine)$/,
  plan_run: /^spokojn(?:y|ego)$/,
  plan_gym: /^(?:trening\w{0,3}|silowni\w?|szablon\w{0,2})$/,
  change_distance: /^(?:trening\w{0,3}|dystans\w{0,2})$/,
  check_habit: /^(?:nawyk\w{0,2}|jako|zrobion[ayeo]|zrobil[ae]m)$/,
  uncheck_habit: /^(?:nawyk\w{0,2}|odhaczenie)$/,
  change_habit: /^nawyk\w{0,2}$/,
  add_task: /^(?:zadanie|projek\w{1,3})$/,
  complete_task: /^(?:zadanie|jako|zrobion[ayeo]|zrobil[ae]m|ukonczon[ayeo]|gotow[ayeo])$/,
  change_task_due: /^(?:termin|zadani[ea])$/,
  change_project_due: /^(?:termin|projek\w{1,3})$/,
};

// Commands ------------------------------------------------------------------------------------------------------------

// [imperative, "will you", infinitive], and what each group may change
const MOVES: Kind[] = ["move_block", "move_workout", "change_task_due", "change_project_due"];
const ADDS: Kind[] = ["add_block", "plan_run", "plan_gym", "add_task"];
const COMMANDS: [string, string, string, Kind[]][] = [
  ["przesun|przenies|przeloz|odloz|przestaw|przerzuc|przepisz", "przesuniesz|przeniesiesz|przelozysz|odlozysz|przestawisz|przerzucisz|przepiszesz", "przesunac|przeniesc|przelozyc|odlozyc|przestawic|przerzucic|przepisac", MOVES],
  ["dodaj|wstaw|wpisz|zaplanuj|zapisz|dopisz|zarezerwuj", "dodasz|wstawisz|wpiszesz|zaplanujesz|zapiszesz|dopiszesz|zarezerwujesz", "dodac|wstawic|wpisac|zaplanowac|zapisac|dopisac|zarezerwowac", [...ADDS, "resize_block", "change_distance"]],
  ["wrzuc", "wrzucisz", "wrzucic", [...MOVES, ...ADDS]],
  ["skroc|zmniejsz", "skrocisz|zmniejszysz", "skrocic|zmniejszyc", ["resize_block", "change_distance"]],
  ["wydluz|przedluz|zwieksz", "wydluzysz|przedluzysz|zwiekszysz", "wydluzyc|przedluzyc|zwiekszyc", ["resize_block", "change_distance"]],
  ["zmien|ustaw", "zmienisz|ustawisz", "zmienic|ustawic", [...MOVES, "resize_block", "change_distance", "change_habit"]],
  ["odhacz|oznacz|zaznacz|zakoncz|ukoncz|zalicz", "odhaczysz|oznaczysz|zaznaczysz|zakonczysz|ukonczysz|zaliczysz", "odhaczyc|oznaczyc|zaznaczyc|zakonczyc|ukonczyc|zaliczyc", ["check_habit", "complete_task"]],
  ["odznacz|cofnij", "odznaczysz|cofniesz", "odznaczyc|cofnac", ["uncheck_habit"]],
  ["usun|skasuj|wykresl|skresl", "usuniesz|skasujesz|wykreslisz|skreslisz", "usunac|skasowac|wykreslic|skreslic", ["delete_block"]],
  ["wstrzymaj|zawies|zarchiwizuj", "wstrzymasz|zawiesisz|zarchiwizujesz", "wstrzymac|zawiesic|zarchiwizowac", ["pause_habit"]],
];
// "Żebyś przesunął", "żebyś dodała"
const past = (infinitives: string) => infinitives.split("|").map((v) => (v.endsWith("nac") ? `${v.slice(0, -3)}n(?:al|ela)` : `${v.slice(0, -1)}la?`)).join("|");
// chcee = "chcę", see prepare(): "chce" is somebody else
const FORMS = COMMANDS.map(([imperative, future, infinitive, kinds]) => ({
  kinds,
  imperative: imperative.split("|")[0],
  patterns: [
    { asks: false, pattern: new RegExp(`\\b()()(${imperative})\\b`) },
    { asks: true, pattern: new RegExp(`(?:\\bczy )?\\b()()(${future})\\b`) },
    { asks: true, pattern: new RegExp(`(?:\\bczy )?\\b(mozesz|moglbys|moglabys|da sie)\\b(.*?)\\b(${infinitive})\\b`) },
    { asks: false, pattern: new RegExp(`\\b(chcee|chcialbym|chcialabym|prosze|musze)\\b(.*?)\\b(${infinitive})\\b`) },
    { asks: false, pattern: new RegExp(`\\b(chcee|chcialbym|chcialabym),? zebys\\b(.*?)\\b(${past(infinitive)})\\b`) },
  ],
}));

const ANY_FORM = new RegExp(`\\b(?:${COMMANDS.flatMap((x) => x.slice(0, 3)).join("|")})\\b`);
export const hasCommand = (text: string) => ANY_FORM.test(text);

// imperative: the plain form of the group; verb: the form that was used; rest: the message without the command; before: what stands before it
type Command = { imperative: string; verb: string; kinds: Kind[]; rest: string; before: string; asks: boolean };

export function findCommand(text: string, kind?: Kind): Command | null {
  for (const { kinds, imperative, patterns } of FORMS) {
    if (kind && !kinds.includes(kind)) continue;
    for (const { pattern, asks } of patterns) {
      const m = pattern.exec(text);
      if (m) return { imperative, verb: m[3], kinds, asks, before: text.slice(0, m.index), rest: `${text.slice(0, m.index)} ${m[2]} ${text.slice(m.index + m[0].length)}` };
    }
  }
  return null;
}

// Values --------------------------------------------------------------------------------------------------------------

// from: the current one ("czwartkowy", "z 17"); to: the new one ("na jutro"); any: either ("w piątek o 16"); by: "o 30
// minut", sign: "później" or "wcześniej"; end: "do 18". Several values: any of them ("wtorkowy", said on a Tuesday).
export type Field = "day" | "hour" | "length" | "km" | "count" | "weekdays";
export type Value = { field: Field; role: "from" | "to" | "any" | "by" | "end"; values: (IsoDate | number)[]; sign?: 1 | -1; bare?: boolean };

const NUMBERS = new Map([["pol", 0.5], ["raz", 1], ["jeden", 1], ["jedna", 1], ["poltorej", 1.5], ["dwa", 2], ["dwie", 2], ["trzy", 3], ["cztery", 4], ["piec", 5], ["szesc", 6], ["siedem", 7]]);
const NEAR_DAYS = new Map([["przedwczoraj", -2], ["wczoraj", -1], ["dzis", 0], ["jutr", 1], ["pojutrz", 2]]);
const MONTHS = ["stycznia", "lutego", "marca", "kwietnia", "maja", "czerwca", "lipca", "sierpnia", "wrzesnia", "pazdziernika", "listopada", "grudnia"];
const HOURS = ["pierwsz", "drug", "trzeci", "czwart", "piat", "szost", "siodm", "osm", "dziewiat", "dziesiat", "jedenast", "dwunast", "trzynast", "czternast", "pietnast", "szesnast", "siedemnast", "osiemnast", "dziewietnast", "dwudziest"];
const WEEKDAY_STEMS = ["pon|pn|poniedzialek|poniedzialku", "wt|wtorek|wtorku", "sr|srod[aeyo]|srodzie", "cz|czw|czwartek|czwartku", "pt|piatek|piatku", "sb|sob|sobot[aeyo]", "nd|niedz|niedziel[aeio]"];
const PLURALS = ["poniedzialki", "wtorki", "srody", "czwartki", "piatki", "soboty", "niedziele"];
const ADJECTIVES = ["poniedzialkow", "wtorkow", "srodow", "czwartkow", "piatkow", "sobotni", "niedzieln"];
const dayIndex = (list: string[], word: string) => list.findIndex((p) => new RegExp(`^(?:${p})$`).test(word));

// More than one day: the whole series of a block
export const REPEATS = /\b(?:cal[aey]j? seri\w*|codziennie|co ?dzien|co tydzien|kazd\w+|zawsze|na stale|wszystkie|od teraz|poniedzialki|wtorki|czwartki|piatki|w (?:srody|soboty))\b/;

const NUMBER = `\\d+(?:[.,]\\d+)?|${[...NUMBERS.keys()].join("|")}`;
const LENGTH = `(?:(${NUMBER})\\s*)?(h|godz|godzin[aey]?|min|minut[aey]?|kwadrans\\w*)\\b(?:\\s*(?:i\\s+)?(\\d+)\\s*min\\w*)?`;
const PREPOSITION = "(?:\\b(na|do|z|ze|od|w|we|o)\\s+)?";

// Takes the values out of a text. What it cannot read for sure ("na 4", "po 18", "w przyszły piątek") stays in `rest`.
export function readValues(source: string, today: IsoDate, habit: boolean): { values: Value[]; rest: string } {
  const values: Value[] = [];
  let text = source;
  const take = (pattern: string, use: (groups: (string | undefined)[]) => Value[] | null) => {
    text = text.replace(new RegExp(pattern, "g"), (whole, ...args) => {
      const found = use(args);
      if (found) values.push(...found);
      return found ? " # " : whole;
    });
  };
  const number = (s: string) => NUMBERS.get(s) ?? Number(s.replace(",", "."));
  const role = (preposition?: string): Value["role"] => (preposition === "na" || preposition === "do" ? "to" : preposition === "z" || preposition === "ze" || preposition === "od" ? "from" : "any");

  // "na godzinę 16" is an hour, not a length
  text = text.replace(new RegExp(`\\b(na|o|od|do|z|po|przed)\\s+(?:godzin\\w*|godz|g)\\s+(?=\\d|(?:${HOURS.join("|")})(?:a|ej)\\b)`, "g"), "$1 ");

  // Amounts
  const minutes = (n: string | undefined, unit: string, rest?: string) => number(n ?? "1") * (/^[hg]/.test(unit) ? 60 : unit.startsWith("kw") ? 15 : 1) + Number(rest ?? 0);
  const direction = (word?: string) => (word === undefined ? undefined : word === "wczesniej" ? -1 : 1);
  const DIRECTION = "(?:\\s+(wczesniej|pozniej|dalej))";
  const isAlone = (n: string | undefined, unit: string) => n === undefined && /^(?:h|godz|min)/.test(unit) && !/^godzin[aey]$/.test(unit);
  take(`\\bz\\s+(\\d+(?:[.,]\\d+)?)\\s+(?:km\\s+)?na\\s+(\\d+(?:[.,]\\d+)?)\\s*(km|min\\w*|razy|x)\\b(?:\\s+(?:w tygodniu|tygodniowo))?`, ([a, b, unit]) => {
    const field = unit === "km" ? "km" : unit!.startsWith("min") ? "length" : "count";
    return [{ field, role: "from", values: [number(a!)] }, { field, role: "to", values: [number(b!)] }];
  });
  take(`(?:\\bo\\s+)?\\b${LENGTH}${DIRECTION}\\b`, ([n, unit, rest, word]) => (isAlone(n, unit!) ? null : [{ field: "length", role: "by", values: [minutes(n, unit!, rest)], sign: direction(word) }]));
  take(`\\b(o|na|do|przez)\\s+${LENGTH}`, ([preposition, n, unit, rest]) => (isAlone(n, unit!) ? null : [{ field: "length", role: preposition === "o" ? "by" : "to", values: [minutes(n, unit!, rest)] }]));
  take(`\\b${LENGTH}`, ([n, unit, rest]) => (n === undefined ? null : [{ field: "length", role: "to", values: [minutes(n, unit!, rest)] }]));
  take(`(?:\\b(o|na|do)\\s+)?\\b(\\d+(?:[.,]\\d+)?)\\s*(?:km|kilometr\\w*)\\b`, ([preposition, n]) => [{ field: "km", role: preposition === "o" ? "by" : "to", values: [number(n!)] }]);
  take(`(?:\\bna\\s+)?\\b(${NUMBER})\\s*(?:razy|raz|x)\\b(?:\\s+(?:w tygodniu|tygodniowo))?`, ([n]) => [{ field: "count", role: "to", values: [number(n!)] }]);
  take(`\\bo\\s+(?:(${NUMBER})\\s+)?(dzien|dni|tydzien|tygodnie|tygodni)\\b${DIRECTION}?`, ([n, unit, word]) => [{ field: "day", role: "by", values: [number(n ?? "1") * (unit!.startsWith("t") ? 7 : 1)], sign: direction(word) ?? 1 }]);

  if (habit) {
    const weekday = (word: string) => Math.max(dayIndex(WEEKDAY_STEMS, word), PLURALS.indexOf(word)) + 1;
    const any = `(${[...WEEKDAY_STEMS, ...PLURALS].join("|")})`;
    const all: number[] = [];
    const add = (...days: number[]) => (all.push(...days), []);
    take(`\\bod\\s+${any}\\s+do\\s+${any}\\b`, ([a, b]) => (weekday(a!) < weekday(b!) ? add(...Array.from({ length: weekday(b!) - weekday(a!) + 1 }, (_, i) => weekday(a!) + i)) : null));
    take("\\b(?:codziennie|co ?dzien|kazdego dnia)\\b", () => add(1, 2, 3, 4, 5, 6, 7));
    take("\\b(?:w )?dni robocze\\b", () => add(1, 2, 3, 4, 5));
    take("\\bw weekendy?\\b", () => add(6, 7));
    take(`(?<!\\b(?:z|ze|od)\\s+)\\b${any}\\b`, ([day]) => add(weekday(day!)));
    if (all.length > 0) values.push({ field: "weekdays", role: "to", values: [[...new Set(all)].sort((a, b) => a - b).join()] });
    return { values, rest: text };
  }

  // Days; without a year the nearest such date from today on
  const onDay = (preposition: string | undefined, day: string, month: number, year?: string): Value[] | null => {
    const at = (y: number) => `${y}-${String(month).padStart(2, "0")}-${day.padStart(2, "0")}`;
    const thisYear = Number(today.slice(0, 4));
    const date = at(year ? Number(year) : at(thisYear) < today ? thisYear + 1 : thisYear);
    return isoDateSchema.safeParse(date).success ? [{ field: "day", role: role(preposition), values: [date] }] : null;
  };
  const after = (n: string | undefined, days: number): Value[] => [{ field: "day", role: "to", values: [addDays(today, number(n ?? "1") * days)] }];
  take(`${PREPOSITION}\\b(\\d{1,2})\\.(0?[1-9]|1[0-2])(?:\\.(\\d{4}))?\\b(?!:)`, ([p, day, month, year]) => onDay(p, day!, Number(month), year));
  take(`${PREPOSITION}\\b(\\d{1,2})\\s+(${MONTHS.join("|")})\\b(?:\\s+(\\d{4}))?`, ([p, day, month, year]) => onDay(p, day!, MONTHS.indexOf(month!) + 1, year));
  take("\\bza (\\d+|dwa|trzy|cztery|piec) dni\\b", ([n]) => after(n, 1));
  take("\\bza (?:(\\d|dwa|trzy) tygodnie|tydzien)\\b", ([n]) => after(n, 7));
  // "Jutrzejszy", "czwartkowy" can only be about now
  take(`${PREPOSITION}\\b(${[...NEAR_DAYS.keys()].join("|")})(?:(\\w*sz\\w+)|iaj|[aoe])?\\b`, ([p, day, adjective]) => [{ field: "day", role: adjective ? "from" : role(p), values: [addDays(today, NEAR_DAYS.get(day!)!)] }]);
  const ahead = (index: number) => (index + 1 - weekdayOf(today) + 7) % 7;
  take(`\\b(${ADJECTIVES.join("|")})(?:[yaei]|ego|ej|emu|ym|im)?\\b`, ([word]) => {
    const days = ahead(ADJECTIVES.indexOf(word!));
    return [{ field: "day", role: "from", values: days === 0 ? [today, addDays(today, 7)] : [addDays(today, days)] }];
  });
  take(`${PREPOSITION}\\b(${WEEKDAY_STEMS.join("|")})\\b`, ([p, word]) => {
    const days = ahead(dayIndex(WEEKDAY_STEMS, word!));
    // "Na wtorek" on a Tuesday: today or in a week? "W środy" is more than one day.
    return days === 0 || (/^(?:srody|soboty)$/.test(word!) && !/^(?:z|ze|od|do)$/.test(p ?? "")) ? null : [{ field: "day", role: role(p), values: [addDays(today, days)] }];
  });

  // Hours
  const DAY_PART = /\b(?:(po poludniu|wieczorem)|rano|z rana|w nocy)\b/;
  const part = DAY_PART.exec(text);
  const late = part !== null && part[1] !== undefined;
  const hour = (preposition: string | undefined, h: string, m: string | undefined): Value[] | null => {
    const n = Number(h);
    if (n > 23 || Number(m ?? 0) > 59 || (part && !late && n > 11)) return null;
    // 4:00 or 16:00?
    if (n >= 1 && n <= 5 && !part && !h.startsWith("0")) return null;
    const min = (late && n < 12 ? n + 12 : n) * 60 + Number(m ?? 0);
    return [{ field: "hour", role: preposition === "do" ? "end" : preposition === "od" ? "any" : role(preposition), values: [min], ...(m === undefined && !part && { bare: true }) }];
  };
  const before = values.length;
  const clock = "(\\d{1,2})(?:[:.](\\d{2}))?";
  take(`${PREPOSITION}\\b${clock}\\s*[-–—]\\s*${clock}\\b`, ([p, h, m, endH, endM]) => {
    const [start, end] = [hour(p, h!, m), hour("do", endH!, endM)];
    return start && end ? [...start, ...end] : null;
  });
  take(`${PREPOSITION}\\b(\\d{1,2})[:.](\\d{2})\\b`, ([p, h, m]) => hour(p, h!, m));
  take("\\b(na|do|z|ze|od|o)\\s+(\\d{1,2})\\b(?![.,:]?\\d)", ([p, h]) => hour(p, h!, undefined));
  take(`\\b(na|do|od|o)\\s+(${HOURS.join("|")})(?:a|ej)\\b`, ([p, word]) => hour(p, String(HOURS.indexOf(word!) + 1), undefined));
  take("\\bw poludnie\\b", () => [{ field: "hour", role: "any", values: [720] }]);
  // Without an hour "rano" stays: the person named a time and nobody can read it
  if (values.length > before) text = text.replace(DAY_PART, " ");
  return { values, rest: text };
}

// The message for one operation ---------------------------------------------------------------------------------------

// name: of the thing, or the title of a new one. Quoted or word for word, a name becomes one mark, so that nothing in it
// is read as a command or a value.
const mark = (names: string[], name: string) => `§${names.indexOf(name)}`;

export function prepare(question: string, names: string[]): string {
  // "Chcę" and "chce" differ only in a Polish letter
  const letters = question.replace(/(?<!\p{L})chcę(?!\p{L})/giu, "chcee").replace(/(?<!\p{L})że(?!\p{L})/giu, "żee");
  const quotes = letters.replace(/[„“"«]([^”"“»]*)(?:[”"“»]|$)/g, (_, inside: string) => {
    const name = names.find((n) => wordsOf(inside).length > 0 && wordsOf(inside).every((w) => wordsOf(n).some((x) => sameWord(w, x))));
    return name === undefined ? " cytat " : ` ${mark(names, name)} `;
  });
  let text = plain(quotes).replace(/\b(pon|pn|wt|sr|czw|cz|pt|sob|sb|niedz|nd|godz|g|nr)\./g, "$1 ");
  for (const name of names.filter((n) => /\p{L}{3}/u.test(n)).sort((a, b) => b.length - a.length)) {
    const escaped = plain(name).trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    text = text.replace(new RegExp(`(?<![\\p{L}\\p{N}§])${escaped}(?![\\p{L}\\p{N}])`, "gu"), ` ${mark(names, name)} `);
  }
  // A polite "ok?" at the end, and the rest of a plan that stays
  return text.replace(/[,\s]+(?:ok|okej|dobrze|dobra|prosze)\s*\?+\s*$/, "").replace(/,?\s+a reszte zostaw\b/, " ").trim();
}

// words: all of the message; own: those that name the thing; typed: it is only called by its type ("trening"); left: words nobody understands
export type Reading = { asked: boolean; verb: string | null; values: Value[]; words: string[]; own: string[]; typed: boolean; left: string[] };

// name: of the thing; title: of a new one
export function readMessage(text: string, kind: Kind, { name, title }: { name?: string; title?: string }, allNames: string[], today: IsoDate): Reading {
  const command = findCommand(text, kind);
  const { values, rest } = readValues(command?.rest ?? text, today, kind === "change_habit");
  const isFree = KIND_FILLERS(kind);
  const split = (part: string) => withLinks(part.match(/§\d+|[\p{L}\p{N}]+|\?/gu) ?? []);
  const unmark = (token: string) => (bare(token).startsWith("§") ? tokensOf(allNames[Number(bare(token).slice(1))]) : [token]);
  const isOwn = (token: string) => (name !== undefined && tokensOf(name).some((n) => isCalled(token, n))) || (title !== undefined && inTitle(title, token));
  const words = split(text).flatMap(unmark);
  const own: string[] = [];
  const left: string[] = [];
  let typed = false;
  for (const token of split(rest)) {
    const word = bare(token);
    const isType = KIND_WORDS[kind]?.test(word) === true;
    if (word.startsWith("§") && [name, title].includes(allNames[Number(word.slice(1))])) own.push(...unmark(token));
    else if (isOwn(token) && (isType || !/^(?:zadanie|projekt|nawyk|blok)$/.test(word))) own.push(token);
    else if (!isType && !isFree(word) && !(word === "?" && command?.asks)) left.push(word);
    typed ||= isType && /^(?:blok|trening|silowni|szablon|zadani|projek|nawyk|termin)/.test(word);
  }
  // "Mama mówi: przesuń", "kiedy przesuniesz": what stands before the command in its part of the sentence. A colon is
  // not a border.
  const lead = split(readValues(command?.before.split(/[,.!?;\n]/).at(-1) ?? "", today, false).rest);
  const asked = command !== null && (command.asks || !text.includes("?")) && lead.every((t) => isFree(bare(t)) || bare(t).startsWith("§") || isOwn(t) || KIND_WORDS[kind]?.test(bare(t)));
  return { asked, verb: command?.verb ?? null, values, words, own, typed, left };
}
