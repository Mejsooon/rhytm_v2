// Model onboardingu w 3 krokach (CMOnboarding): cele, oś dnia i jeden nawyk. Czas to minuty od północy.
import type { AccountModule } from "@/features/modules/model";

export const STEP_NAMES = ["Cele", "Twój dzień", "Nawyk"] as const;

export type Step = 1 | 2 | 3;

// Zapisany onboarding_step → krok kreatora. Bez celów (nowe konto albo połowa starego kreatora) zawsze od kroku 1,
// bo to on włącza moduły.
export const resumeStep = (zapisany: number, goals: string[] | null) =>
  (goals ?? []).some((g) => (GOAL_KEYS as string[]).includes(g)) ? (Math.min(Math.max(zapisany, 1), 3) as Step) : 1;

// ---- krok 1 ----

// `module`: cel włącza moduł na koncie (limit Free); null = ma to każde konto
export const GOALS = [
  { key: "train", title: "Regularnie trenować", area: "Sport", module: null },
  { key: "sleep", title: "Lepiej spać", area: "Nawyki i sen", module: null },
  { key: "learn", title: "Uczyć się i więcej czytać", area: "Nauka", module: "nauka" },
  { key: "proj", title: "Kończyć swoje projekty", area: "Projekty", module: "projekty" },
  { key: "money", title: "Pilnować wydatków", area: "Pieniądze", module: "pieniadze" },
  { key: "food", title: "Jeść lepiej", area: "Odżywianie", module: "odzywianie" },
  { key: "travel", title: "Planować wyjazdy", area: "Podróże", module: "podroze" },
  { key: "pass", title: "Uporządkować hasła", area: "Hasła", module: null },
] as const satisfies readonly { key: string; title: string; area: string; module: AccountModule | null }[];

export type GoalKey = (typeof GOALS)[number]["key"];
export const GOAL_KEYS: GoalKey[] = GOALS.map((g) => g.key);

export const SPORTS = ["Bieganie", "Siłownia", "Rower", "Pływanie", "Joga", "Pole dance", "Wspinaczka"] as const;
export type Sport = (typeof SPORTS)[number];

export const modulesForGoals = (goals: readonly GoalKey[]): AccountModule[] =>
  GOALS.flatMap((g) => (g.module && goals.includes(g.key) ? [g.module] : []));

// ---- krok 2: oś dnia 7–23, co kwadrans ----

export const DAY_FROM = 7 * 60;
export const DAY_TO = 23 * 60;
export const QUARTER = 15;
// Od tej godziny krok 2 układa jutro
export const EVENING = 20 * 60;
export const NEEDED_BLOCKS = 2;
export const MAX_BLOCKS = 12;

// Z palety kategorii aplikacji (te same odcienie co na makiecie), żeby działały pastele na Dziś i wybór koloru
export const CATEGORY_COLORS = {
  Praca: "#1d4ed8",
  Sport: "#c2410c",
  Nauka: "#0e7490",
  Projekty: "#7c3aed",
  Dom: "#a16207",
  Zdrowie: "#15803d",
} as const;
export type CategoryName = keyof typeof CATEGORY_COLORS;
export const CATEGORY_NAMES = Object.keys(CATEGORY_COLORS) as CategoryName[];

// Kategorie nowego konta: trzy codzienne i te z celów
export function categoriesForGoals(goals: readonly GoalKey[]): CategoryName[] {
  return CATEGORY_NAMES.filter(
    (n) => (n !== "Sport" || goals.includes("train")) && (n !== "Nauka" || goals.includes("learn")) && (n !== "Projekty" || goals.includes("proj")),
  );
}

export type DraftBlock = { id: string; title: string; category: CategoryName; start: number; end: number };
export type Suggestion = { title: string; category: CategoryName; duration: number; at: number };

// Podpowiedzi wynikają tylko z celów; te, które są już na osi, odpadają
export function suggestions(goals: readonly GoalKey[], sports: readonly Sport[], blocks: readonly DraftBlock[]): Suggestion[] {
  const ma = (k: GoalKey) => goals.includes(k);
  const lista: Suggestion[] = [{ title: "Praca albo zajęcia", category: "Praca", duration: 240, at: 9 * 60 }];
  if (ma("train"))
    (sports.length > 0 ? sports.slice(0, 2) : ["Trening"]).forEach((s, i) => lista.push({ title: s, category: "Sport", duration: 60, at: (18 - i) * 60 }));
  if (ma("learn")) lista.push({ title: "Czytanie", category: "Nauka", duration: 30, at: 20 * 60 + 30 });
  if (ma("proj")) lista.push({ title: "Mój projekt", category: "Projekty", duration: 90, at: 16 * 60 });
  if (ma("food")) lista.push({ title: "Obiad", category: "Zdrowie", duration: 45, at: 13 * 60 + 15 });
  if (ma("money")) lista.push({ title: "Przejrzeć wydatki", category: "Dom", duration: 15, at: 19 * 60 + 30 });
  if (ma("travel")) lista.push({ title: "Plan wyjazdu", category: "Dom", duration: 30, at: 19 * 60 });
  if (ma("sleep")) lista.push({ title: "Wyciszenie przed snem", category: "Zdrowie", duration: 30, at: 22 * 60 });
  lista.push({ title: "Spacer", category: "Zdrowie", duration: 30, at: 17 * 60 });
  return lista.slice(0, 7).filter((s) => !blocks.some((b) => b.title === s.title));
}

// Najwcześniejszy kwadrans, w który można wstawić blok (miniona część dnia jest zajęta)
export const firstFree = (nowMin: number | null) =>
  nowMin === null ? DAY_FROM : Math.max(DAY_FROM, Math.ceil(nowMin / QUARTER) * QUARTER);

