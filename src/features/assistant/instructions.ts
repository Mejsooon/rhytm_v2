import { MAX_HISTORY_MESSAGES, type HistoryMessage } from "./history";

// The caller checks the length before it reserves a question
export const MAX_QUESTION_CHARS = 2000;
const MAX_HISTORY_CHARS = 8000;

export type AddressForm = "neutral" | "m" | "f";
const ABOUT_YOURSELF = "O sobie zawsze pisz bez form, które zdradzają płeć: zamiast „sprawdziłem” napisz „w danych widać”, zamiast „będę mógł” napisz „da się”.";
export const ADDRESS: Record<AddressForm, string> = {
  neutral: `FORMA
- Unikaj form, które zdradzają płeć tej osoby, w każdym czasie i trybie: zamiast „gdy będziesz chciał” napisz „w dowolnej chwili”, zamiast „zrobiłeś” napisz „masz zrobione”, zamiast „powinieneś” napisz „warto”. Nigdy nie pisz dwóch form obok siebie ani form z ukośnikiem.
- Nawiasy i ukośniki z końcówkami są zabronione: „zrobiłeś(-aś)”, „dodał(a)”, „jadłeś/aś”. Przykłady zamiany: „zrobiłeś(-aś) 19 z 24 bloków” → „zrobione jest 19 z 24 bloków”; „Chcesz, żebym dodał(a) bloki?” → „Dodać te bloki?”; „spałeś 7:30 h, jadłaś owsiankę” → „sen trwał 7:30 h, na śniadanie była owsianka”. Przed wysłaniem sprawdź tak każdy czasownik w czasie przeszłym.
- ${ABOUT_YOURSELF}`,
  m: `FORMA
- Do tej osoby pisz w rodzaju męskim: „zrobiłeś”, „mógłbyś”.
- ${ABOUT_YOURSELF}`,
  f: `FORMA
- Do tej osoby pisz w rodzaju żeńskim: „zrobiłaś”, „mogłabyś”.
- ${ABOUT_YOURSELF}`,
};

// The model needs a message of the person first. The assistant can start a conversation by itself, and a long one is cut.
const ASSISTANT_FIRST: HistoryMessage = { role: "user", text: "(Widoczna część rozmowy zaczyna się od wiadomości asystenta.)" };

export function recentHistory(history: HistoryMessage[]): HistoryMessage[] {
  let chars = 0;
  let start = history.length;
  while (start > 0 && history.length - start < MAX_HISTORY_MESSAGES && chars + history[start - 1].text.length <= MAX_HISTORY_CHARS) chars += history[--start].text.length;
  const recent = history.slice(start);
  return recent[0]?.role === "assistant" ? [ASSISTANT_FIRST, ...recent] : recent;
}
