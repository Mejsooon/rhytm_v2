import { MONTHS_GENITIVE } from "@/features/calendar/pl";
import type { Fact } from "./context/facts";

const MAX_NUMBERS = 5;
// 1 240 and 1 127,87; then 7:35, 17.11, 42,4 and 48
const NUMBER = /(?:\d{1,3}(?:[ \u00a0\u202f]\d{3})+(?!\d)(?:,\d+)?|\d+(?:(?::\d+)+|(?:\.\d+)+|,\d+)?)(?:[ \u00a0]?%)?/g;
const MONTH = new RegExp(`(\\d+)[ \\u00a0](${MONTHS_GENITIVE.join("|")})`, "gi");
// The phone numbers from the instructions, 112 and 116 123
const EMERGENCY = ["112", "116123"];

// "17 listopada" → "17.11", the way the facts write dates
const numbersIn = (text: string): string[] =>
  text.replace(MONTH, (_, day: string, month: string) => `${day}.${MONTHS_GENITIVE.findIndex((m) => m.toLowerCase() === month.toLowerCase()) + 1}`).match(NUMBER) ?? [];

// Two ways to write one number give the same key: 07:35 and 7:35, 12,0 and 12, 7:00 and 7
function keyOf(number: string): string {
  const compact = number.replace(/\s/g, "");
  const [whole, decimals] = compact.replace("%", "").split(",");
  const start = whole.replace(/\d+/g, (part) => String(Number(part))).replace(/:0$/, "");
  const end = decimals?.replace(/0+$/, "");
  return `${start}${end ? `.${end}` : ""}${compact.endsWith("%") ? "%" : ""}`;
}

// A fact with 48% also allows "48", and 20.11.2026 allows "20.11"
const allowedKeys = (number: string): string[] => {
  const key = keyOf(number);
  const date = key.match(/^(\d+\.\d+)\.\d+$/);
  return [key, key.replace("%", ""), ...(date ? [date[1]] : [])];
};

// The numbers of the answer that the model could not have read anywhere, as written. texts: the header of the data and
// what the user wrote.
export function unverifiedNumbers(answer: string, facts: Fact[], texts: string[]): string[] {
  const known = new Set([...EMERGENCY, ...[...facts.map((f) => f.text), ...texts].flatMap(numbersIn).flatMap(allowedKeys)]);
  const found = new Map<string, string>();
  for (const number of numbersIn(answer.replace(/\[\[[^\]]*\]\]/g, "|"))) {
    const key = keyOf(number);
    if (!known.has(key) && !found.has(key)) found.set(key, number);
  }
  return [...found.values()].slice(0, MAX_NUMBERS);
}