export const overlaps = (blocks: readonly DraftBlock[], start: number, end: number, id?: string) =>
  blocks.some((b) => b.id !== id && start < b.end && end > b.start);

// Najbliższe wolne miejsce o tej długości, co kwadrans w obie strony; null = nie ma
export function nearestFree(blocks: readonly DraftBlock[], at: number, duration: number, min: number, id?: string): number | null {
  const start = Math.round(at / QUARTER) * QUARTER;
  for (let i = 0; i <= (DAY_TO - DAY_FROM) / QUARTER + 8; i++) {
    for (const znak of [1, -1]) {
      const s = start + znak * i * QUARTER;
      if (s >= min && s + duration <= DAY_TO && !overlaps(blocks, s, s + duration, id)) return s;
    }
  }
  return null;
}

// Koniec przeciągnięty na `at`: co kwadrans, najkrócej 15 minut, najdalej do następnego bloku
export function resizedEnd(blocks: readonly DraftBlock[], block: DraftBlock, at: number): number {
  const granica = Math.min(DAY_TO, ...blocks.filter((b) => b.id !== block.id && b.start >= block.end).map((b) => b.start));
  return Math.max(block.start + QUARTER, Math.min(granica, Math.round(at / QUARTER) * QUARTER));
}

// „18:00 Kolacja” → blok od tej godziny, najdłużej godzinę i do następnego bloku
export function parseOwnBlock(
  text: string,
  blocks: readonly DraftBlock[],
  min: number,
): { ok: true; title: string; start: number; end: number } | { ok: false; message: string } {
  const t = text.trim();
  if (!t) return { ok: false, message: "Wpisz godzinę i nazwę, np. 18:00 Kolacja." };
  const m = /^(\d{1,2})(?:[:.](\d{2}))?\s+(.+)$/.exec(t);
  if (!m || Number(m[1]) > 23 || Number(m[2] ?? 0) > 59) return { ok: false, message: "Zacznij od godziny, np. 18:00 Kolacja." };
  const start = Math.round((Number(m[1]) * 60 + Number(m[2] ?? 0)) / QUARTER) * QUARTER;
  if (start < DAY_FROM) return { ok: false, message: "Oś zaczyna się o 7:00." };
  if (start < min) return { ok: false, message: "Ta godzina już minęła." };
  if (start >= DAY_TO) return { ok: false, message: "Oś kończy się o 23:00." };
  if (overlaps(blocks, start, start + QUARTER)) return { ok: false, message: `O ${hhmm(start)} masz już coś na osi.` };
  const end = Math.min(DAY_TO, start + 60, ...blocks.filter((b) => b.start > start).map((b) => b.start));
  return { ok: true, title: (m[3].charAt(0).toUpperCase() + m[3].slice(1)).slice(0, 120), start, end };
}

// ---- krok 3 ----

export function habitIdeas(goals: readonly GoalKey[]): string[] {
  const ma = (k: GoalKey) => goals.includes(k);
  return [
    ma("learn") && "Czytanie 20 min",
    ma("train") && "Rozciąganie 10 min",
    ma("money") && "Zapisać wydatki dnia",
    ma("food") && "Warzywa do obiadu",
    ma("sleep") && "Bez telefonu po 22:30",
    ma("proj") && "Jeden mały krok w projekcie",
    "Woda 2 l",
    "Plan na jutro, 5 min",
    "Spacer 20 min",
  ]
    .filter((x) => x !== false)
    .slice(0, 6);
}

export type When = { key: string; chip: string; phrase: string; time: number };

// „po: Siłownia” to pora końca bloku: bloki z kroku 2 są tylko na jeden dzień, więc nawyk dostaje samą godzinę
export function whenOptions(blocks: readonly DraftBlock[]): When[] {
  return [
    ...[...blocks]
      .sort((a, b) => a.start - b.start)
      .slice(0, 4)
      .map((b) => ({ key: b.id, chip: `po: ${b.title}`, phrase: `zaraz po bloku „${b.title}”`, time: b.end })),
    { key: "rano", chip: "rano", phrase: "rano", time: 8 * 60 },
    { key: "wieczorem", chip: "wieczorem", phrase: "wieczorem", time: 20 * 60 },
  ];
}

export const FREQUENCIES = [
  { key: "daily", chip: "codziennie", start: "Codziennie" },
  { key: "workdays", chip: "w dni robocze", start: "W dni robocze" },
  { key: "three", chip: "3 razy w tygodniu", start: "3 razy w tygodniu" },
] as const;
export type Frequency = (typeof FREQUENCIES)[number]["key"];

// ---- całość ----

export type OnboardingDraft = {
  name: string;
  goals: GoalKey[];
  sports: Sport[];
  blocks: DraftBlock[];
  habit: string;
  // Klucz z whenOptions; null = jeszcze nie wybrano
  when: string | null;
  frequency: Frequency;
};

export function canContinue(step: Step, d: OnboardingDraft): boolean {
  if (step === 1) return d.name.trim() !== "" && d.goals.length > 0;
  if (step === 2) return d.blocks.length >= NEEDED_BLOCKS;
  return d.habit.trim() !== "" && whenOptions(d.blocks).some((w) => w.key === d.when);
}

// 1110 → „18:30”
export const hhmm = (min: number) => `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;
// 90 → „1,5 h”, 30 → „30 min”
export const lengthLabel = (min: number) => (min >= 60 ? `${String(min / 60).replace(".", ",")} h` : `${min} min`);
