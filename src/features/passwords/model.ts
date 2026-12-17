// Hasła: typy i reguły ekranu (siła, problemy, wynik, kategorie, adres), czyste funkcje bez jawnych haseł.
import type { IsoDate } from "@/components/controls/calendar-math";
import { addDays } from "@/features/calendar/view-range";
import type { Readout } from "@/features/learn/model";
import { plPlural } from "@/features/sport/model";
import type { SecretValue } from "@/features/vault/crypto";
import { bezOgonkow } from "@/features/pages/table-model";

export type Category = { id: string; name: string };
// "broken" = w bazie leży coś, co nie jest szyfrogramem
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
// Wynik analizy jednego hasła; print to odcisk HMAC, po którym widać powtórzenia
export type Check = { state: "none" | "broken" | "ok"; score: Score; length: number; print: string };
export type Issue = "weak" | "reuse" | "old" | "notfa";
export type Problem = "missing" | "broken" | "weak" | "reuse" | "old";
export const SCORE_LABELS = ["brak", "słabe", "średnie", "dobre", "mocne"] as const;
// Czerwień i pomarańcz tylko dla problemów, zieleń dla bezpiecznego
export const SCORE_COLORS = ["#e4e4e7", "#b42318", "#c2410c", "#93bb9e", "#3f7350"] as const;

// Długość w znakach, nie w jednostkach UTF-16: emoji liczy się raz
export function score(pw: string): Score {
  const n = [...pw].length;
  const s =
    Number(n >= 8) + Number(n >= 12) + Number(/[A-Z]/.test(pw) && /[a-z]/.test(pw)) + Number(/\d/.test(pw) && /[^A-Za-z0-9]/.test(pw));
  return (n < 10 ? Math.min(s, 2) : s) as Score;
}

// Tak samo liczą funkcje SQL kategorii: wpis bez kategorii albo z nieistniejącą należy do domyślnej
export function effectiveCategory(value: unknown, categories: Category[], defaultOption?: string): string {
  const kategoria =
    categories.find((c) => c.id === value) ??
    categories.find((c) => c.id === defaultOption) ??
    categories.find((c) => c.name.trim().toLowerCase() === "prywatne") ??
    categories[0];
  return kategoria?.id ?? "";
}

// Odciski, które ma więcej niż jeden wpis
export function repeatedPrints(checks: Record<string, Check>): Set<string> {
  const raz = new Set<string>();
  const wiecej = new Set<string>();
  for (const c of Object.values(checks)) {
    if (c.state !== "ok") continue;
    if (raz.has(c.print)) wiecej.add(c.print);
    raz.add(c.print);
  }
  return wiecej;
}

// Wpis bez wyniku analizy jest nieznany: nie ma żadnego problemu z hasłem (2FA nie zależy od analizy).
// `repeated` podają funkcje, które pytają o wiele wpisów naraz.
export function issuesOf(e: Entry, checks: Record<string, Check>, today: IsoDate, repeated = repeatedPrints(checks)): Record<Issue, boolean> {
  const c = checks[e.id];
  const jest = c?.state === "ok";
  return {
    weak: jest && c.score <= 2,
    reuse: jest && repeated.has(c.print),
    old: jest && e.changed < addDays(today, -365),
    notfa: !e.tfa,
  };
}

export function problemOf(e: Entry, checks: Record<string, Check>, today: IsoDate, repeated?: Set<string>): Problem | null {
  const stan = checks[e.id]?.state;
  if (stan === "none") return "missing";
  if (stan === "broken") return "broken";
  const p = issuesOf(e, checks, today, repeated);
  return p.weak ? "weak" : p.reuse ? "reuse" : p.old ? "old" : null;
}

// null = pusty sejf albo brak wyniku choćby jednego wpisu: nieznane hasło nie może wyglądać na zdrowe
export function healthOf(entries: Entry[], checks: Record<string, Check>, today: IsoDate): number | null {
  const n = entries.length;
  if (n === 0 || entries.some((e) => !checks[e.id])) return null;
  const repeated = repeatedPrints(checks);
  const zdrowe = entries.filter((e) => problemOf(e, checks, today, repeated) === null).length;
  return Math.round((zdrowe / n) * 85 + (entries.filter((e) => e.tfa).length / n) * 15);
}

// Klik w komórkę ustawia filtr na `issue` (włączony zdejmuje), a null czyści filtr i kategorię.
// "rk" to pomarańczowy z makiety, którego Readout nie ma.
export type PasswordReadout = Omit<Readout, "tone"> & { tone: Readout["tone"] | "rk"; issue: Issue | null };

