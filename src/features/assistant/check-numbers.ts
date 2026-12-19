import { MONTHS_GENITIVE } from "@/features/calendar/pl";
import type { Fact } from "./context/facts";

const MAX_NUMBERS = 5;
// 1 240 and 1 127,87; then 7:35, 17.11, 42,4 and 48
const NUMBER = /(?:\d{1,3}(?:[ \u00a0\u202f]\d{3})+(?!\d)(?:,\d+)?|\d+(?:(?::\d+)+|(?:\.\d+)+|,\d+)?)(?:[ \u00a0]?%)?/g;
// "17 listopada 2026", "od 4 do 17 listopada", "15/16.11": up to four days with one month
const DAYS = new RegExp(
  `(?<![\\d.,:])((?:\\d{1,2}(?:\\s?[–/,-]\\s?|\\s(?:do|a|i|oraz|lub|albo|na)\\s)){0,3}\\d{1,2})(?:\\s(${MONTHS_GENITIVE.join("|")})(?:\\s(\\d{4}))?|\\.(\\d{1,2})(?!\\d))`,
  "gi",
);
const HOURS_AND_MINUTES = /(\d+)\s?(?:h|godz[\p{L}.]*)\s(?:i\s)?(\d+)\s?min[\p{L}.]*/gu;
const FULL_HOURS = /(?<![\d.,:])(\d+)\s?(?:h|godz)/g;
// The phone numbers from the instructions, unless they measure something
const EMERGENCY = /(?<![\d.,:])(?:112|116\s?123)(?!\d|[.,:]\d|\s?(?:zł|km|kg|min|kcal|h|godz|%))/g;

// The ways to write a date or a duration in words become the ones used in the facts
const numbersIn = (text: string): string[] =>
  text
    .replace(DAYS, (_, days: string, name: string | undefined, year: string | undefined, number: string | undefined) => {
      const month = Number(number ?? MONTHS_GENITIVE.findIndex((m) => m.toLowerCase() === name!.toLowerCase()) + 1);
      const last = Number(days.match(/\d+$/)![0]);
      // "30/01.12" is the night from November to December
      return days.replace(/\d+/g, (day) => `${day}.${Number(day) > last ? month - 1 || 12 : month}`) + (year ? `.${year}` : "");
    })
    .replace(HOURS_AND_MINUTES, "$1:$2")
    .match(NUMBER) ?? [];

// Two ways to write one number give the same key: 07:35 and 7:35, 12,0 and 12. 5,12 (a number) differs from 5.12 (a date).
function keyOf(number: string): string {
  const compact = number.replace(/\s/g, "");
  const [whole, decimals] = compact.replace("%", "").split(",");
  const end = decimals?.replace(/0+$/, "");
  return `${whole.replace(/\d+/g, (part) => String(Number(part)))}${end ? `,${end}` : ""}${compact.endsWith("%") ? "%" : ""}`;
}

// What a number in the data also allows: 48% allows "48", 7:00 allows "7", 20.11.2026 allows "20.11" and "2026"
function allowedKeys(number: string): string[] {
  const key = keyOf(number);
  const [, date, year] = key.match(/^(\d+\.\d+)\.(\d+)$/) ?? [];
  return [key, key.replace("%", ""), key.replace(/^(\d+):0$/, "$1"), ...(date ? [date, year] : [])];
}

const keysIn = (text: string): string[] => [...numbersIn(text).flatMap(allowedKeys), ...[...text.matchAll(FULL_HOURS)].map(([, hours]) => `${Number(hours)}:0`)];

// "Ogólnie przyjmuje się 1,6–2,2 g na kilogram": a sentence that begins as general knowledge. Not when it is also about
// this person or cites a fact: there every number has to come from the data.
const GENERAL = /^[\s*|-]*(?:(?:ogólnie|zwykle|zazwyczaj) )?(?:przyjmuje|zaleca|uznaje|poleca) się(?!\p{L})/iu;
const PERSONAL = /(?<!\p{L})(?:Two\p{L}+|Ciebie|Tobie|Ci|Cię|Ty|(?!możesz|musisz|chcesz)\p{L}{2,}sz)(?!\p{L})/iu;
// A full stop inside "1.12" or "np." does not end a sentence
const SENTENCE_END = /(?<=[.!?…][*”"»)]*)\s+(?=[*„"«(]*\p{Lu})|\n+/u;
// The markers after a full stop belong to the sentence before them and end it
const MARKERS_AFTER = /(?<=[.!?…][*”"»)]*)\s*((?:\[\[[^[\]]*\]\]\s*)+)/g;
// "1." at the start of a line of a list
const LIST_NUMBER = /^ *\d+[.)] /gm;

const aboutPerson = (answer: string) => answer.replace(MARKERS_AFTER, " $1\n").split(SENTENCE_END).filter((sentence) => !GENERAL.test(sentence) || PERSONAL.test(sentence) || sentence.includes("[[")).join("\n");

// The numbers of the answer that the model could not have read anywhere. texts: the header of the data and what the
// user wrote.
export function unverifiedNumbers(answer: string, facts: Fact[], texts: string[]): string[] {
  const known = new Set([...facts.map((f) => f.text), ...texts].flatMap(keysIn));
  const found = new Map<string, string>();
  for (const number of numbersIn(aboutPerson(answer.replace(LIST_NUMBER, "")).replace(/\[\[[^[\]]*\]\]/g, "|").replace(EMERGENCY, "|"))) {
    const key = keyOf(number);
    if (!known.has(key) && !found.has(key)) found.set(key, number);
  }
  return [...found.values()].slice(0, MAX_NUMBERS);
}
