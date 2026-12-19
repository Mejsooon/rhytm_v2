// What may be asked on the web. The words come from a model that has read private data, so code checks every query: no
// names that only this person uses, no numbers from the data, nothing about the body or money. It rather refuses too
// much, because the model can ask again in more general words.
import { plain } from "@/features/food/library";

// person: the name and the e-mail; projects: their titles; plan: blocks, tasks of projects, habits and recipes; topics:
// courses and trips, which are often called like things that everybody knows
export type PrivateNames = Record<"person" | "projects" | "plan" | "topics", string[]>;

export const MAX_QUERY_WORDS = 12;
export const MAX_QUERY_CHARS = 160;

// Words that say nothing about one person, also when they are in a title, as "nauka" in "Nauka CCNA". Everything else in
// a title counts as a name. On text from plain().
const EVERYDAY = new RegExp(
  `^(?:(?:${[
    "prac", "nauk", "nauc", "uczeni", "trening", "treningow", "cwicz", "silown", "bieg", "biegan", "rower", "spacer", "basen", "plywan", "medytac", "czytan", "ksiazk", "jezyk",
    "angielsk", "niemieck", "hiszpansk", "francusk", "wlosk", "matematyk", "egzamin", "kolokwi", "kurs", "lekcj", "wyklad", "studi", "szkol", "projekt", "zadani", "raport", "strona", "stron",
    "sniadan", "obiad", "kolacj", "lunch", "przekask", "posilk", "jedzeni", "gotowan", "przepis", "zakup", "sprzatan", "przerw", "odpoczyn", "relaks", "rozciagan", "spotkan",
    "rozmow", "lekarz", "dentyst", "fryzjer", "wizyt", "badani", "wyjazd", "podroz", "poranek", "porann", "wieczor", "wieczorn", "tygodni", "glown", "nawyk", "sport", "kalendarz", "pieniadz", "pieniedz", "owsiank", "kurczak", "salatk",
  ].join("|")})[a-z]{0,4}|${[
    "sen", "snu", "snem", "spanie", "spac", "dom", "domu", "dzien", "dnia", "dni", "tydzien", "plan", "planu", "joga", "jogi", "joge", "jogging", "test", "testy", "lot", "kawa", "kawy", "ryz", "ryzem", "ryzu",
    "dla", "nad", "pod", "przy", "oraz", "bez", "przed", "jak", "ile", "czy", "kto", "kiedy", "gdzie", "jaki", "jaka", "jakie", "nowy", "nowa", "nowe",
  ].join("|")})$`,
);

const tokensOf = (text: string) => (text.match(/[\p{L}\p{N}]+/gu) ?? []).map((raw) => ({ raw, word: plain(raw) }));
const isOwnWord = (word: string) => word.length > 2 && !/^\d+$/.test(word) && !EVERYDAY.test(word);
const squash = (text: string) => plain(text).replace(/[^a-z0-9]/g, "");
const stem = (word: string) => word.replace(/[aeiouy]+$/, "");

// Another form of the same word, wide on purpose: "Marek" and "Markiem", "Kasia" and "Kasię", "Fanaberia" and "Fanaberii"
function isSameForm(a: string, b: string): boolean {
  if (a === b || (stem(a).length > 1 && stem(a) === stem(b))) return true;
  const [short, long] = [Math.min(a.length, b.length), Math.max(a.length, b.length)];
  let shared = 0;
  while (shared < short && a[shared] === b[shared]) shared++;
  return shared >= Math.max(3, short - 2) && long - shared <= 4;
}

// "Dentysta Kowalski", "Kawa z Kasią", but not CCNA
const CAPITALIZED = /^\p{Lu}\p{Ll}{2,}$/u;
const SHORTCUT = /^[\p{Lu}\d]{2,8}$/u;
const WITH = /^(?:z|ze|u|dla)$/;

