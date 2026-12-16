// Limity planu Free. Pilnuje ich baza (wyzwalacze rzucają „limit_free:<rodzaj>”); te liczby służą ekranom.
// `pages` to bazy danych w Stronach; samych stron jest dowolnie dużo.
export const LIMITS = { pages: 3, habits: 10, templates: 3 } as const;

export type LimitKind = keyof typeof LIMITS;

export const LIMIT_TITLES: Record<LimitKind, string> = {
  pages: "Masz już 3 z 3 baz danych",
  habits: "Masz już 10 z 10 nawyków",
  templates: "Masz już 3 z 3 szablonów",
};

export const LIMIT_EVENT = "rhytm:limit";

// Błąd zapisu z bazy → wynik akcji serwera z rodzajem limitu (null = inny błąd)
export function limitResult(
  error: { message?: string } | null | undefined,
): { ok: false; message: string; limit: LimitKind } | null {
  const rodzaj = /limit_free:(pages|habits|templates)/.exec(error?.message ?? "")?.[1] as LimitKind | undefined;
  return rodzaj ? { ok: false, message: LIMIT_TITLES[rodzaj], limit: rodzaj } : null;
}

// Klient: wynik z limitem otwiera wspólne okno (LimitDialog w powłoce). true = obsłużone.
export function showLimit(wynik: { ok: boolean; limit?: LimitKind } | { ok: boolean } | null | undefined): boolean {
  if (!wynik || !("limit" in wynik) || !wynik.limit) return false;
  window.dispatchEvent(new CustomEvent(LIMIT_EVENT, { detail: wynik.limit }));
  return true;
}
