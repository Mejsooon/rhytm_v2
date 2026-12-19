import type { WebPage } from "./search";

// For ASSISTANT_MOCK=1 and the tests of the screen
export const MOCK_PAGES: WebPage[] = [
  { url: "https://www.example.org/sen/dorosli?wersja=2", title: "Ile snu potrzebuje dorosła osoba", date: "2026-05-04", text: "Dorosłej osobie zaleca się od 7 do 9 godzin snu na dobę." },
  { url: "https://example.com/badania/sen", title: "Przegląd badań o śnie", date: null, text: "Krótki sen wiąże się ze słabszą uwagą następnego dnia." },
];
