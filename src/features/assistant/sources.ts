import type { IsoDate } from "@/components/controls/calendar-math";
import type { AccountModule } from "@/features/modules/model";
import { monthNameOf } from "@/features/sport/stats-model";
import type { AddressForm } from "./instructions";

export type ReadModule = "calendar" | "projects" | "sport" | "habits" | "money" | "learn" | "travel" | "food";

// What one consent covers. account: the module must also be on the account; null = every account has it.
export const MODULES: Record<ReadModule, { label: string; description: string; account: AccountModule | null }> = {
  calendar: { label: "Kalendarz i Dziś", description: "Bloki, plan i wykonanie, zadania w blokach", account: null },
  projects: { label: "Projekty", description: "Zadania, kamienie, terminy i czas", account: "projekty" },
  sport: { label: "Sport", description: "Biegi, treningi siłowe z seriami, szablony, plan tygodnia", account: null },
  habits: { label: "Nawyki i sen", description: "Odhaczenia, serie, godziny snu i notatki snu. To dane o zdrowiu", account: null },
  money: { label: "Pieniądze", description: "Pojedyncze wpisy, konta, limity i subskrypcje, bez numerów kont", account: "pieniadze" },
  learn: { label: "Nauka", description: "Kursy z lekcjami, książki, terminy egzaminów", account: "nauka" },
  travel: { label: "Podróże", description: "Wyjazdy, plan dni, pakowanie, wydatki i rezerwacje, bez numerów i plików rezerwacji", account: "podroze" },
  food: { label: "Odżywianie", description: "Posiłki, kalorie, makro i cel, waga, przepisy i produkty. To też dane o zdrowiu", account: "odzywianie" },
};

export type ChangeModule = "calendar" | "sport" | "habits" | "projects" | "food" | "money" | "learn" | "travel";

// What the assistant may be allowed to change
export const CHANGES: Record<ChangeModule, string> = {
  calendar: "Dodaje, zmienia i usuwa bloki, zadania w nich i kategorie",
  sport: "Planuje i wpisuje biegi, treningi i aktywności, zmienia szablony, usuwa",
  habits: "Dodaje, zmienia i usuwa nawyki, odhacza je, zapisuje sen",
  projects: "Dodaje, zmienia i usuwa projekty, kamienie i zadania",
  food: "Dodaje jadłospis, wpisuje posiłki, zmienia przepisy, produkty i cel, usuwa",
  money: "Dodaje, zmienia i usuwa wpisy, kategorie, konta, limity i subskrypcje. Niczego nie płaci",
  learn: "Dodaje, zmienia i usuwa kursy, lekcje, książki i terminy",
  travel: "Dodaje, zmienia i usuwa wyjazdy, plan, pakowanie, rezerwacje i wydatki",
};

// The modules of a list that can also be changed
export const changeableModules = (modules: readonly ReadModule[]) => (Object.keys(CHANGES) as ChangeModule[]).filter((key) => modules.includes(key));

// Part of the consent: a change needs a new CONSENT_VERSION
export const DATA_DESTINATION = "Pytanie z rozmową, potrzebny do niego wycinek danych i cele wybrane na koncie trafiają do firmy Anthropic, która prowadzi model Claude, także na serwery w Stanach Zjednoczonych. Anthropic usuwa je zwykle w ciągu 30 dni, a dłużej trzyma tylko wtedy, gdy wymaga tego prawo albo sprawdzenie nadużyć. Gdy Anthropic nie działa, ten sam model może odpowiedzieć przez Vercel, na serwerach Amazon albo Google w Unii Europejskiej. Nigdy nie trafia tam całe konto ani hasła.";

