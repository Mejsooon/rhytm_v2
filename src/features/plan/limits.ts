// The database enforces these limits (triggers raise "limit_free:<kind>"); check_plan_limit holds the same numbers.
// `unit`: what is counted, for the plan screen; `many`: the genitive form for the dialog title.
export const LIMIT_INFO = {
  // Enforced by the profile_modules_limit trigger
  modules: { limit: 3, module: "Moduły", unit: "moduły do wyboru na koncie", many: "modułów" },
  subscriptions: { limit: 15, module: "Pieniądze", unit: "subskrypcje", many: "subskrypcji" },
  learn: { limit: 10, module: "Nauka", unit: "nieukończone książki i kursy", many: "książek i kursów" },
  projects: { limit: 8, module: "Projekty", unit: "aktywne projekty", many: "aktywnych projektów" },
  passwords: { limit: 25, module: "Hasła", unit: "wpisy w sejfie", many: "wpisów w sejfie" },
  recipes: { limit: 20, module: "Odżywianie", unit: "przepisy", many: "przepisów" },
  trips: { limit: 3, module: "Podróże", unit: "zaplanowane podróże", many: "zaplanowanych podróży" },
  // Databases in Pages; pages themselves are unlimited
  pages: { limit: 3, module: "Strony", unit: "bazy danych", many: "baz danych" },
  habits: { limit: 10, module: "Nawyki", unit: "aktywne nawyki", many: "nawyków" },
  templates: { limit: 3, module: "Sport", unit: "szablony treningów", many: "szablonów treningów" },
} as const;

export type LimitKind = keyof typeof LIMIT_INFO;
export const LIMIT_KINDS = Object.keys(LIMIT_INFO) as LimitKind[];

export type Plan = "free" | "pro" | "ultra";
export const planLabel = { free: "Free", pro: "Pro", ultra: "Ultra" } as const satisfies Record<Plan, string>;
export const isPlan = (value: unknown): value is Plan => typeof value === "string" && Object.hasOwn(planLabel, value);
// Pro and Ultra have no module limits; any other value (also undefined) is not unlimited
export const isUnlimited = (plan: string | undefined) => plan === "pro" || plan === "ultra";

// A year costs as much as 10 months
export const PRICE = {
  pro: { month: "29 zł", year: "290 zł" },
  ultra: { month: "59 zł", year: "590 zł" },
} as const;

export const limitTitle = (k: LimitKind) => `Masz już ${LIMIT_INFO[k].limit} z ${LIMIT_INFO[k].limit} ${LIMIT_INFO[k].many}`;

export const LIMIT_EVENT = "rhytm:limit";

// null = some other error
export function limitResult(
  error: { message?: string } | null | undefined,
): { ok: false; message: string; limit: LimitKind } | null {
  const kind = /limit_free:([a-z]+)/.exec(error?.message ?? "")?.[1];
  if (!kind || !Object.hasOwn(LIMIT_INFO, kind)) return null;
  return { ok: false, message: limitTitle(kind as LimitKind), limit: kind as LimitKind };
}

// true = handled: LimitDialog in the shell opens
export function showLimit(result: { ok: boolean; limit?: LimitKind } | { ok: boolean } | null | undefined): boolean {
  if (!result || !("limit" in result) || !result.limit) return false;
  window.dispatchEvent(new CustomEvent(LIMIT_EVENT, { detail: result.limit }));
  return true;
}
