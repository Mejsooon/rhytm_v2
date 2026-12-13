// Dawne strony Książek i Projektów: ich wiersze są w nowych modułach, więc strony nie ma nigdzie na ekranie, a adres prowadzi do modułu
export const MOVED_PAGES: Record<string, string | undefined> = { books: "/nauka", projects: "/projekty" };
// Filtr .or() bez tych stron. Samo not.in odcięłoby też strony bez szablonu (null).
export const NOT_MOVED = "template_key.is.null,template_key.not.in.(books,projects)";

// Katalog modułów do dodania. Nazwa i ikona w TEMPLATES[key]; desc z KATALOG (NWSidebar).
export const CATALOG: { key: "websites"; desc: string }[] = [
  { key: "websites", desc: "Strony klientów, domeny i odnowienia" },
];
