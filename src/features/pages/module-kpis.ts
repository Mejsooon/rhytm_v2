// Pasek czterech kafelków nad tabelą modułu (makieta NWTable, `KPIS`). Liczy wszystkie żywe wiersze
// (filtry i szukanie go nie zmieniają). Pola i opcje szablonu szukamy po nazwie, typie i etykiecie,
// więc przemianowane albo usunięte pole daje zera zamiast błędu.
import type { KpiItem } from "@/components/controls/kpi-strip";
import { normalizeValue, relativeDue, type PageField } from "./fields";
import type { TableRow } from "./table-model";
import { TEMPLATES, type TemplateKey } from "./templates";

export type ModuleKpi = KpiItem;

const odmiana = (n: number, [jeden, kilka, wiele]: [string, string, string]) => {
  const d = n % 10;
  const s = n % 100;
  return n === 1 ? jeden : d >= 2 && d <= 4 && (s < 12 || s > 14) ? kilka : wiele;
};
const procent = (a: number, b: number) => `${b ? Math.round((a / b) * 100) : 0}%`;

export function moduleKpis(
  key: TemplateKey | null,
  fields: PageField[],
  rows: TableRow[],
  today: string,
  opts: { yearGoal?: number | null } = {},
): ModuleKpi[] {
  const R = rows.filter((r) => r.deletedAt === null);

  if (key !== "books" && key !== "projects" && key !== "websites") return [];

  const tpl = TEMPLATES[key];
  const pole = (k: string) => {
    const t = tpl.fields.find((f) => f.key === k);
    return t ? fields.find((p) => p.name === t.name && p.type === t.type) : undefined;
  };
  // Wiersze z opcją szablonu (po kluczu opcji → etykieta → id w prawdziwym polu)
  const zOpcja = (k: string, klucz: string) => {
    const p = pole(k);
    const etykieta = tpl.fields.find((f) => f.key === k)?.config?.options?.find((o) => o.key === klucz)?.label;
    const id = p?.config.options?.find((o) => o.label === etykieta)?.id;
    return p && id ? R.filter((r) => r.values[p.id] === id) : [];
  };
  const data = (p: PageField | undefined, r: TableRow) => (p ? (normalizeValue(p, r.values[p.id]) as string | null) : null);

  if (key === "books") {
    const rok = today.slice(0, 4);
    const cel = opts.yearGoal ?? 12;
    const przeczytana = pole("date");
    const y = zOpcja("status", "read").filter((r) => data(przeczytana, r)?.startsWith(rok)).length;
    const ocena = pole("rating");
    const oceny = ocena ? R.map((r) => normalizeValue(ocena, r.values[ocena.id])).filter((v): v is number => typeof v === "number") : [];
    const srednia = oceny.length ? (oceny.reduce((a, v) => a + v, 0) / oceny.length).toFixed(1).replace(".", ",") : "—";
    return [
      { label: `Przeczytane w ${rok}`, value: String(y), unit: `/ ${cel}`, delta: `cel roczny ${procent(y, cel)}`, tone: y >= cel ? "up" : "eq", ...(cel > 0 && { bar: Math.round((y / cel) * 100) }) },
      { label: "Czytam teraz", value: String(zOpcja("status", "reading").length), delta: "w trakcie", tone: "eq" },
      { label: "Średnia ocena", value: srednia, unit: "/ 5", delta: `${oceny.length} ${odmiana(oceny.length, ["ocena", "oceny", "ocen"])}`, tone: "eq" },
      { label: "Do przeczytania", value: String(zOpcja("status", "want").length), delta: "na liście", tone: "eq" },
    ];
  }

  if (key === "projects") {
    const zrobione = new Set(zOpcja("status", "done").map((r) => r.id));
    const termin = pole("due");
    const nazwa = fields.find((f) => f.isTitle);
    const otwarte = R.filter((r) => !zrobione.has(r.id)).flatMap((r) => {
      const d = data(termin, r);
      return d ? [{ r, d, dni: relativeDue(d, today).days }] : [];
    });
    const po = otwarte.filter((x) => x.dni < 0).length;
    const najblizszy = otwarte.filter((x) => x.dni >= 0).sort((a, b) => (a.d < b.d ? -1 : a.d > b.d ? 1 : 0))[0];
    const tytul = najblizszy && nazwa ? String(normalizeValue(nazwa, najblizszy.r.values[nazwa.id]) ?? "") : "";
    return [
      { label: "W toku", value: String(zOpcja("status", "wip").length), unit: `z ${R.length}`, delta: "aktywne", tone: "lime" },
      { label: "Zrobione", value: String(zrobione.size), delta: `${procent(zrobione.size, R.length)} wszystkich`, tone: "up" },
      { label: "Po terminie", value: String(po), delta: po ? "do nadrobienia" : "wszystko na czas", tone: po ? "dn" : "up" },
      {
        label: "Najbliższy termin",
        value: najblizszy ? relativeDue(najblizszy.d, today).text : "—",
        delta: najblizszy ? tytul || (nazwa?.config.empty_label ?? "Bez nazwy") : "brak terminów",
        tone: "eq",
      },
    ];
  }

  const klient = pole("client");
  const klienci = new Set(
    klient
      ? R.map((r) => String(normalizeValue(klient, r.values[klient.id]) ?? "").trim().toLowerCase()).filter((k) => k && k !== "ja")
      : [],
  );
  const naZywo = zOpcja("status", "live").length;
  return [
    { label: "Na żywo", value: String(naZywo), unit: `z ${R.length}`, delta: procent(naZywo, R.length), tone: "up" },
    { label: "W budowie", value: String(zOpcja("status", "building").length), delta: "w trakcie", tone: "lime" },
    { label: "Wyceny", value: String(zOpcja("status", "quote").length), delta: "czeka na decyzję", tone: "eq" },
    { label: "Klienci", value: String(klienci.size), delta: "unikalni", tone: "eq" },
  ];
}
