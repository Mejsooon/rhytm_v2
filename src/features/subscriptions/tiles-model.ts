// Widok „Karty” Subskrypcji (NWMain): kafelki z wierszy tabeli, grupy zakładek i liczby nad zakładkami.
// Pola bierzemy po typie: tytuł, Kwota cykliczna, Data odnowienia (z jej polem Aktywna) i pierwszy Wybór (Kategoria).
import {
  isRecurringValue,
  monthlyAmount,
  nextRenewal,
  normalizeValue,
  relativeDue,
  rowActive,
  rowCycle,
  type PageField,
  type RecurringValue,
} from "@/features/pages/fields";
import type { PageRow } from "@/features/pages/table-model";

export type SubTile = {
  row: PageRow;
  name: string;
  ini: string;
  category: string | null;
  active: boolean;
  // Bez pola Aktywna nie ma czego przełączać
  canToggle: boolean;
  amount: RecurringValue | null;
  next: string | null;
  days: number | null;
  // Aktywna i odnowienie w ciągu 7 dni
  soon: boolean;
};

export type SubsTab = "all" | "on" | "soon" | "off";

export function subscriptionTiles(fields: PageField[], rows: PageRow[], today: string): SubTile[] {
  const tytul = fields.find((f) => f.isTitle);
  const kwota = fields.find((f) => f.type === "recurring");
  const odnowienie = fields.find((f) => f.type === "renewal");
  const kategoria = fields.find((f) => f.type === "select");
  const aktywna = odnowienie ? fields.find((f) => f.id === odnowienie.config.active_field_id && f.type === "checkbox") : undefined;
  return rows
    .filter((r) => r.deletedAt === null)
    .map((r) => {
      const name = (tytul && String(normalizeValue(tytul, r.values[tytul.id]) ?? "")) || "Bez nazwy";
      const k = kwota ? normalizeValue(kwota, r.values[kwota.id]) : null;
      const kotwica = odnowienie ? (normalizeValue(odnowienie, r.values[odnowienie.id]) as string | null) : null;
      const next = odnowienie && kotwica ? nextRenewal(kotwica, rowCycle(odnowienie, fields, r.values), today) : null;
      const days = next ? relativeDue(next, today).days : null;
      const active = odnowienie ? rowActive(odnowienie, fields, r.values) : true;
      const idKat = kategoria ? r.values[kategoria.id] : null;
      return {
        row: r,
        name,
        ini: name.replace(/[^A-Za-zĄĆĘŁŃÓŚŹŻąćęłńóśźż]/g, "").slice(0, 2) || "?",
        category: kategoria?.config.options?.find((o) => o.id === idKat)?.label ?? null,
        active,
        canToggle: aktywna !== undefined,
        amount: isRecurringValue(k) ? k : null,
        next,
        days,
        soon: active && days !== null && days >= 0 && days <= 7,
      };
    });
}

export function tileGroups(tiles: SubTile[], tab: SubsTab): { title: string; tiles: SubTile[] }[] {
  const wkrotce = tiles.filter((t) => t.soon);
  const aktywne = tiles.filter((t) => t.active);
  const wstrzymane = tiles.filter((t) => !t.active);
  const grupy =
    tab === "all"
      ? [
          { title: "Odnowienia w 7 dni", tiles: wkrotce },
          { title: "Aktywne", tiles: aktywne.filter((t) => !t.soon) },
          { title: "Wstrzymane", tiles: wstrzymane },
        ]
      : tab === "on"
        ? [{ title: "Aktywne", tiles: aktywne }]
        : tab === "soon"
          ? [{ title: "Odnowienia w 7 dni", tiles: wkrotce }]
          : [{ title: "Wstrzymane", tiles: wstrzymane }];
  return grupy.filter((g) => g.tiles.length > 0);
}

// Liczby nad zakładkami: sumy aktywnych (roczne jako 1/12 na miesiąc) i najbliższe odnowienie od dziś
export function subsStats(tiles: SubTile[]) {
  const aktywne = tiles.filter((t) => t.active);
  const monthly = aktywne.reduce((a, t) => a + (t.amount ? monthlyAmount(t.amount) : 0), 0);
  const next =
    aktywne
      .filter((t) => t.next !== null && (t.days ?? -1) >= 0)
      .sort((a, b) => ((a.next as string) < (b.next as string) ? -1 : (a.next as string) > (b.next as string) ? 1 : 0))[0] ?? null;
  return { monthly, yearly: monthly * 12, next, active: aktywne.length };
}
