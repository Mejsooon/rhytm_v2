// The last look at the queries before they leave. They are written by the request that chooses the route, which never sees
// any data of the app, only the person's own messages. So this only stops what nobody wants in a search even when it was
// typed: addresses, phone numbers and the person's own name.
import { plain } from "@/features/food/library";

export const MAX_QUERIES = 3;
const MAX_QUERY_CHARS = 160;
const ADDRESS = /@|:\/\/|www\./i;
const PHONE = /\d{9,}|(?<!\d)\d{3}[\s-]\d{3}[\s-]\d{3}(?!\d)|(?<!\d)\d{2}[\s-]\d{3}[\s-]\d{2}[\s-]\d{2}(?!\d)/;

const wordsOf = (text: string) => plain(text).split(/[^a-z0-9]+/).filter((word) => word.length > 2);
// "Jana" and "Janowi" for Jan, "Kasię" for Kasia, "Kowalskiego" for Kowalski, but not "martwy" for Marta
const stem = (word: string) => word.replace(/[aeiouy]$/, "");
const ENDING = /^i?(?:[aeouy]|em|om|ami|ach|ow|owi|owie)?$/;
const ADJECTIVE_ENDING = /^i?(?:[aey]|ego|emu|ej|m|mi|ch)?$/;
const isName = (word: string, name: string) => word.startsWith(stem(name)) && (/[sc]k[ia]$/.test(name) ? ADJECTIVE_ENDING : ENDING).test(word.slice(stem(name).length));

// A suggestion that is clicked becomes a message of the person, and the queries are made from messages. So it repeats no
// number and no name from the data.
export function withoutData(suggestions: readonly string[], facts: readonly { text: string }[]): string[] {
  const names = facts.flatMap(({ text }) => [...text.matchAll(/„([^”]+)”/g)].map(([, name]) => wordsOf(name))).filter((words) => words.length > 0);
  return suggestions.filter((suggestion) => {
    const words = wordsOf(suggestion);
    return !/\d/.test(suggestion) && !names.some((name) => name.every((part) => words.some((word) => isName(word, part))));
  });
}

export function allowedQueries(queries: readonly string[], personName: string): string[] {
  const names = wordsOf(personName);
  const clean = queries.map((query) => query.replace(/[\p{C}\p{Z}\s]+/gu, " ").trim());
  return [...new Set(clean)]
    .filter((query) => query && query.length <= MAX_QUERY_CHARS && !ADDRESS.test(query) && !PHONE.test(query) && !wordsOf(query).some((word) => names.some((name) => isName(word, name))))
    .slice(0, MAX_QUERIES);
}
