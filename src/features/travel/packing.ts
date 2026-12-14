// Szablony pakowania. Liczby z listy wyjazdów: Miasto 9 rzeczy w 3 grupach, Góry 12 w 4, Plaża 10 w 3.
import { nameKey } from "./airports";

export const PACK_GROUPS = ["Dokumenty", "Ubrania", "Elektronika", "Sprzęt"] as const;
export type PackGroup = (typeof PACK_GROUPS)[number];
export type Template = "city" | "mountain" | "beach";

export const TEMPLATES: Record<Template, { label: string; groups: Partial<Record<PackGroup, string[]>> }> = {
  city: {
    label: "Miasto · zima",
    groups: {
      Dokumenty: ["Paszport", "Karta EKUZ", "Bilety (aplikacja)"],
      Ubrania: ["Kurtka przeciwdeszczowa", "Wygodne buty", "Sweter"],
      Elektronika: ["Ładowarka", "Adapter", "Powerbank"],
    },
  },
  mountain: {
    label: "Góry",
    groups: {
      Dokumenty: ["Dowód osobisty", "Karta EKUZ"],
      Ubrania: ["Kurtka puchowa", "Buty trekkingowe", "Czapka i rękawiczki"],
      Elektronika: ["Ładowarka", "Powerbank", "Czołówka"],
      Sprzęt: ["Plecak", "Kijki trekkingowe", "Raczki", "Termos"],
    },
  },
  beach: {
    label: "Plaża",
    groups: {
      Dokumenty: ["Paszport", "Bilety (aplikacja)", "Karta EKUZ"],
      Ubrania: ["Strój kąpielowy", "Klapki", "Kapelusz", "Okulary przeciwsłoneczne"],
      Elektronika: ["Ładowarka", "Powerbank", "Słuchawki"],
    },
  },
};

// Rzeczy z szablonu w kolejności grup; null = „Bez listy”
export const templateItems = (template: Template | null): { grp: PackGroup; title: string }[] =>
  template === null ? [] : PACK_GROUPS.flatMap((grp) => (TEMPLATES[template].groups[grp] ?? []).map((title) => ({ grp, title })));

const GNIAZDKA_CEF = new Set(
  (
    "Polska, Albania, Andora, Armenia, Austria, Belgia, Bośnia i Hercegowina, Bułgaria, Chorwacja, Czarnogóra, Czechy, Egipt, Estonia, Finlandia, " +
    "Francja, Grecja, Gruzja, Hiszpania, Holandia, Indonezja, Islandia, Korea Południowa, Kosowo, Litwa, Luksemburg, Łotwa, Macedonia Północna, " +
    "Maroko, Mołdawia, Monako, Niemcy, Norwegia, Portugalia, Rumunia, Serbia, Słowacja, Słowenia, Szwecja, Tunezja, Turcja, Ukraina, Węgry"
  )
    .split(", ")
    .map(nameKey),
);

// Dopisek przy adapterze: „niepotrzebny”, gdy kraj ma gniazdka C, E albo F jak Polska; inaczej pusty
export const itemNote = (title: string, country: string): string => (nameKey(title) === "adapter" && GNIAZDKA_CEF.has(nameKey(country)) ? "niepotrzebny" : "");