// What is new in the text since the version before, for people who have agreed to that one
export const CONSENT_NEWS = "Nowe w zgodzie: asystent może teraz zrobić w module wszystko to, co Ty. Usunięcie zawsze czeka na Twoje kliknięcie, a zmiany można cofać, dopóki nic do nich nie dojdzie. W Pieniądzach widzi pojedyncze wpisy, a w Podróżach także wydatki i rezerwacje bez ich numerów. Wcześniej doszło też: dane z rozmowy trafiają bezpośrednio do Anthropic, także do Stanów Zjednoczonych, a zapytania do wyszukiwarki układa asystent, który widzi Twoje dane. Wcześniej doszły szukanie w internecie, waga, przepisy i produkty w Odżywianiu oraz cele wybrane na koncie.";

// Part of the consent too
export const WEB_SEARCH = {
  label: "Szukaj w internecie",
  description: "Asystent sam układa krótkie zapytanie, które trafia do wyszukiwarki używanej przez Anthropic albo do firmy Parallel. Ma nie wpisywać w nie niczego osobistego, ale może się pomylić. Każde zapytanie widać w krokach odpowiedzi.",
};

// Which grammatical forms the assistant uses when it writes to this person
export const ADDRESS_FORMS: { value: AddressForm; label: string }[] = [
  { value: "neutral", label: "Bez form męskich i żeńskich" },
  { value: "m", label: "On: zrobiłeś" },
  { value: "f", label: "Ona: zrobiłaś" },
];

// What the account can let the assistant read
export const offeredModules = (accountModules: readonly AccountModule[]) =>
  (Object.keys(MODULES) as ReadModule[]).filter((key) => {
    const { account } = MODULES[key];
    return account === null || accountModules.includes(account);
  });

// The keys match the checks in the assistant migration (a test compares them). "month" = the name of the current month;
// short: the name in citations.
export const SOURCES = {
  calendar: { module: "calendar", short: "Kalendarz", period: "14 dni", deepPeriod: "30 dni", description: "bloki: plan i wykonanie", color: "#3f3f46" },
  projects: { module: "projects", short: "Projekty", period: null, deepPeriod: null, description: "terminy, zadania, bloki z 14 dni", color: "#3f7350" },
  sport: { module: "sport", short: "Sport", period: "month", deepPeriod: "30 dni", description: "biegi, siłownia, plan tygodnia", color: "#c2410c" },
  sleep: { module: "habits", short: "Sen", period: "14 nocy", deepPeriod: "30 nocy", description: "godziny, pora zaśnięcia, notatki", color: "#6d4bb3" },
  habits: { module: "habits", short: "Nawyki", period: "30 dni", deepPeriod: "30 dni", description: "odhaczenia i serie", color: "#0e7490" },
  money: { module: "money", short: "Pieniądze", period: "month", deepPeriod: "month", description: "wydatki według kategorii, limity", color: "#a16207" },
  learn: { module: "learn", short: "Nauka", period: null, deepPeriod: null, description: "kursy, książki, terminy", color: "#2643a8" },
  travel: { module: "travel", short: "Podróże", period: null, deepPeriod: null, description: "wyjazdy i plan dni", color: "#be185d" },
  food: { module: "food", short: "Odżywianie", period: "tydzień", deepPeriod: "30 dni", description: "posiłki, makro, cel kcal", color: "#4d7c0f" },
} as const satisfies Record<string, { module: ReadModule; short: string; period: string | null; deepPeriod: string | null; description: string; color: string }>;

export type SourceKey = keyof typeof SOURCES;

export function sourceLabel(source: SourceKey, today: IsoDate, deep: boolean): string {
  const { short, period, deepPeriod } = SOURCES[source];
  const shown = deep ? deepPeriod : period;
  if (shown === null) return short;
  return `${short} · ${shown === "month" ? monthNameOf(today) : shown}`;
}

// Texts straight from the database: an unknown module allows nothing
export function allowedSources(readModules: readonly string[], accountModules: readonly string[]): SourceKey[] {
  return (Object.keys(SOURCES) as SourceKey[]).filter((key) => {
    const { module } = SOURCES[key];
    const { account } = MODULES[module];
    return readModules.includes(module) && (account === null || accountModules.includes(account));
  });
}
