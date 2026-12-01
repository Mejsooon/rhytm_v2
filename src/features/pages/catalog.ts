// Katalog modułów do dodania. Nazwa i ikona w TEMPLATES[key]; desc z KATALOG (NWSidebar), phoneDesc z MNModules.
export const CATALOG: { key: "books" | "projects" | "websites"; desc: string; phoneDesc: string }[] = [
  { key: "books", desc: "Czytane, przeczytane, oceny i notatki", phoneDesc: "Czytam, przeczytane, na później" },
  { key: "projects", desc: "Projekty z etapami, terminami i zadaniami", phoneDesc: "Studia, własne, klienci" },
  { key: "websites", desc: "Strony klientów, domeny i odnowienia", phoneDesc: "Strony klientów i własne" },
];
