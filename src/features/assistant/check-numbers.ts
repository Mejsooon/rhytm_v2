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

// General knowledge ends at the next clause: "Ogólnie zaleca się 8 h, średnia wyszła 6 h"
const NEXT_CLAUSE = /,\s+(?=\p{L})(?!(?:że|iż|by|aby|żeby)(?!\p{L}))/u;
const MARKER = /\[\[([^[\]]*)\]\]/g;

// paragraph: which one, because a source at the end of a thought stands for the sentences before it
type Sentence = { text: string; paragraph: number };
const sentencesOf = (answer: string): Sentence[] =>
  answer.split(/\n\s*\n/).flatMap((part, paragraph) =>
    part.replace(MARKERS_AFTER, " $1\n").split(SENTENCE_END).map((sentence) => {
      const isGeneral = GENERAL.test(sentence) && !PERSONAL.test(sentence) && !sentence.includes("[[");
      return { text: isGeneral ? sentence.split(NEXT_CLAUSE).slice(1).join(", ") : sentence, paragraph };
    }),
  );

// "72,5 kg": what can be added and subtracted
const MEASURED = /(?<![\d.,:])(\d{1,3}(?:[ \u00a0\u202f]\d{3})+(?:,\d+)?|\d+(?:,\d+)?)\s?(kg|g|kcal|zł|km|mm|min|h)(?!\p{L})/gu;
const measuredIn = (text: string) => [...text.matchAll(MEASURED)].map(([, number, unit]) => ({ key: keyOf(number), value: Number(number.replace(/\s/g, "").replace(",", ".")), unit }));
type Measured = ReturnType<typeof measuredIn>[number];
const isClose = (a: number, b: number) => Math.abs(a - b) < 1e-6;
// The sum or the difference of two amounts that the reader has just seen
const isCounted = ({ value, unit }: Measured, shown: Measured[]) => {
  const same = shown.filter((m) => m.unit === unit);
  return same.some((a, i) => same.some((b, j) => i < j && (isClose(a.value + b.value, value) || isClose(Math.abs(a.value - b.value), value))));
};
// How far back the two amounts may stand
const SHOWN_AMOUNTS = 4;
const DOUBLE = /(?<!\p{L})(?:podwójn\p{L}+|(?:dwie|2) porcj\p{L}+)/iu;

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
const markersIn = (text: string) => [...text.matchAll(MARKER)].map(([, id]) => id);
const isPage = (id: string) => /^E\d+$/.test(id);
const isOnlyPages = (ids: string[]) => ids.length > 0 && ids.every(isPage);

const valuesIn = (text: string) => numbersIn(text.replace(MARKER, "|")).map((number) => Number(number.replace(/\s/g, "").replace(",", ".")));
// "1,2–1,6 g na kg. [8] Przy 72 kg to 86,4–115,2 g": a number of the page times a number of this sentence
const isProductOfPage = (number: string, { text, paragraph }: Sentence, before: Sentence | undefined) =>
  before?.paragraph === paragraph && isOnlyPages(markersIn(before.text)) && valuesIn(before.text).some((a) => a !== 1 && valuesIn(text).some((b) => b !== 1 && isClose(a * b, valuesIn(number)[0])));

// The numbers of the answer that the model could not have read anywhere. texts: the header of the data and what the
// user wrote. A number from the web is known only where the text points to a page with that number, and a sentence that
// points only to pages takes none from the data.
// isForNote: for the note under an answer, which leaves out what the link to the page lets the reader check
export function unverifiedNumbers(answer: string, facts: Fact[], texts: string[], { pages, counted }: FromWeb = { pages: [], counted: [] }, isForNote = false): string[] {
  const written = new Set(texts.flatMap(keysIn));
  const known = new Set([...facts.map((f) => f.text).flatMap(keysIn), ...written]);
  const ofPage = new Map(pages.map((p) => [p.id, new Set(webKeys(`${p.title} ${p.date ?? ""} ${p.text}`))]));
  const ofCounted = new Set(counted.flatMap(keysIn));
  const found = new Map<string, string>();
  const sentences = sentencesOf(answer.replace(LIST_NUMBER, ""));
  const isRow = ({ text }: Sentence) => text.trimStart().startsWith("|");
  const shown: Measured[] = [];
  sentences.forEach((sentence, i) => {
    const own = markersIn(sentence.text);
    const after = sentences.slice(i);
    // The sources of a table stand in the sentence under it, and one source can stand for a few sentences
    const next = isRow(sentence) ? after.find((s) => !isRow(s)) : own.length > 0 ? undefined : after.find((s) => s.paragraph === sentence.paragraph && markersIn(s.text).length > 0);
    const cited = [...own, ...markersIn(next?.text ?? "")].filter(isPage).flatMap((id) => ofPage.get(id) ?? []);
    const isOnlyOfPages = isOnlyPages(own);
    const isKnown = (key: string) => (isOnlyOfPages ? written : known).has(key) || cited.some((page) => page.has(key)) || (cited.length > 0 && ofCounted.has(key));
    const isOfPage = isForNote && isOnlyPages(own.length > 0 || !isRow(sentence) ? own : markersIn(next?.text ?? ""));
    const plain = sentence.text.replace(MARKER, "|").replace(EMERGENCY, "|");
    const amounts = measuredIn(plain);
    shown.push(...amounts.filter((m) => isKnown(m.key)));
    for (const number of numbersIn(plain)) {
      const key = keyOf(number);
      if (isOfPage || isKnown(key) || found.has(key) || (isForNote && isProductOfPage(number, sentence, sentences[i - 1]))) continue;
      const amount = amounts.find((m) => m.key === key);
      if (amount && (isCounted(amount, shown.slice(-SHOWN_AMOUNTS)) || (DOUBLE.test(plain) && known.has(keyOf(String(amount.value / 2).replace(".", ",")))))) shown.push(amount);
      else found.set(key, number);
    }
  });
  return [...found.values()].slice(0, MAX_NUMBERS);
}
