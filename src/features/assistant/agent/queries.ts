// The last look at the queries before they leave. They are written by the request that chooses the route, which never sees
// any data of the app, only the person's own messages. So this only stops what nobody wants in a search even when it was
// typed: addresses, phone numbers and the person's own name.
import { plain } from "@/features/food/library";

export const MAX_QUERIES = 3;
const MAX_QUERY_CHARS = 160;
const ADDRESS = /@|:\/\/|www\./i;
const PHONE = /\d{9,}|(?<!\d)\d{3}[\s-]\d{3}[\s-]\d{3}(?!\d)|(?<!\d)\d{2}[\s-]\d{3}[\s-]\d{2}[\s-]\d{2}(?!\d)/;

const wordsOf = (text: string) => plain(text).split(/[^a-z0-9]+/).filter((word) => word.length > 2);
// "Jana" and "Janowi" for Jan, "Kasię" for Kasia
const stem = (word: string) => word.replace(/[aeiouy]+$/, "");
const isName = (word: string, name: string) => (stem(name).length > 2 ? word.startsWith(stem(name)) && word.length - name.length <= 3 : stem(word) === stem(name));

export function allowedQueries(queries: readonly string[], personName: string): string[] {
  const names = wordsOf(personName);
  const clean = queries.map((query) => query.replace(/[\p{C}\p{Z}\s]+/gu, " ").trim());
  return [...new Set(clean)]
    .filter((query) => query && query.length <= MAX_QUERY_CHARS && !ADDRESS.test(query) && !PHONE.test(query) && !wordsOf(query).some((word) => names.some((name) => isName(word, name))))
    .slice(0, MAX_QUERIES);
}
