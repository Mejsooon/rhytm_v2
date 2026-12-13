// Model onboardingu w 5 krokach (NWOnboardingFlow): stałe i czysta logika.

export const STEP_NAMES = ["Profil", "Moduły", "Kalendarz", "Pierwszy dzień", "Przypomnienia"] as const;

export type Step = 1 | 2 | 3 | 4 | 5;

// Zapisany onboarding_step → krok nowego kreatora. Stary kreator (4 kroki) wznawia od tego samego numeru:
// jego krok 3 („Pierwszy dzień”) to teraz Kalendarz, a 4 („Przypomnienia”) to Pierwszy dzień z zapisanymi blokami.
// Jeszcze starszy, dłuższy kreator (5–7) zaczyna najdalej od kroku 5.
export const resumeStep = (zapisany: number) => Math.min(Math.max(zapisany, 1), 5) as Step;

// Dziś, Kalendarz, Sport, Nawyki i sen oraz Subskrypcje są zawsze; do wyboru tylko istniejące moduły.
// Nauka też jest zawsze i nie zakłada strony; klucz „books” zostaje z zapisanych wyborów
// [klucz, nazwa, kolor kafelka, litera]
export const MODULE_OPTIONS = [
  ["pass", "Hasła", "#18181b", "H"],
  ["books", "Nauka", "#a16207", "N"],
  ["proj", "Projekty", "#15803d", "P"],
  ["web", "Strony WWW", "#0369a1", "W"],
] as const;

export const SPORT_OPTIONS = [
  ["run", "Bieganie"],
  ["gym", "Siłownia"],
  ["oth", "Inne sporty"],
] as const;

export const OTHER_SPORTS = ["Pole dance", "Tenis", "Rower", "Joga", "Pływanie", "Wspinaczka"] as const;

export const WEEK_USES = [
  ["studia", "Studia"],
  ["praca", "Praca"],
  ["firma", "Klienci i zlecenia"],
  ["dom", "Dom i sprawy"],
] as const;

export type UseKey =
  | (typeof MODULE_OPTIONS)[number][0]
  | (typeof SPORT_OPTIONS)[number][0]
  | (typeof WEEK_USES)[number][0];

export const USE_KEYS: UseKey[] = [...MODULE_OPTIONS, ...SPORT_OPTIONS, ...WEEK_USES].map(([k]) => k);

// Nazwy w profiles.pending_pages (PENDING_TO_TEMPLATE w features/pages/templates.ts)
export type PageKey = "Subscriptions" | "Projects" | "Websites";

export const SOURCES = [
  ["friend", "Od znajomego"],
  ["uni", "Uczelnia"],
  ["tiktok", "TikTok"],
  ["insta", "Instagram"],
  ["yt", "YouTube"],
  ["search", "Wyszukiwarka"],
  ["ai", "ChatGPT / AI"],
  ["other", "Inne"],
] as const;

export type SourceKey = (typeof SOURCES)[number][0];

export type ReminderKey = "before" | "renew" | "habits";

export const REMINDERS: { key: ReminderKey; title: string; when: string }[] = [
  { key: "before", title: "Przed blokiem", when: "5 min wcześniej" },
  { key: "renew", title: "Odnowienie subskrypcji", when: "Dzień wcześniej, o 9:00" },
  { key: "habits", title: "Nawyki", when: "O godzinie ustawionej przy nawyku" },
];

export const CATEGORY_COLORS = {
  Studia: "#1d4ed8",
  Praca: "#7c3aed",
  Projekty: "#15803d",
  Sport: "#c2410c",
  Dom: "#a16207",
} as const;

export type CategoryName = keyof typeof CATEGORY_COLORS;

export type DraftBlock = {
  title: string;
  // „HH:MM” z pola (może być w trakcie pisania)
  start: string;
  end: string;
  category: CategoryName;
  // Już zapisany w kalendarzu: nie edytujemy i nie powielamy
  saved?: boolean;
};

export type OnboardingDraft = {
  name: string;
  avatarPath: string | null;
  timezone: string;
  weekStart: "mon" | "sun";
  clock: "24" | "12";
  uses: UseKey[];
  weeklyWorkouts: number;
  weeklyKm: number;
  // Inne sporty z celem sesji w tygodniu (przy „Inne sporty”)
  otherSports: { name: string; goal: number }[];
  blocks: DraftBlock[];
  source: SourceKey | null;
  notify: { perm: boolean } & Record<ReminderKey, boolean>;
};

const ma = (uses: UseKey[], ...klucze: UseKey[]) => klucze.some((k) => uses.includes(k));

export function categoriesForUses(
  uses: UseKey[],
): { name: CategoryName; color: string; is_system: boolean }[] {
  const nazwy: CategoryName[] = [];
  if (ma(uses, "studia")) nazwy.push("Studia");
  if (ma(uses, "praca")) nazwy.push("Praca");
  if (ma(uses, "firma")) nazwy.push("Projekty");
  if (ma(uses, "dom")) nazwy.push("Dom");
  if (ma(uses, "run", "gym", "oth")) nazwy.push("Sport");
  if (nazwy.length === 0) nazwy.push("Dom");
  return nazwy.map((name) => ({ name, color: CATEGORY_COLORS[name], is_system: name === "Sport" }));
}

