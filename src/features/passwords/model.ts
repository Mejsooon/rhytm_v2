// Types and rules of the passwords screen, pure functions without plain passwords.
import type { IsoDate } from "@/components/controls/calendar-math";
import { addDays } from "@/features/calendar/view-range";
import type { SecretValue } from "@/features/vault/crypto";
import { foldText } from "@/features/pages/table-model";

export type Category = { id: string; name: string };
// "broken" = the database holds something that is not a ciphertext
export type Entry = {
  id: string;
  version: string;
  service: string;
  login: string;
  url: string;
  categoryId: string;
  password: SecretValue | "broken" | null;
  note: SecretValue | "broken" | null;
  changed: IsoDate;
  tfa: boolean;
};
export type FieldIds = { service: string; login: string; password: string; url: string; category: string; note: string; changed: string; tfa: string };
export type PasswordsData = {
  blockId: string;
  fields: FieldIds;
  categories: Category[];
  defaultCategoryId: string;
  entries: Entry[];
  lastAddedCategoryId: string | null;
  today: IsoDate;
  timezone: string;
};

export type Score = 0 | 1 | 2 | 3 | 4;
// The analysis result of one password; print is an HMAC fingerprint that shows repeated ones
export type Check = { state: "none" | "broken" | "ok"; score: Score; length: number; print: string };
export type Issue = "weak" | "reuse" | "old" | "notfa";
export type Problem = "missing" | "broken" | "weak" | "reuse" | "old";
export const SCORE_LABELS = ["brak", "słabe", "średnie", "dobre", "mocne"] as const;
// Red and orange only for problems, green for a safe password
export const SCORE_COLORS = ["#e4e4e7", "#b42318", "#c2410c", "#93bb9e", "#3f7350"] as const;

// Length in characters, not UTF-16 units: an emoji counts once
export function score(pw: string): Score {
  const n = [...pw].length;
  const s =
    Number(n >= 8) + Number(n >= 12) + Number(/[A-Z]/.test(pw) && /[a-z]/.test(pw)) + Number(/\d/.test(pw) && /[^A-Za-z0-9]/.test(pw));
  return (n < 10 ? Math.min(s, 2) : s) as Score;
}

// The SQL category functions count the same way: an entry without a category or with a missing one belongs to the
// default
export function effectiveCategory(value: unknown, categories: Category[], defaultOption?: string): string {
  const category =
    categories.find((c) => c.id === value) ??
    categories.find((c) => c.id === defaultOption) ??
    categories.find((c) => c.name.trim().toLowerCase() === "prywatne") ??
    categories[0];
  return category?.id ?? "";
}

// Fingerprints that more than one entry has
export function repeatedPrints(checks: Record<string, Check>): Set<string> {
  const seen = new Set<string>();
  const repeated = new Set<string>();
  for (const c of Object.values(checks)) {
    if (c.state !== "ok") continue;
    if (seen.has(c.print)) repeated.add(c.print);
    seen.add(c.print);
  }
  return repeated;
}

// An entry without an analysis result is unknown: it has no password problem (2FA does not depend on the analysis).
// `repeated` is given by functions that ask about many entries at once.
export function issuesOf(e: Entry, checks: Record<string, Check>, today: IsoDate, repeated = repeatedPrints(checks)): Record<Issue, boolean> {
  const c = checks[e.id];
  const isOk = c?.state === "ok";
  return {
    weak: isOk && c.score <= 2,
    reuse: isOk && repeated.has(c.print),
    old: isOk && e.changed < addDays(today, -365),
    notfa: !e.tfa,
  };
}

export function problemOf(e: Entry, checks: Record<string, Check>, today: IsoDate, repeated?: Set<string>): Problem | null {
  const state = checks[e.id]?.state;
  if (state === "none") return "missing";
  if (state === "broken") return "broken";
  const p = issuesOf(e, checks, today, repeated);
  return p.weak ? "weak" : p.reuse ? "reuse" : p.old ? "old" : null;
}

// null = an empty vault or a missing result of even one entry: an unknown password must not look healthy
export function healthOf(entries: Entry[], checks: Record<string, Check>, today: IsoDate): number | null {
  const n = entries.length;
  if (n === 0 || entries.some((e) => !checks[e.id])) return null;
  const repeated = repeatedPrints(checks);
  const healthy = entries.filter((e) => problemOf(e, checks, today, repeated) === null).length;
  return Math.round((healthy / n) * 85 + (entries.filter((e) => e.tfa).length / n) * 15);
}

// Four tiles of the mockup; `issue` is the filter a click sets (null clears the filter and the category). Until `checks`
// have a result for every entry (such as {} before the analysis ends), numbers that depend on passwords are "—".
export type PasswordTile = { name: string; value: string; text: string; bad: boolean; rows: [string, string][]; note: string; issue: Issue | null };

