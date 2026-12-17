// Grupowanie tabeli po kolumnie (CMPageGroup): podział widocznych wierszy głównych na grupy. Podwiersze zostają przy nadrzędnym.
import type { CellValue, FieldOption, PageField } from "./fields";
import { cellValue, formatNumber, linkDomain, topRows, type PageTree, type TreeNode } from "./page-model";
import type { Grouping } from "./table-model";

export type RowGroup = {
  // Id opcji, „tak”/„nie”, ocena, początek i krok przedziału („0:5000”), „2026-11”, pierwsza litera albo domena; "" = bez wartości
  key: string;
  label: string;
  // Plakietka Wyboru i Statusu
  option: FieldOption | null;
  nodes: TreeNode[];
  // Wiersze główne grupy także poza filtrem i szukaniem
  total: number;
  // Grupa stoi w tabeli; schowana okiem albo pusta przy „Ukryj puste grupy” jest tylko w ustawieniach
  shown: boolean;
  open: boolean;
  // Wartość nowego wiersza w tej grupie
  value: CellValue;
};
export type GroupedRows = {
  field: PageField;
  // Wszystkie grupy po kolei, też schowane
  groups: RowGroup[];
  // Nowy wiersz da się dodać prosto do grupy; z litery ani przedziału nie wynika wartość
  canAdd: boolean;
  // Same wiersze rozwiniętych grup: po nich chodzą strzałki w panelu i zaznaczanie
  tree: PageTree;
};

const MIESIACE = ["styczeń", "luty", "marzec", "kwiecień", "maj", "czerwiec", "lipiec", "sierpień", "wrzesień", "październik", "listopad", "grudzień"];

// Najmniejszy okrągły przedział (1, 2, 5, 10…), przy którym wychodzi najwyżej około 5 grup
function przedzial(liczby: number[]): number {
  const max = liczby.reduce((m, n) => Math.max(m, Math.abs(n)), 1);
  const rzad = 10 ** Math.floor(Math.log10(max / 5));
  return [1, 2, 5].map((x) => x * rzad).find((x) => max / x <= 5) ?? rzad * 10;
}

