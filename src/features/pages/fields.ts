// Typy pól silnika stron: wartości, formatowanie, konwersja i daty względne.
// Czyste funkcje bez bazy i UI — zapis do bazy robią RPC z Etapu 6.
import {
  Calendar,
  CaseSensitive,
  CircleDot,
  Contrast,
  Hash,
  KeyRound,
  Link,
  SquareCheck,
  Star,
  type LucideIcon,
} from "lucide-react";

import { isSecretValue, type SecretValue } from "@/features/vault/crypto";

export type FieldType =
  | "text"
  | "number"
  | "checkbox"
  | "url"
  | "select"
  | "status"
  | "date"
  | "rating"
  | "secret"
  | "recurring"
  | "renewal";

// Cykl Kwoty cyklicznej i Daty odnowienia (spec Subscriptions, D1: tylko miesiąc i rok)
export type Cycle = "month" | "year";

// Wartość Kwoty cyklicznej: kwota w zł i cykl, w którym ją płacimy
export type RecurringValue = { amount: number; cycle: Cycle };

// Stała rola opcji i kolumny z szablonu „Filmy i seriale” (oraz „Dodano”): po niej działają „+1” i „Koniec sezonu”,
// więc zmiana nazwy niczego nie psuje
export const OPTION_ROLES = ["series", "watching"] as const;
export type OptionRole = (typeof OPTION_ROLES)[number];
export const FIELD_ROLES = ["kind", "status", "season", "episode", "added"] as const;
export type FieldRole = (typeof FIELD_ROLES)[number];

export type FieldOption = { id: string; label: string; color: string; role?: OptionRole };

export const NUMBER_FORMATS = ["plain", "percent", "pln", "eur", "usd"] as const;
export type NumberFormat = (typeof NUMBER_FORMATS)[number];

export type FieldConfig = {
  options?: FieldOption[];
  number_format?: NumberFormat;
  // Liczba: sama liczba, pasek albo pierścień; kolor to numer z NUMBER_COLORS (page-model)
  show?: "num" | "bar" | "ring";
  color?: number;
  // Pełne wypełnienie paska; brak = największa w kolumnie (procenty: 100)
  max?: number;
  // „Pod kolumną”; brak = suma dla kwot, nic dla reszty
  sum?: "none" | "sum" | "avg";
  // Kolumna z szablonu, którą rozpoznaje program
  role?: FieldRole;
  show_in_calendar?: boolean;
  empty_label?: string;
  // Stała kolumna strony systemowej Subskrypcji: bez zmiany typu i usuwania
  system?: boolean;
  // Id opcji, którą dostaje nowy wiersz (Select / Status; z makiet szablonów)
  default_option?: string;
  // Kwota cykliczna: cykl nowej kwoty (domyślnie miesiąc)
  default_cycle?: Cycle;
  // Data odnowienia: pole Kwota cykliczna, z którego bierze się cykl wiersza
  cycle_field_id?: string;
  // Data odnowienia: własny cykl, gdy brak (albo zły) cycle_field_id
  cycle?: Cycle;
  // Data odnowienia: pole Checkbox „Aktywna”; brak = wiersz zawsze aktywny
  active_field_id?: string;
  // Checkbox: nowy wiersz dostaje zaznaczone (ustawia szablon)
  default_checked?: boolean;
};

export type PageField = {
  id: string;
  name: string;
  type: FieldType;
  config: FieldConfig;
  position: number;
  isTitle: boolean;
};

// Sekret to szyfrogram {v, g, iv, ct}; serwer i tabela nigdy nie widzą tekstu jawnego
export type CellValue = string | number | boolean | SecretValue | RecurringValue | null;

// Ikony nagłówków i etykiety z makiet (AddField). Icon to ikona lucide z makiet (web);
// icon to dawny znak, który zostaje dla telefonu (mobile/ czyta go bez zmian wyglądu).
export const FIELD_TYPE_META: Record<
  FieldType,
  { icon: string; Icon: LucideIcon; label: string }
> = {
  text: { icon: "Aa", Icon: CaseSensitive, label: "Tekst" },
  number: { icon: "#", Icon: Hash, label: "Liczba" },
  checkbox: { icon: "✓", Icon: SquareCheck, label: "Checkbox" },
  url: { icon: "↗", Icon: Link, label: "URL" },
  select: { icon: "◉", Icon: CircleDot, label: "Select" },
  status: { icon: "◐", Icon: Contrast, label: "Status" },
  date: { icon: "▦", Icon: Calendar, label: "Data" },
  rating: { icon: "★", Icon: Star, label: "Ocena" },
  secret: { icon: "🔑", Icon: KeyRound, label: "Sekret" },
  recurring: { icon: "↻zł", Icon: Hash, label: "Kwota cykliczna" },
  renewal: { icon: "↻", Icon: Calendar, label: "Data odnowienia" },
};

