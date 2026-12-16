// Limity planu Free. Pilnuje ich baza (wyzwalacze rzucają „limit_free:<rodzaj>”); te same liczby ma check_plan_limit.
// `unit`: co liczymy, do ekranu planu; `many`: dopełniacz do tytułu okna.
export const LIMIT_INFO = {
  // Pieniądze, Nauka, Projekty, Podróże, Odżywianie; pilnuje wyzwalacz profile_modules_limit
  modules: { limit: 3, module: "Moduły", unit: "moduły do wyboru na koncie", many: "modułów" },
  subscriptions: { limit: 15, module: "Pieniądze", unit: "subskrypcje", many: "subskrypcji" },
  learn: { limit: 10, module: "Nauka", unit: "nieukończone książki i kursy", many: "książek i kursów" },
  projects: { limit: 8, module: "Projekty", unit: "aktywne projekty", many: "aktywnych projektów" },
  passwords: { limit: 25, module: "Hasła", unit: "wpisy w sejfie", many: "wpisów w sejfie" },
  recipes: { limit: 20, module: "Odżywianie", unit: "przepisy", many: "przepisów" },
  trips: { limit: 3, module: "Podróże", unit: "zaplanowane podróże", many: "zaplanowanych podróży" },
  // Bazy danych w Stronach; samych stron jest dowolnie dużo
  pages: { limit: 3, module: "Strony", unit: "bazy danych", many: "baz danych" },
  habits: { limit: 10, module: "Nawyki", unit: "aktywne nawyki", many: "nawyków" },
  templates: { limit: 3, module: "Sport", unit: "szablony treningów", many: "szablonów treningów" },
} as const;

export type LimitKind = keyof typeof LIMIT_INFO;
export const LIMIT_KINDS = Object.keys(LIMIT_INFO) as LimitKind[];

// Ceny Pro (decyzja z 16.12): rocznie płaci się za 10 miesięcy
export const PRICE = { month: "19 zł", year: "190 zł" } as const;

export const limitTitle = (k: LimitKind) => `Masz już ${LIMIT_INFO[k].limit} z ${LIMIT_INFO[k].limit} ${LIMIT_INFO[k].many}`;

export const LIMIT_EVENT = "rhytm:limit";

// Błąd zapisu z bazy → wynik akcji serwera z rodzajem limitu (null = inny błąd)
export function limitResult(
  error: { message?: string } | null | undefined,
): { ok: false; message: string; limit: LimitKind } | null {
  const rodzaj = /limit_free:([a-z]+)/.exec(error?.message ?? "")?.[1];
  if (!rodzaj || !Object.hasOwn(LIMIT_INFO, rodzaj)) return null;
  return { ok: false, message: limitTitle(rodzaj as LimitKind), limit: rodzaj as LimitKind };
}

// Klient: wynik z limitem otwiera wspólne okno (LimitDialog w powłoce). true = obsłużone.
export function showLimit(wynik: { ok: boolean; limit?: LimitKind } | { ok: boolean } | null | undefined): boolean {
  if (!wynik || !("limit" in wynik) || !wynik.limit) return false;
  window.dispatchEvent(new CustomEvent(LIMIT_EVENT, { detail: wynik.limit }));
  return true;
}