// Dopóki `checks` nie mają wyniku każdego wpisu (np. {} przed końcem analizy), liczby zależne od haseł to „—”
export function readouts(data: PasswordsData, checks: Record<string, Check>, issue: Issue | null): PasswordReadout[] {
  const { entries, today } = data;
  const gotowe = entries.every((e) => checks[e.id]);
  const repeated = repeatedPrints(checks);
  const wynik = healthOf(entries, checks, today);
  const uzyte = usedCategories(data);

  const problem = (k: Issue, nazwa: string, note: string, rows: Readout["rows"] = []): PasswordReadout => {
    const lista = entries.filter((e) => issuesOf(e, checks, today, repeated)[k]).sort(byService);
    const znane = gotowe || k === "notfa";
    const sub = issue === k ? "filtr włączony · klik czyści" : !znane ? "" : lista.length ? "klik: pokaż w tabeli" : "w porządku";
    if (!znane) return { k: nazwa, v: "—", u: "", bar: null, d: "sprawdzamy hasła", tone: null, sub, rows, note, issue: k };
    return {
      k: nazwa,
      v: String(lista.length),
      u: plPlural(lista.length, "wpis", "wpisy", "wpisów").split(" ")[1],
      bar: null,
      d: lista.slice(0, 2).map((e) => e.service || "Bez nazwy").join(", ") || "brak",
      dEnd: lista.length > 2 ? ` +${lista.length - 2}` : undefined,
      tone: lista.length === 0 ? "up" : k === "weak" ? "dn" : "rk",
      sub,
      rows,
      note,
      issue: k,
    };
  };

  return [
    {
      k: "Wynik",
      v: wynik === null ? "—" : String(wynik),
      u: wynik === null ? "" : "/ 100",
      bar: wynik,
      d: wynik === null ? (entries.length ? "sprawdzamy hasła" : "brak haseł") : wynik >= 80 ? "sejf w dobrej formie" : wynik >= 60 ? "do poprawy" : "wymaga uwagi",
      tone: wynik === null ? null : wynik >= 80 ? "up" : wynik >= 60 ? "rk" : "dn",
      sub: "sprawdzane lokalnie",
      rows: [{ k: "Hasła bez problemów", v: "85%" }, { k: "Włączone 2FA", v: "15%" }],
      note: "Liczymy w przeglądarce, nic nie wysyłamy.",
      issue: null,
    },
    problem("weak", "Słabe", "Za krótkie albo za proste. Klik pokazuje je w tabeli."),
    problem("reuse", "Powtórzone", "To samo hasło w kilku serwisach: wyciek jednego otwiera pozostałe."),
    problem("old", "Stare", "Klik pokazuje je w tabeli.", [{ k: "Niezmieniane od", v: "ponad roku" }]),
    problem("notfa", "Bez 2FA", "Serwisy bez logowania 2-etapowego. Warto włączyć drugi krok."),
    {
      k: "Wpisy",
      v: String(entries.length),
      u: "w sejfie",
      bar: null,
      d: plPlural(uzyte.length, "kategoria", "kategorie", "kategorii"),
      tone: null,
      sub: `${entries.filter((e) => e.note !== null).length} z notatką`,
      rows: uzyte.map((c) => ({ k: c.name, v: String(c.n) })),
      note: "Klik czyści filtr i kategorię.",
      issue: null,
    },
  ];
}

const byService = (a: Entry, b: Entry) => a.service.localeCompare(b.service, "pl");

// tab null = „Wszystkie”; tak samo zakładka, która straciła ostatni wpis
export function filterEntries(
  entries: Entry[],
  checks: Record<string, Check>,
  today: IsoDate,
  f: { tab: string | null; issue: Issue | null; q: string },
): Entry[] {
  const tab = entries.some((e) => e.categoryId === f.tab) ? f.tab : null;
  const q = bezOgonkow(f.q.trim());
  const repeated = repeatedPrints(checks);
  return entries
    .filter(
      (e) =>
        (tab === null || e.categoryId === tab) &&
        (!q || bezOgonkow(`${e.service} ${e.login}`).includes(q)) &&
        (!f.issue || issuesOf(e, checks, today, repeated)[f.issue]),
    )
    .sort(byService);
}

const usedCategories = (data: PasswordsData) =>
  data.categories.map((c) => ({ ...c, n: data.entries.filter((e) => e.categoryId === c.id).length })).filter((c) => c.n > 0);

// Cztery zakładki, reszta pod „Więcej”; wybrana z reszty zajmuje czwarte miejsce
export function categoryTabs(data: PasswordsData, selected: string | null): { top: (Category & { n: number })[]; rest: (Category & { n: number })[] } {
  const uzyte = usedCategories(data);
  const top = uzyte.slice(0, 4);
  const wybrana = uzyte.slice(4).find((c) => c.id === selected);
  if (wybrana) top[3] = wybrana;
  return { top, rest: uzyte.filter((c) => !top.includes(c)) };
}

export function newEntryCategory(data: PasswordsData, tab: string | null): string {
  if (tab !== null && data.entries.some((e) => e.categoryId === tab)) return tab;
  return data.categories.find((c) => c.id === data.lastAddedCategoryId)?.id ?? data.defaultCategoryId;
}

// Adres do otwarcia albo null (zwykły tekst). Bez http(s):// zawsze dostaje https://, a kropka w nazwie hosta odsiewa
// „file:///x”, które po doklejeniu przedrostka też jest poprawne. Login w adresie odpada zawsze: „https://github.com@evil.com”.
export function safeHref(url: string): string | null {
  const tekst = url.trim();
  const pelny = /^https?:\/\//i.test(tekst);
  try {
    const u = new URL(pelny ? tekst : `https://${tekst}`);
    return !u.username && !u.password && (pelny || u.hostname.includes(".")) ? u.href : null;
  } catch {
    return null;
  }
}

// „GitHub” → „Gi”
export function initials(service: string): string {
  const [a, b = ""] = service.replace(/[^\p{L}\p{N}]/gu, "");
  return a ? a.toUpperCase() + b.toLowerCase() : "?";
}