export function readouts(data: PasswordsData, checks: Record<string, Check>, issue: Issue | null): PasswordTile[] {
  const { entries, today } = data;
  const complete = entries.every((e) => checks[e.id]);
  const repeated = repeatedPrints(checks);
  const health = healthOf(entries, checks, today);

  const problem = (k: Issue, name: string, note: string, rows: [string, string][] = []): PasswordTile => {
    if (!complete && k !== "notfa") return { name, value: "—", text: "sprawdzamy hasła", bad: false, rows, note, issue: k };
    const list = entries.filter((e) => issuesOf(e, checks, today, repeated)[k]).sort(byService);
    const names = list.slice(0, 2).map((e) => e.service || "Bez nazwy").join(", ") + (list.length > 2 ? ` i jeszcze ${list.length - 2}` : "");
    const text = issue === k ? "filtr włączony, klik czyści" : list.length ? names : "wszystko w porządku";
    return { name, value: String(list.length), text, bad: k === "weak" && list.length > 0, rows, note, issue: k };
  };

  return [
    {
      name: "Wynik bezpieczeństwa",
      value: health === null ? "—" : `${health} z 100`,
      text: health === null ? (entries.length ? "sprawdzamy hasła" : "brak haseł") : health >= 80 ? "sejf w dobrej formie" : health >= 60 ? "do poprawy" : "wymaga uwagi",
      bad: false,
      rows: [
        ["Hasła bez problemów", "85%"],
        ["Włączone 2FA", "15%"],
      ],
      note: "Liczymy w przeglądarce, nic nie wysyłamy.",
      issue: null,
    },
    problem("weak", "Słabe hasła", "Klik pokazuje je w tabeli.", [
      ["Krótsze niż", "12 znaków"],
      ["albo bez", "cyfr i symboli"],
    ]),
    problem("reuse", "Powtórzone hasła", "Klik pokazuje je w tabeli. To samo hasło w kilku serwisach: wyciek jednego otwiera pozostałe."),
    problem("notfa", "Bez drugiego kroku (2FA)", "Klik pokazuje je w tabeli. Samo hasło wystarczy, żeby się tam zalogować. Warto włączyć drugi krok."),
  ];
}

const byService = (a: Entry, b: Entry) => a.service.localeCompare(b.service, "pl");

// tab null = "Wszystkie"; so is a tab that lost its last entry
export function filterEntries(
  entries: Entry[],
  checks: Record<string, Check>,
  today: IsoDate,
  f: { tab: string | null; issue: Issue | null; q: string },
): Entry[] {
  const tab = entries.some((e) => e.categoryId === f.tab) ? f.tab : null;
  const q = foldText(f.q.trim());
  const repeated = repeatedPrints(checks);
  return entries
    .filter(
      (e) =>
        (tab === null || e.categoryId === tab) &&
        (!q || foldText(`${e.service} ${e.login}`).includes(q)) &&
        (!f.issue || issuesOf(e, checks, today, repeated)[f.issue]),
    )
    .sort(byService);
}

const usedCategories = (data: PasswordsData) =>
  data.categories.map((c) => ({ ...c, n: data.entries.filter((e) => e.categoryId === c.id).length })).filter((c) => c.n > 0);

// Four tabs, the rest under "Więcej"; one selected from the rest takes the fourth place
export function categoryTabs(data: PasswordsData, selected: string | null): { top: (Category & { n: number })[]; rest: (Category & { n: number })[] } {
  const used = usedCategories(data);
  const top = used.slice(0, 4);
  const extra = used.slice(4).find((c) => c.id === selected);
  if (extra) top[3] = extra;
  return { top, rest: used.filter((c) => !top.includes(c)) };
}

export function newEntryCategory(data: PasswordsData, tab: string | null): string {
  if (tab !== null && data.entries.some((e) => e.categoryId === tab)) return tab;
  return data.categories.find((c) => c.id === data.lastAddedCategoryId)?.id ?? data.defaultCategoryId;
}

// An address to open or null (plain text). Without http(s):// it always gets https://, and a dot in the host name rules
// out "file:///x", which is also valid once the prefix is added. A login in the address is always refused:
// "https://github.com@evil.com".
export function safeHref(url: string): string | null {
  const text = url.trim();
  const absolute = /^https?:\/\//i.test(text);
  try {
    const u = new URL(absolute ? text : `https://${text}`);
    return !u.username && !u.password && (absolute || u.hostname.includes(".")) ? u.href : null;
  } catch {
    return null;
  }
}

// "GitHub" → "Gi"
export function initials(service: string): string {
  const [a, b = ""] = service.replace(/[^\p{L}\p{N}]/gu, "");
  return a ? a.toUpperCase() + b.toLowerCase() : "?";
}