export function groupRows(tree: PageTree, fields: PageField[], grouping: Grouping | null): GroupedRows | null {
  const field = fields.find((f) => f.id === grouping?.field_id);
  if (!grouping || !field) return null;
  const { type, config } = field;
  const opcje = type === "select" || type === "status" ? (config.options ?? []) : null;
  const wartosci = new Map(topRows(tree.rows).map((r) => [r.id, cellValue(r, field, tree.rows)]));
  const liczby = type === "number" ? [...wartosci.values()].filter((v) => typeof v === "number") : [];
  const krok = przedzial(liczby);

  const klucz = (v: CellValue): string => {
    if (type === "checkbox") return v === true ? "tak" : "nie";
    if (v === null || v === "") return "";
    // 0,6 / 0,2 to w komputerze 2,9999999999999996, a 3 × 0,2 to 0,6000000000000001
    // Krok w kluczu: schowane „0–1 000” nie może po dodaniu dużej kwoty chować „0–20 000”
    if (type === "number") return `${Math.round(Math.floor(Number(v) / krok + 1e-9) * krok * 1e6) / 1e6}:${krok}`;
    if (type === "date") return String(v).slice(0, 7);
    if (type === "url") return linkDomain(String(v)).toLowerCase();
    if (type === "text") return ([...String(v).trim()][0] ?? "").toLocaleUpperCase("pl");
    return String(v);
  };
  const wGrupach = new Map<string, TreeNode[]>();
  for (const n of tree.nodes) {
    const k = klucz(wartosci.get(n.row.id) ?? null);
    const grupa = wGrupach.get(k);
    if (grupa) grupa.push(n);
    else wGrupach.set(k, [n]);
  }

  // Grupy liczą się ze wszystkich wierszy, więc filtr i szukanie nie zmieniają ich listy
  const uzyte = new Map<string, number>();
  for (const v of wartosci.values()) uzyte.set(klucz(v), (uzyte.get(klucz(v)) ?? 0) + 1);
  const domyslne =
    opcje?.map((o) => o.id) ??
    (type === "checkbox"
      ? ["tak", "nie"]
      : type === "rating"
        ? ["1", "2", "3", "4", "5"]
        : [...uzyte.keys()].filter(Boolean).sort((a, b) => (type === "number" ? parseFloat(a) - parseFloat(b) : a.localeCompare(b, "pl"))));
  if (grouping.dir === "desc") domyslne.reverse();
  // Bez wartości: na końcu w obu kierunkach
  if (uzyte.has("")) domyslne.push("");
  const miejsce = new Map(grouping.order.map((k, i) => [k, i]));
  // Grupa, której przy układaniu jeszcze nie było, staje na końcu, ale przed „brak”
  const nowe = miejsce.size - (grouping.order.at(-1) === "" ? 1.5 : 0);
  const klucze = domyslne.sort((a, b) => (miejsce.get(a) ?? nowe) - (miejsce.get(b) ?? nowe));

  const napis = (k: string): string => {
    if (!k) return `${field.name}: brak`;
    if (opcje) return opcje.find((o) => o.id === k)!.label;
    if (type === "checkbox") return k === "tak" ? "Zaznaczone" : "Niezaznaczone";
    if (type === "rating") return "★".repeat(Number(k));
    if (type === "date") return `${MIESIACE[Number(k.slice(5)) - 1]} ${k.slice(0, 4)}`;
    if (type !== "number") return k;
    const format = config.number_format ?? "plain";
    const od = parseFloat(k);
    // Procenty zwykle kończą się na 100: ostatnia grupa to wtedy samo „100%”, a nie „100–120%”
    return format === "percent" && od === 100 && liczby.every((n) => n <= 100) ? "100%" : `${formatNumber(od)}–${formatNumber(od + krok, format)}`;
  };
  const groups = klucze.map((key): RowGroup => {
    const nodes = wGrupach.get(key) ?? [];
    return {
      key,
      label: napis(key),
      option: (key && opcje?.find((o) => o.id === key)) || null,
      nodes,
      total: uzyte.get(key) ?? 0,
      shown: !grouping.hidden.includes(key) && (!grouping.hide_empty || nodes.length > 0),
      open: !grouping.collapsed.includes(key),
      value: type === "checkbox" ? key === "tak" : !key ? null : type === "rating" ? Number(key) : type === "date" ? `${key}-01` : key,
    };
  });
  const nodes = groups.flatMap((g) => (g.shown && g.open ? g.nodes : []));
  return {
    field,
    groups,
    canAdd: type !== "text" && type !== "number",
    tree: { ...tree, nodes, order: nodes.flatMap((n) => [n.row.id, ...(n.open ? n.children.map((k) => k.id) : [])]) },
  };
}

// Oko przy grupie. Pusta grupa schowana przez „Ukryj puste grupy” pokazuje się sama, a pozostałe puste zostają schowane.
// Grup pustych tylko przez filtr to nie dotyczy: po jego zdjęciu ich wiersze mają wrócić.
export function toggleGroup(grouping: Grouping, groups: RowGroup[], key: string): Grouping {
  const g = groups.find((x) => x.key === key);
  if (!g) return grouping;
  if (g.shown) return { ...grouping, hidden: [...grouping.hidden, key] };
  if (!grouping.hide_empty || g.nodes.length > 0) return { ...grouping, hidden: grouping.hidden.filter((k) => k !== key) };
  const puste = groups.filter((x) => x.total === 0 && x.key !== key).map((x) => x.key);
  return { ...grouping, hide_empty: false, hidden: [...new Set([...grouping.hidden.filter((k) => k !== key), ...puste])] };
}