export function pagesForUses(uses: UseKey[]): PageKey[] {
  // Subskrypcje są zawsze w aplikacji
  const strony: PageKey[] = ["Subscriptions"];
  if (ma(uses, "proj", "firma")) strony.push("Projects");
  if (ma(uses, "web")) strony.push("Websites");
  return strony;
}

const PODPOWIEDZI: [UseKey, DraftBlock][] = [
  ["studia", { start: "08:00", end: "09:30", title: "Zajęcia", category: "Studia" }],
  ["studia", { start: "18:30", end: "20:00", title: "Nauka do kolokwium", category: "Studia" }],
  ["praca", { start: "09:00", end: "17:00", title: "Praca", category: "Praca" }],
  ["firma", { start: "14:00", end: "16:00", title: "Projekt klienta", category: "Projekty" }],
  ["dom", { start: "20:00", end: "20:30", title: "Zakupy i pranie", category: "Dom" }],
  ["run", { start: "17:00", end: "18:00", title: "Bieg 8 km", category: "Sport" }],
  ["gym", { start: "16:00", end: "17:30", title: "Siłownia — Push", category: "Sport" }],
  ["oth", { start: "19:00", end: "20:00", title: "Trening", category: "Sport" }],
];

// Podpowiedzi z wyborów, bez tych, które już są na liście; inny sport ma nazwę pierwszego wybranego
export function suggestions(
  uses: UseKey[],
  blocks: DraftBlock[],
  otherSports: OnboardingDraft["otherSports"] = [],
): DraftBlock[] {
  return PODPOWIEDZI.map(([k, b]) => [k, k === "oth" && otherSports[0] ? { ...b, title: otherSports[0].name } : b] as const)
    .filter(([k, b]) => uses.includes(k) && !blocks.some((x) => x.title === b.title))
    .map(([, b]) => b);
}

// „08:30” → 510; zły zapis → null
export function toMinutes(hhmm: string): number | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(hhmm.trim());
  if (!m) return null;
  const [h, min] = [Number(m[1]), Number(m[2])];
  return h < 24 && min < 60 ? h * 60 + min : null;
}

export const blockValid = (b: DraftBlock) => {
  const [od, doo] = [toMinutes(b.start), toMinutes(b.end)];
  return od !== null && doo !== null && doo > od;
};

// Cele: bieg 1–300 km (też ułamki), siłownia i każdy inny sport 1–14 sesji
export const kmOk = (v: number) => Number.isFinite(v) && v >= 1 && v <= 300;
export const workoutsOk = (v: number) => Number.isInteger(v) && v >= 1 && v <= 14;

export function canContinue(step: Step, draft: OnboardingDraft): boolean {
  if (step === 1) return draft.name.trim() !== "";
  if (step === 2) {
    return (
      (!draft.uses.includes("run") || kmOk(draft.weeklyKm)) &&
      (!draft.uses.includes("gym") || workoutsOk(draft.weeklyWorkouts)) &&
      (!draft.uses.includes("oth") || draft.otherSports.every((s) => s.name.trim() !== "" && workoutsOk(s.goal)))
    );
  }
  if (step === 4) return draft.blocks.every((b) => b.saved || blockValid(b));
  return true;
}

// Szkic → payload kroku w kluczach schematów z src/features/profile/schemas.ts
export function stepPayload(step: Step, draft: OnboardingDraft) {
  switch (step) {
    case 1:
      return {
        display_name: draft.name,
        timezone: draft.timezone,
        week_start: draft.weekStart,
        clock: draft.clock,
        avatar_path: draft.avatarPath,
      };
    case 2:
      return {
        uses: draft.uses,
        // Niewybrany cel może mieć w polu cokolwiek, więc wysyłamy wartość domyślną (akcja jej nie zapisze)
        weekly_km_goal: kmOk(draft.weeklyKm) ? draft.weeklyKm : 25,
        weekly_workouts_goal: workoutsOk(draft.weeklyWorkouts) ? draft.weeklyWorkouts : 3,
        other_sports: draft.uses.includes("oth")
          ? draft.otherSports.map((s) => ({ name: s.name.trim(), goal: s.goal }))
          : [],
      };
    case 3:
      // Kalendarz: tylko postęp
      return {};
    case 4:
      return {
        blocks: draft.blocks
          .filter((b) => !b.saved)
          .map((b) => ({
            title: b.title,
            category: b.category,
            start_min: toMinutes(b.start) ?? 0,
            end_min: toMinutes(b.end) ?? 0,
          })),
      };
    case 5:
      return {
        referral_source: draft.source,
        push_enabled: draft.notify.perm,
        before: draft.notify.before,
        renew: draft.notify.renew,
        habits: draft.notify.habits,
      };
  }
}
