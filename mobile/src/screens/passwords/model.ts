import { foldText } from "@/features/pages/table-model";
import { type Category, type Check, type Entry, healthOf, type Issue, issuesOf, type PasswordsData, type Problem, problemOf, repeatedPrints } from "@/features/passwords/model";
import { LIMIT_INFO, type Plan } from "@/features/plan/limits";
import { plPlural } from "@/features/sport/model";

import type { Tint } from "~/screens/settings/rows";

export type Checks = Record<string, Check>;
export const NO_NAME = "Bez nazwy";
export const nameOf = (entry: Pick<Entry, "service">) => entry.service.trim() || NO_NAME;
export const passwordsText = (count: number) => plPlural(count, "hasło", "hasła", "haseł");
export const charactersText = (count: number) => plPlural(count, "znak", "znaki", "znaków");

const TINTS: Tint[] = ["blue", "green", "orange", "purple", "sea", "pink", "gold"];
export const tintOf = (categories: Category[], id: string): Tint => TINTS[Math.max(0, categories.findIndex((category) => category.id === id)) % TINTS.length];

export const STRENGTH = ["brak", "słabe", "średnie", "dobre", "mocne"] as const;
export const STRENGTH_COLORS = ["#e4e4e6", "#b42318", "#d97706", "#65a30d", "#3f7350"] as const;

export const BADGES: Record<Problem, string> = { missing: "brak hasła", broken: "nieczytelne", weak: "słabe", reuse: "powtórzone", old: "stare" };
export const isSerious = (problem: Problem) => problem !== "reuse" && problem !== "old";

export type Summary = { isGood: boolean; title: string; detail: string };
// null: not every password has been looked at yet
export function summaryOf({ entries, today }: PasswordsData, checks: Checks): Summary | null {
  const health = healthOf(entries, checks, today);
  if (health === null) return null;
  const repeated = repeatedPrints(checks);
  const problems = entries.flatMap((entry) => problemOf(entry, checks, today, repeated) ?? []);
  const missing = problems.filter((problem) => problem === "missing" || problem === "broken").length;
  const withoutTfa = entries.filter(({ tfa }) => !tfa).length;
  if (problems.length === 0) return { isGood: true, title: `Wynik sejfu: ${health} na 100`, detail: withoutTfa ? `${passwordsText(withoutTfa)} bez logowania dwuetapowego` : "nic do poprawy" };
  return { isGood: false, title: missing === entries.length ? "Sejf jest po resecie" : `${passwordsText(problems.length)} do poprawy`, detail: missing ? `Ustaw na nowo ${passwordsText(missing)}` : "słabe, powtórzone albo stare" };
}

const byName = (a: Entry, b: Entry) => a.service.localeCompare(b.service, "pl");

export type IssueGroup = { title: string; note: string; entries: Entry[] };
const ISSUES: { issue: Issue; title: string; note: string }[] = [
  { issue: "weak", title: "Słabe", note: "Mają mniej niż 12 znaków albo brakuje im cyfr i symboli." },
  { issue: "reuse", title: "Powtórzone", note: "Wyciek jednego otwiera pozostałe." },
  { issue: "old", title: "Stare", note: "Niezmieniane od ponad roku." },
  { issue: "notfa", title: "Bez logowania dwuetapowego", note: "Warto włączyć je na stronie serwisu." },
];
export function issueGroups({ entries, today }: PasswordsData, checks: Checks): IssueGroup[] {
  const repeated = repeatedPrints(checks);
  const isMissing = ({ id }: Entry) => checks[id]?.state === "none" || checks[id]?.state === "broken";
  return [
    { title: "Bez hasła", note: "Zniknęły przy resecie sejfu. Ustaw je na nowo.", entries: entries.filter(isMissing) },
    ...ISSUES.map(({ issue, ...group }) => ({ ...group, entries: entries.filter((entry) => issuesOf(entry, checks, today, repeated)[issue]) })),
  ]
    .filter((group) => group.entries.length > 0)
    .map((group) => ({ ...group, entries: group.entries.sort(byName) }));
}

const DAY = 24 * 60 * 60 * 1000;
export type Warning = { title: string; text: string; action: string; isUrgent: boolean };
export function warningOf(entry: Entry, { entries, today }: PasswordsData, checks: Checks): Warning | null {
  const problem = problemOf(entry, checks, today);
  if (!problem) return null;
  const again = { action: "Zmień na nowe", isUrgent: false };
  switch (problem) {
    case "missing":
      return { title: "Brak hasła", text: "Zniknęło przy resecie sejfu. Nazwa i login zostały.", action: "Ustaw hasło", isUrgent: true };
    case "broken":
      return { title: "Nieczytelne hasło", text: "Nie da się go odszyfrować. Nazwa i login zostały.", action: "Ustaw hasło", isUrgent: true };
    case "weak":
      return { title: "Słabe hasło", text: "Ma mniej niż 12 znaków albo brakuje mu cyfr i symboli.", ...again };
    case "reuse":
      return { title: "Powtórzone hasło", text: `To samo masz w: ${sameAs(checks[entry.id].print, entries, checks, entry.id)}.`, ...again };
    case "old": {
      const years = Math.floor((Date.parse(today) - Date.parse(entry.changed)) / DAY / 365);
      return { title: "Stare hasło", text: `Niezmieniane od ${years < 2 ? "ponad roku" : `ponad ${years} lat`}.`, ...again };
    }
  }
}

export const sameAs = (print: string, entries: Entry[], checks: Checks, exceptId: string | null) =>
  entries
    .filter(({ id }) => id !== exceptId && checks[id]?.state === "ok" && checks[id].print === print)
    .map(nameOf)
    .join(", ");

export const isFull = (data: PasswordsData, plan: Plan | null) => plan === "free" && data.entries.length >= LIMIT_INFO.passwords.limit;

// How the name of a category is wrong, or ""
export function categoryProblem(name: string, categories: Category[], id: string | null): string {
  const folded = foldText(name.trim());
  if (!folded) return "Wpisz nazwę";
  return folded === "wszystkie" || categories.some((category) => category.id !== id && foldText(category.name.trim()) === folded) ? "Taka kategoria już jest" : "";
}

export const longDate = (iso: string) => iso.slice(0, 10).split("-").reverse().join(".");
export const idleText = (minutes: number) => (minutes === 60 ? "godzinie" : minutes === 1 ? "minucie" : `${minutes} minutach`);
export const clockLeft = (ms: number) => {
  const seconds = Math.ceil(ms / 1000);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
};
export const waitText = (ms: number) => {
  const minutes = Math.max(1, Math.ceil(ms / 60_000));
  return minutes === 1 ? "minutę" : plPlural(minutes, "minutę", "minuty", "minut");
};