function hasPrivateName(query: string, question: string, names: PrivateNames): boolean {
  const sent = tokensOf(query).map((t) => t.word).filter(isOwnWord);
  const sentWhole = squash(query);
  const typed = tokensOf(question).map((t) => t.word).filter(isOwnWord);
  const topics = names.topics.flatMap((name) => tokensOf(name)).map((t) => t.word);
  const has = (list: string[], word: string) => list.some((x) => isSameForm(x, word));

  return (Object.keys(names) as (keyof PrivateNames)[]).some((kind) =>
    names[kind].some((name) => {
      const all = tokensOf(name);
      const own = all.map((token, i) => ({ ...token, isInner: i > 0 && CAPITALIZED.test(token.raw), isAfterWith: WITH.test(all[i - 1]?.word ?? "") })).filter(({ word }) => isOwnWord(word));
      if (own.length === 0) return false;
      // A person or a company inside a title: never, also when the person wrote it. A place or a course that the titles
      // of trips and courses name is none.
      const isSomebody = ({ word, isInner, isAfterWith }: (typeof own)[number]) => isInner && (isAfterWith || (kind !== "topics" && !has(topics, word)));
      // The topic of this very question may be looked up
      const isAsked = (token: (typeof own)[number]) => kind !== "person" && has(typed, token.word) && !isSomebody(token) && (kind !== "projects" || SHORTCUT.test(token.raw));
      // "Leet repeat" for LeetRepeat and the other way round
      const isWhole = squash(name).length > 5 && sentWhole.includes(squash(name));
      const found = own.filter(({ word }) => isWhole || has(sent, word) || (word.length > 5 && sentWhole.includes(word)));
      if (found.every(isAsked)) return false;
      return kind === "person" || found.some(isSomebody) || found.length >= Math.min(2, own.length);
    }),
  );
}

// Never, also when typed in the question or rounded: the body, the age, money
const BODY_OR_MONEY = /\d\s*-?\s*(?:kg|kilo\p{L}*|kcal|kalori\p{L}*|zł|zlot\p{L}*|złot\p{L}*|pln|eur\p{L}*|usd|cm|lat\p{L}*|letni\p{L}*)(?!\p{L})/iu;
const IN_WORDS = /\b(?:dwadziescia|trzydziesci|czterdziesci|(?:piec|szesc|siedem|osiem|dziewiec)dziesiat|sto|dwiescie|trzysta|czterysta|(?:piec|szesc|siedem|osiem|dziewiec)set|tysiac[ae]?|tysiecy)\b/;
const PHONE = /(?:\d[\s-]?){9,}/;
const numberKey = (n: string) => String(Number(n.replace(",", ".")));
// 1 240 is also 1240, 72,5 also 72, and 18.11 also 18
const numbersOf = (text: string) => {
  const joined = text.replace(/(?<=\d)[ \u00a0\u202f](?=\d{3}(?!\d))/g, "");
  return new Set([text, joined].flatMap((t) => [...(t.match(/\d+[.,]\d+/g) ?? []), ...(t.match(/\d+/g) ?? [])]).map(numberKey));
};
const isYear = (key: string, now: Date) => Math.abs(Number(key) - now.getFullYear()) <= 1;

// null = may leave the app; otherwise the reason for the model. data: everything that the model has before it, without
// this question: what was read, and the conversation.
export function checkQuery(query: string, { names, data, question, now = new Date() }: { names: PrivateNames; data: string; question: string; now?: Date }): string | null {
  const count = query.trim().split(/\s+/).filter(Boolean).length;
  if (count === 0 || count > MAX_QUERY_WORDS || query.length > MAX_QUERY_CHARS) return `Zapytanie ma mieć od 1 do ${MAX_QUERY_WORDS} słów.`;
  if (/@|:\/\/|www\./i.test(query)) return "Zapytanie nie może zawierać adresów.";
  if (hasPrivateName(query, question, names)) return "W zapytaniu jest nazwa z danych tej osoby. Zapytaj ogólnie o sam temat, bez niej.";
  if (BODY_OR_MONEY.test(query) || IN_WORDS.test(plain(query))) return "W zapytaniu nie może być wagi, wzrostu, wieku, kalorii ani kwoty. Zapytaj ogólnie, bez liczby.";
  if (PHONE.test(query)) return "W zapytaniu nie może być długiego numeru.";
  const known = numbersOf(data);
  const typed = numbersOf(question);
  const own = [...numbersOf(query)].find((key) => known.has(key) && !typed.has(key) && !isYear(key, now));
  return own === undefined ? null : `Liczba ${own} jest w danych tej osoby. Zapytaj ogólnie, bez niej.`;
}
