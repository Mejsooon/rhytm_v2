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

const sentencesOf = (answer: string) => answer.replace(MARKERS_AFTER, " $1\n").split(SENTENCE_END).filter((sentence) => !GENERAL.test(sentence) || PERSONAL.test(sentence) || sentence.includes("[["));

const ENGLISH_MONTHS = "January|February|March|April|May|June|July|August|September|October|November|December";
const monthOf = (name: string) => ENGLISH_MONTHS.split("|").findIndex((m) => m.toLowerCase() === name.toLowerCase()) + 1;
// Pages write 1.6 g, 2,000 kcal, 2026-05-04 and May 4, 2026, and the answer writes all of it in Polish
function webKeys(text: string): string[] {
  const dated = text
    .replace(/(\d{4})-(\d\d)-(\d\d)/g, "$3.$2.$1")
    .replace(new RegExp(`(${ENGLISH_MONTHS}) (\\d{1,2})(?:st|nd|rd|th)?,? (\\d{4})`, "gi"), (_, month: string, day: string, year: string) => `${day}.${monthOf(month)}.${year}`)
    .replace(new RegExp(`(\\d{1,2}) (${ENGLISH_MONTHS}) (\\d{4})`, "gi"), (_, day: string, month: string, year: string) => `${day}.${monthOf(month)}.${year}`);
  return [dated, dated.replace(/(\d),(?=\d{3}(?!\d))/g, "$1"), dated.replace(/(\d)\.(?=\d)/g, "$1,")].flatMap(keysIn);
}

// pages: what was found on the web. counted: results made with a number from there
type FromWeb = { pages: readonly { id: string; text: string; title: string; date: string | null }[]; counted: readonly string[] };
const pagesIn = (text: string) => [...text.matchAll(/\[\[(E\d+)\]\]/g)].map(([, id]) => id);

// The numbers of the answer that the model could not have read anywhere. texts: the header of the data and what the
// user wrote. A number from the web is known only in a sentence that points to a page with that number.
export function unverifiedNumbers(answer: string, facts: Fact[], texts: string[], { pages, counted }: FromWeb = { pages: [], counted: [] }): string[] {
  const known = new Set([...facts.map((f) => f.text), ...texts].flatMap(keysIn));
  const ofPage = new Map(pages.map((p) => [p.id, new Set(webKeys(`${p.title} ${p.date ?? ""} ${p.text}`))]));
  const ofCounted = new Set(counted.flatMap(keysIn));
  const found = new Map<string, string>();
  const sentences = sentencesOf(answer.replace(LIST_NUMBER, ""));
  const isRow = (sentence: string) => sentence.trimStart().startsWith("|");
  sentences.forEach((sentence, i) => {
    // The sources of a table stand in the sentence under it
    const cited = [...pagesIn(sentence), ...(isRow(sentence) ? pagesIn(sentences.slice(i).find((s) => !isRow(s)) ?? "") : [])].flatMap((id) => ofPage.get(id) ?? []);
    for (const number of numbersIn(sentence.replace(/\[\[[^[\]]*\]\]/g, "|").replace(EMERGENCY, "|"))) {
      const key = keyOf(number);
      if (!known.has(key) && !cited.some((page) => page.has(key)) && !(cited.length > 0 && ofCounted.has(key)) && !found.has(key)) found.set(key, number);
    }
  });
  return [...found.values()].slice(0, MAX_NUMBERS);
}