// 8 kolorów kategorii (spec 3.1), przydzielanych opcjom po kolei
export const PALETA = [
  "#0070f3",
  "#15803d",
  "#7c3aed",
  "#c2410c",
  "#b91c1c",
  "#0e7490",
  "#a16207",
  "#525252",
];

// Kolory opcji z makiety Stron: [tło, tekst, kropka]; w bazie zapisuje się kropka
export const PAL: readonly (readonly [string, string, string])[] = [
  ["#ecf5ee", "#2f5239", "#3f7350"],
  ["#fdf4d7", "#7a5a06", "#d4a20c"],
  ["#f4f4f5", "#52525b", "#a1a1aa"],
  ["#eef2fd", "#2643a8", "#2643a8"],
  ["#f4effb", "#5b3b8c", "#7c5cb8"],
  ["#fff1e8", "#9a3412", "#e07b39"],
  ["#e6f4f7", "#0e7490", "#0e7490"],
  ["#fdecec", "#b42318", "#dc2626"],
];

// Kolor opcji na miejscu `index` w nowej kolumnie Wybór albo Status
export function optionColor(type: "select" | "status", index: number): string {
  const nr = type === "status" ? (index < 3 ? index : [7, 3, 4, 5, 6][(index - 3) % 5]) : [3, 4, 5, 6, 0, 1][index % 6];
  return PAL[nr][2];
}

// Liczba dni od 1970-01-01 dla poprawnej daty ISO albo null (bez strefy czasowej)
function dniOdEpoki(iso: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!m) return null;
  const r = Number(m[1]);
  const mies = Number(m[2]);
  const dz = Number(m[3]);
  const t = Date.UTC(r, mies - 1, dz);
  const d = new Date(t);
  if (
    d.getUTCFullYear() !== r ||
    d.getUTCMonth() !== mies - 1 ||
    d.getUTCDate() !== dz
  ) {
    return null;
  }
  return Math.round(t / 86_400_000);
}

