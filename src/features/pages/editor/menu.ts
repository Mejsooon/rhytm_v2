// Rodzaje bloków w menu „/” i „Zamień na”: nazwa, znak, skrót przy pisaniu i słowa do szukania (makieta CMEditor).

export type DatabaseView = "table" | "board" | "cards" | "list" | "calendar";

// `sign`: litera zamiast rysunku; `key`: wpisany na początku linii zamienia blok
export type MenuItem = { id: string; name: string; sign?: string; key: string; words: string };

// Bloki z tekstem; kolejność z makiety
export const TEXT_ITEMS: MenuItem[] = [
  { id: "paragraph", name: "Tekst", sign: "T", key: "", words: "zwykly akapit text paragraph" },
  { id: "h1", name: "Nagłówek 1", sign: "H1", key: "#", words: "heading tytul duzy" },
  { id: "h2", name: "Nagłówek 2", sign: "H2", key: "##", words: "heading sredni" },
  { id: "h3", name: "Nagłówek 3", sign: "H3", key: "###", words: "heading maly" },
  { id: "bulletListItem", name: "Lista punktowana", key: "-", words: "bullet list punkty" },
  { id: "numberedListItem", name: "Lista numerowana", sign: "1.", key: "1.", words: "numbered list numery" },
  { id: "checkListItem", name: "Lista zadań", key: "[]", words: "todo checkbox do zrobienia" },
  { id: "toggleListItem", name: "Lista zwijana", key: ">", words: "toggle rozwijana" },
  { id: "callout", name: "Wyróżnienie", key: "", words: "callout ramka uwaga" },
  { id: "quote", name: "Cytat", key: '"', words: "quote" },
  { id: "codeBlock", name: "Kod", key: "```", words: "code" },
];
const PAGE: MenuItem = { id: "page", name: "Strona", key: "", words: "page podstrona" };
const DIVIDER: MenuItem = { id: "divider", name: "Separator", key: "---", words: "divider linia kreska" };
const IMAGE: MenuItem = { id: "image", name: "Zdjęcie", key: "", words: "image obraz foto" };
const BOOKMARK: MenuItem = { id: "bookmark", name: "Link z podglądem", key: "", words: "bookmark zakladka web strona" };
const view = (v: DatabaseView, name: string, words: string): MenuItem => ({ id: `database:${v}`, name: `Widok: ${name}`, key: "", words: `baza danych database view ${words} ${name}` });

const GROUPS: { name: string; items: MenuItem[] }[] = [
  { name: "Najczęściej", items: [{ id: "database", name: "Baza danych", key: "", words: "baza danych tabela database inline table" }] },
  { name: "Podstawowe", items: [...TEXT_ITEMS.filter((x) => x.id !== "codeBlock"), PAGE, DIVIDER] },
  { name: "Media", items: [IMAGE, BOOKMARK, TEXT_ITEMS.find((x) => x.id === "codeBlock")!] },
  {
    name: "Baza danych",
    items: [view("table", "Tabela", "table"), view("board", "Tablica", "board kanban"), view("cards", "Karty", "gallery galeria"), view("list", "Lista", "list"), view("calendar", "Kalendarz", "calendar")],
  },
];

const norm = (s: string) => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/ł/g, "l");

// Pozycje menu „/” po kolei, każda z nazwą grupy. Bez ogonków, po polsku i po angielsku.
export function searchMenu(query: string): (MenuItem & { group: string })[] {
  const q = norm(query.trim());
  return GROUPS.flatMap((g) =>
    g.items
      .filter((x) => !q || norm(`${x.name} ${x.words}`).split(/\s+/).some((s) => s.startsWith(q)) || norm(x.name).includes(q))
      .map((x) => ({ ...x, group: q && g.name === "Najczęściej" ? "Wyniki" : g.name })),
  );
}

// „Nagłówek 2” to heading z level 2, reszta nazywa się jak typ bloku
export const itemType = (id: string): { type: string; props: Record<string, unknown> } => (/^h[1-3]$/.test(id) ? { type: "heading", props: { level: Number(id[1]) } } : { type: id, props: {} });
export const itemOf = (type: string, props: Record<string, unknown>): string => (type === "heading" ? `h${props.level}` : type);
// Nazwa bloku nad menu i w etykiecie uchwytu
export const blockName = (type: string, props: Record<string, unknown>): string =>
  type === "database" ? "Baza danych" : ([...TEXT_ITEMS, PAGE, DIVIDER, IMAGE, BOOKMARK].find((x) => x.id === itemOf(type, props))?.name ?? "Blok");
export const isTextBlock = (type: string): boolean => TEXT_ITEMS.some((x) => itemType(x.id).type === type);

// 8 kolorów tekstu i tła; `id` to nazwa koloru w BlockNote i w zapisanym dokumencie
export const COLORS: { id: string; name: string; text: string; background: string }[] = [
  { id: "default", name: "Domyślny", text: "#18181b", background: "#fff" },
  { id: "gray", name: "Szary", text: "#6b6b73", background: "#f0f0ee" },
  { id: "brown", name: "Brązowy", text: "#8a5a34", background: "#f3ece5" },
  { id: "orange", name: "Pomarańczowy", text: "#c2410c", background: "#fdeee2" },
  { id: "yellow", name: "Żółty", text: "#946200", background: "#fbf3d5" },
  { id: "green", name: "Zielony", text: "#2f6b45", background: "#e6f2e9" },
  { id: "blue", name: "Niebieski", text: "#2643a8", background: "#e8edfb" },
  { id: "red", name: "Czerwony", text: "#b42318", background: "#fce8e6" },
];
