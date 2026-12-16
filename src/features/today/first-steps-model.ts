// „Pierwsze kroki”: krok zrobiony = ręczny wybór użytkownika, a bez niego to, co widać w danych.
export const FIRST_STEP_KEYS = ["blok", "nawyk", "sen", "trening", "push"] as const;

export type FirstStepKey = (typeof FIRST_STEP_KEYS)[number];
// Tylko kroki na liście: to, co powstało w onboardingu, nie ma wpisu
export type FirstStepsState = Partial<Record<FirstStepKey, boolean>>;

// `marks` to profiles.first_steps: ręczne odhaczenia po kluczu i `pomin` z onboardingu
export function firstStepsDone(marks: unknown, fromData: Record<FirstStepKey, boolean>): FirstStepsState {
  const reczne = (marks ?? {}) as Record<string, unknown>;
  const pomin = Array.isArray(reczne.pomin) ? reczne.pomin : [];
  const wynik: FirstStepsState = {};
  for (const k of FIRST_STEP_KEYS) {
    if (pomin.includes(k)) continue;
    wynik[k] = typeof reczne[k] === "boolean" ? reczne[k] : fromData[k];
  }
  // „Sen” doszedł później: konto, które miało wszystkie poprzednie kroki, nie dostaje listy z powrotem
  if (pomin.length === 0 && wynik.blok && wynik.nawyk && wynik.trening && wynik.push) wynik.sen = true;
  return wynik;
}