// Liczba z tekstu: przecinek lub kropka, tylko skończone wartości
function parsujLiczbe(s: string): number | null {
  const t = s.trim().replace(",", ".");
  if (t === "") return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

// Czy to obiekt {amount, cycle} (kształt wartości Kwoty cyklicznej)
export function isRecurringValue(raw: unknown): raw is RecurringValue {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return false;
  const o = raw as Record<string, unknown>;
  return (
    typeof o.amount === "number" &&
    Number.isFinite(o.amount) &&
    (o.cycle === "month" || o.cycle === "year")
  );
}

// „5 255,28”: 2 miejsca, przecinek, tysiące oddzielone twardą spacją, bez „zł”
export function formatMoney(n: number): string {
  // NaN i nieskończoność nie są kwotą: pokazujemy zero zamiast „NaN,undefined”
  if (!Number.isFinite(n)) return "0,00";
  const [calkowite, ulamek] = Math.abs(n).toFixed(2).split(".");
  const grupy = calkowite.replace(/\B(?=(\d{3})+(?!\d))/g, "\u00a0");
  // Minus tylko wtedy, gdy po zaokrągleniu do grosza zostaje coś poza zerem (bez „-0,00”)
  const ujemna = n < 0 && (calkowite !== "0" || ulamek !== "00");
  return `${ujemna ? "-" : ""}${grupy},${ulamek}`;
}

// k-te wystąpienie serii od kotwicy (k ≥ 0): zawsze liczone od kotwicy, dzień obcięty do długości miesiąca
export function addCycle(anchor: string, cycle: Cycle, k: number): string {
  if (dniOdEpoki(anchor) === null) return anchor;
  const [r, m, d] = anchor.split("-").map(Number);
  const razem = r * 12 + (m - 1) + k * (cycle === "month" ? 1 : 12);
  const rok = Math.floor(razem / 12);
  const mies = razem % 12;
  const dniWMiesiacu = new Date(Date.UTC(rok, mies + 1, 0)).getUTCDate();
  const dzien = Math.min(d, dniWMiesiacu);
  return `${String(rok).padStart(4, "0")}-${String(mies + 1).padStart(2, "0")}-${String(dzien).padStart(2, "0")}`;
}

// Następne odnowienie: kotwica, gdy jest dziś lub później, inaczej najbliższe k ≥ 1 z terminem ≥ dziś
export function nextRenewal(anchor: string, cycle: Cycle, today: string): string {
  if (dniOdEpoki(anchor) === null || dniOdEpoki(today) === null) return anchor;
  if (anchor >= today) return anchor;
  const krok = cycle === "month" ? 1 : 12;
  const [ra, ma] = anchor.split("-").map(Number);
  const [rt, mt] = today.split("-").map(Number);
  // Przybliżenie z różnicy miesięcy, potem dosunięcie do pierwszego terminu ≥ dziś
  let k = Math.max(1, Math.floor((rt * 12 + mt - (ra * 12 + ma)) / krok) - 1);
  while (addCycle(anchor, cycle, k) < today) k += 1;
  return addCycle(anchor, cycle, k);
}

// Wszystkie wystąpienia serii (k ≥ 0) w zakresie [from, to]; przed kotwicą nic
export function renewalDates(anchor: string, cycle: Cycle, from: string, to: string): string[] {
  if (dniOdEpoki(anchor) === null || anchor > to || from > to) return [];
  const krok = cycle === "month" ? 1 : 12;
  const [ra, ma] = anchor.split("-").map(Number);
  const [rf, mf] = from.split("-").map(Number);
  let k = anchor < from ? Math.max(0, Math.floor((rf * 12 + mf - (ra * 12 + ma)) / krok) - 1) : 0;
  const wynik: string[] = [];
  for (let d = addCycle(anchor, cycle, k); d <= to && k < 10_000; d = addCycle(anchor, cycle, ++k)) {
    if (d >= from) wynik.push(d);
  }
  return wynik;
}

// Cykl wiersza dla pola Data odnowienia: wartość kwoty z cycle_field_id, potem default_cycle tego pola,
// potem własny cycle. Odwołanie do pola, którego nie ma albo które nie jest Kwotą cykliczną, to brak odwołania
export function rowCycle(
  renewal: PageField,
  fields: PageField[],
  values: Record<string, unknown>,
): Cycle {
  const id = renewal.config.cycle_field_id;
  const kwota = id ? fields.find((f) => f.id === id && f.type === "recurring") : undefined;
  if (kwota) {
    const v = normalizeValue(kwota, values[kwota.id]);
    return isRecurringValue(v) ? v.cycle : (kwota.config.default_cycle ?? "month");
  }
  return renewal.config.cycle ?? "month";
}

// Czy wiersz jest aktywny dla pola Data odnowienia (active_field_id wskazuje Checkbox i wartość to true;
// brak odwołania albo odwołanie do pola innego typu to „zawsze aktywny”)
export function rowActive(
  renewal: PageField,
  fields: PageField[],
  values: Record<string, unknown>,
): boolean {
  const id = renewal.config.active_field_id;
  const pole = id ? fields.find((f) => f.id === id && f.type === "checkbox") : undefined;
  return pole ? values[pole.id] === true : true;
}

// Zwraca wartość poprawnego typu albo null; niczego nie zgaduje (checkbox tylko boolean)
export function normalizeValue(field: PageField, raw: unknown): CellValue {
  switch (field.type) {
    case "text":
    case "url": {
      if (typeof raw !== "string") return null;
      const t = raw.trim();
      return t === "" ? null : field.type === "url" ? t : raw;
    }
    case "number": {
      if (typeof raw === "number") return Number.isFinite(raw) ? raw : null;
      if (typeof raw === "string") return parsujLiczbe(raw);
      return null;
    }
    case "checkbox":
      return typeof raw === "boolean" ? raw : null;
    case "rating": {
      const n =
        typeof raw === "number" ? raw : typeof raw === "string" ? parsujLiczbe(raw) : null;
      return n !== null && Number.isInteger(n) && n >= 1 && n <= 5 ? n : null;
    }
    case "date":
    case "renewal":
      return typeof raw === "string" && dniOdEpoki(raw) !== null ? raw : null;
    case "recurring": {
      // Obiekt {amount, cycle} albo goła liczba / tekst („43,5”) z cyklem domyślnym pola
      let amount: number | null = null;
      let cycle: Cycle = field.config.default_cycle ?? "month";
      if (isRecurringValue(raw)) {
        amount = raw.amount;
        cycle = raw.cycle;
      } else if (typeof raw === "number") amount = Number.isFinite(raw) ? raw : null;
      else if (typeof raw === "string") amount = parsujLiczbe(raw);
      if (amount === null || amount < 0 || amount > 1_000_000_000) return null;
      // Nowy obiekt tylko z dwoma kluczami, kwota do 2 miejsc
      return { amount: Math.round(amount * 100) / 100, cycle };
    }
    case "secret":
      // Nowy obiekt tylko z czterema kluczami: nic dodatkowego (np. tekst jawny) nie trafia do bazy
      return isSecretValue(raw) ? { v: 1, g: raw.g, iv: raw.iv, ct: raw.ct } : null;
    case "select":
    case "status": {
      if (typeof raw !== "string") return null;
      const opcje = field.config.options ?? [];
      return opcje.some((o) => o.id === raw) ? raw : null;
    }
  }
}
