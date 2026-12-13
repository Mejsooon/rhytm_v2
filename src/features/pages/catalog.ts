// Filtr .or() bez dawnej strony Książek (jej książki są w Nauce). Samo neq odcięłoby też strony bez szablonu (null).
export const NOT_BOOKS = "template_key.is.null,template_key.neq.books";

// Katalog modułów do dodania. Nazwa i ikona w TEMPLATES[key]; desc z KATALOG (NWSidebar).
export const CATALOG: { key: "projects" | "websites"; desc: string }[] = [
  { key: "projects", desc: "Projekty z etapami, terminami i zadaniami" },
  { key: "websites", desc: "Strony klientów, domeny i odnowienia" },
];
