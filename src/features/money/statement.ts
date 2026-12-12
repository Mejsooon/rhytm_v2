// Wyciąg z banku (CSV): odczyt pliku, rozpoznanie kolumn, wiersze do importu i porównanie z zapisanymi
// transakcjami — czyste funkcje. Kwoty w groszach.
import type { IsoDate } from "@/components/controls/calendar-math";
import { parseCsv } from "@/features/pages/csv";
import { parseAmount, SYMBOLE, type Tx } from "./model";

export const MAX_WIERSZY = 2000;
// Jak w bazie (numeric(12,2)) i w schemas.ts
const MAKS = 999_999_999;

// Indeksy kolumn; -1 = nie ma takiej w pliku (tylko opis)
export type Columns = { date: number; description: number; amount: number };
export type Statement = { header: string[]; rows: string[][]; guess: Columns };
// amount ze znakiem
export type ImportRow = { date: IsoDate; description: string; amount: number; key: string };
// Teksty z pliku i powód pominięcia
export type SkippedRow = { date: string; description: string; amount: string; reason: string };
export type ImportState = "new" | "duplicate" | "renewal" | "transfer" | "similar" | "upcoming";
export type KnownTx = {
  kind: Tx["kind"];
  date: IsoDate;
  amount: number;
  description: string;
  accountId: string;
  toAccountId: string | null;
  renewal: boolean;
  importKey: string | null;
  categoryId: string | null;
  deleted: boolean;
};

// Banki zapisują pliki w UTF-8 albo w Windows-1250; tekst z Windows-1250 nie jest poprawnym UTF-8
export function decodeStatement(bytes: ArrayBuffer): string {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder("windows-1250").decode(bytes);
  }
}

// Nagłówek to pierwszy wiersz z co najmniej 3 polami, nazwą daty i nazwą kwoty; opis nad nim odpada.
// null = nie rozpoznano tabeli.
export function readStatement(text: string): Statement | null {
  const linie = text.split(/\r\n|\n|\r/);
  for (let i = 0; i < linie.length; i++) {
    // Separator liczy się z samego nagłówka, bo opis nad tabelą może mieć przecinki
    const nazwy = parseCsv(linie[i]).header.map((n) => n.trim().toLowerCase());
    if (nazwy.length < 3) continue;
    const pierwsza = (...wzory: RegExp[]) => wzory.map((w) => nazwy.findIndex((n) => w.test(n))).find((n) => n >= 0) ?? -1;
    const guess = {
      // Revolut: odrzucone i oczekujące płatności nie mają daty zakończenia, więc same odpadają
      date: pierwsza(/completed date|data (zrealizowania|zakończenia)/, /data (operacji|transakcji)/, /\b(data|date)\b/),
      description: pierwsza(/opis|description/, /tytuł/, /kontrahent|odbiorc/),
      // Saldo nigdy nie jest kwotą; kwota w walucie rachunku przed kwotą w walucie zakupu
      amount: pierwsza(/^(?!.*(saldo|balance)).*\bkwota\b.*rachunku/, /^(?!.*(saldo|balance)).*\b(kwota|amount)\b/),
    };
    if (guess.date < 0 || guess.amount < 0) continue;
    const { header, rows } = parseCsv(linie.slice(i).join("\n"));
    return { header, rows: rows.filter((w) => w.some((k) => k.trim() !== "")), guess };
  }
  return null;
}

// RRRR-MM-DD albo DD.MM.RRRR (także z - i /), z godziną lub bez; null = nie ma takiej daty albo sprzed 2000 roku
export function parseStatementDate(s: string): IsoDate | null {
  const t = s.trim().replace(/[ T]\d{1,2}:\d{2}.*$/, "");
  const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(t);
  const pl = /^(\d{1,2})[.\-/](\d{1,2})[.\-/](\d{4})$/.exec(t);
  if (!iso && !pl) return null;
  const data = iso ? t : `${pl?.[3]}-${pl?.[2].padStart(2, "0")}-${pl?.[1].padStart(2, "0")}`;
  const d = new Date(`${data}T00:00:00Z`);
  return data >= "2000-01-01" && !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === data ? data : null;
}

const bezSpacji = (opis: string) => opis.trim().replace(/\s+/g, " ");

// Opis do porównań: wielkość liter i odstępy się nie liczą
export const opisKey = (opis: string) => bezSpacji(opis).toLowerCase();
// Oryginalne dane z banku: po nich poznajemy powtórzenie, nawet gdy transakcja ma już inny opis
export const rowKey = (date: IsoDate, amount: number, description: string) => `${date}|${amount}|${opisKey(description)}`;

// „−1 234,56”, „-12,50 PLN”, „1.234,56”, „1,234.56”, „12,50-”, „(12,50)”, „12,50 WN”: kwota ze znakiem i dopisane waluty.
// null = nieczytelna: nieznany dopisek albo sprzeczne znaki
function odczytajKwote(tekst: string): { gr: number | null; waluty: string[] } {
  const m = /^(\D*?)(\d(?:[\d\s.,]*\d)?)(\D*)$/.exec(tekst);
  if (!m) return { gr: null, waluty: [] };
  const waluty: string[] = [];
  let [minus, plus, nieznane] = [false, false, m[1].includes("(") !== m[3].includes(")")];
  for (const [znak] of `${m[1]} ${m[3]}`.matchAll(/[+\-−–()]|[^\s+\-−–()]+/g)) {
    if (/^([\-−–()]|wn|dt)$/i.test(znak)) minus = true;
    else if (/^(\+|ma|cr)$/i.test(znak)) plus = true;
    else if (/^[a-z]{3}$/i.test(znak) || Object.values(SYMBOLE).includes(znak.toLowerCase())) waluty.push(znak);
    else nieznane = true;
  }
  // Z dwóch znaków pierwszy dzieli tysiące
  const cyfry = m[2].lastIndexOf(".") < m[2].lastIndexOf(",") ? m[2].replace(/\.(?=.*,)/g, "") : m[2].replace(/,(?=.*\.)/g, "");
  const gr = nieznane || (minus && plus) ? null : parseAmount(cyfry);
  return { gr: gr !== null && minus ? 0 - gr : gr, waluty };
}

// Wiersze pliku według wybranych kolumn; currency to symbol z profilu
export function toImportRows(s: Statement, kolumny: Columns, today: IsoDate, currency: string): { rows: ImportRow[]; skipped: SkippedRow[] } {
  // Waluta stoi zwykle zaraz za kwotą
  const waluty = s.header.flatMap((n, i) => (/^#?(waluta|currency)\b/i.test(n.trim()) ? [i] : []));
  const kolumnaWaluty = waluty.find((i) => i > kolumny.amount) ?? waluty[0] ?? -1;
  // Revolut: opłata osobno od kwoty i stan płatności. W plikach innych banków „Stan” znaczy co innego, np. saldo
  const kolumnaOplaty = s.header.findIndex((n) => /^(fee|opłata)$/i.test(n.trim()));
  const revolut = kolumnaOplaty >= 0 || s.header.some((n) => /^(started date|data rozpoczęcia)$/i.test(n.trim()));
  const kolumnaStanu = revolut ? s.header.findIndex((n) => /^(state|stan)$/i.test(n.trim())) : -1;

  const rows: ImportRow[] = [];
  const skipped: SkippedRow[] = [];
  for (const w of s.rows) {
    const [data, opis, kwota] = [kolumny.date, kolumny.description, kolumny.amount].map((i) => bezSpacji(w[i] ?? ""));
    const date = parseStatementDate(data);
    const { gr: zPliku, waluty: dopisane } = odczytajKwote(kwota);
    const tekstOplaty = bezSpacji(w[kolumnaOplaty] ?? "");
    const oplata = tekstOplaty === "" ? 0 : odczytajKwote(tekstOplaty).gr;
    const gr = zPliku === null || oplata === null ? null : zPliku - oplata;
    const obca = [(w[kolumnaWaluty] ?? "").trim(), ...dopisane].find((x) => x !== "" && (SYMBOLE[x.toUpperCase()] ?? x.toLowerCase()) !== currency);

    const reason =
      kolumnaStanu >= 0 && !/^(completed|zakończono|zrealizowana)$/i.test((w[kolumnaStanu] ?? "").trim()) ? "niezakończona"
      : data === "" ? "brak daty"
      : date === null ? "nieczytelna data"
      : date > today ? "data w przyszłości"
      : kwota === "" ? "brak kwoty"
      : zPliku !== null && oplata === null ? "nieczytelna opłata"
      : gr === null || Math.abs(gr) > MAKS ? "nieczytelna kwota"
      : gr === 0 ? "kwota 0"
      : obca !== undefined ? `inna waluta (${obca})`
      : null;
    if (reason !== null || date === null || gr === null) {
      skipped.push({ date: data, description: opis, amount: kwota, reason: reason ?? "" });
      continue;
    }
    // Opis transakcji ma do 200 znaków; ucięte w pół emoji odpada w całości
    const description = opis.slice(0, 200).replace(/[\uD800-\uDBFF]$/, "").trim() || "Bez opisu";
    rows.push({ date, description, amount: gr, key: rowKey(date, gr, description) });
  }
  return { rows, skipped };
}

// Stan każdego wiersza wyciągu konta accountId. Jeden znany wpis zużywa jeden wiersz, więc dwie takie same kawy
// z jednego dnia wchodzą obie. otherAccountId: konto odnowienia, gdy jest inne, albo drugie konto przelewu.
// similarTo: opis wpisu ręcznego, do którego wiersz jest podobny. upcoming: odnowienia, które dopiero się zapiszą,
// renewalDate: termin tego, którym jest wiersz. categoryId: kategoria ostatniego wydatku o tym samym opisie, null = „Inne” albo przychód.
export function matchRows(
  rows: ImportRow[],
  known: KnownTx[],
  accountId: string,
  upcoming: { date: IsoDate; amount: number }[] = [],
): { state: ImportState; otherAccountId?: string; similarTo?: string; renewalDate?: IsoDate; categoryId: string | null }[] {
  // Powtórzenia: z importu po danych z banku (także usunięte), ręczne po dacie, kwocie i opisie
  const zapisane = new Map<string, KnownTx[]>();
  const reczne = new Set<KnownTx>();
  const kategorie = new Map<string, { date: IsoDate; categoryId: string }>();
  for (const k of known) {
    const reczna = k.accountId === accountId && k.importKey === null && !k.renewal && !k.deleted && (k.kind === "expense" || k.kind === "income");
    if (k.importKey !== null ? k.accountId === accountId || k.toAccountId === accountId : reczna) {
      const key = k.importKey ?? rowKey(k.date, k.kind === "expense" ? -k.amount : k.amount, k.description);
      const wpisy = zapisane.get(key) ?? [];
      // Najpierw zużywa się wpis z importu, ręczny może jeszcze być podobny do innego wiersza
      if (reczna) wpisy.push(k);
      else wpisy.unshift(k);
      zapisane.set(key, wpisy);
      if (reczna) reczne.add(k);
    }
    if (k.kind === "expense" && k.categoryId !== null && !k.deleted) {
      // Opis wpisany ręcznie i opis z banku
      for (const opis of [opisKey(k.description), k.importKey?.split("|").slice(2).join("|")]) {
        if (opis !== undefined && k.date > (kategorie.get(opis)?.date ?? "")) kategorie.set(opis, { date: k.date, categoryId: k.categoryId });
      }
    }
  }
  const wynik: ReturnType<typeof matchRows> = rows.map((r) => {
    const wpis = zapisane.get(r.key)?.shift();
    if (wpis) reczne.delete(wpis);
    return {
      state: wpis ? "duplicate" : "new",
      categoryId: r.amount < 0 ? (kategorie.get(opisKey(r.description))?.categoryId ?? null) : null,
    };
  });

  // Ta sama kwota, do 3 dni, każdy wpis zużywa jeden, najbliższy wiersz. Najpierw odnowienia z dowolnego konta i przelewy
  // z tym kontem po dowolnej stronie, potem wpisy ręczne, na końcu odnowienia, których jeszcze nie ma
  const szukane: { date: IsoDate; kwota: number; grupa: number; wynik: Omit<(typeof wynik)[number], "categoryId"> }[] = [];
  for (const k of known) {
    if (k.deleted || !(k.kind === "transfer" || (k.kind === "expense" && k.renewal))) continue;
    const kwota = k.kind === "expense" || k.accountId === accountId ? -k.amount : k.toAccountId === accountId ? k.amount : null;
    // Przelew wczytany z wyciągu tego samego konta ma już swój wiersz
    if (kwota === null || (k.importKey !== null && Number(k.importKey.split("|")[1]) === kwota)) continue;
    const drugie = k.accountId === accountId ? k.toAccountId : k.accountId;
    szukane.push({ date: k.date, kwota, grupa: 0, wynik: { state: k.kind === "transfer" ? "transfer" : "renewal", ...(drugie !== null && { otherAccountId: drugie }) } });
  }
  for (const k of reczne) {
    szukane.push({ date: k.date, kwota: k.kind === "expense" ? -k.amount : k.amount, grupa: 1, wynik: { state: "similar", similarTo: k.description } });
  }
  for (const o of upcoming) szukane.push({ date: o.date, kwota: -o.amount, grupa: 2, wynik: { state: "upcoming", renewalDate: o.date } });

  const pary = szukane.flatMap((s) =>
    rows.flatMap((r, i) => {
      if (r.amount !== s.kwota || wynik[i].state !== "new") return [];
      const dni = Math.abs(Date.parse(r.date) - Date.parse(s.date)) / 86_400_000;
      return dni <= 3 ? [{ i, s, dni }] : [];
    }),
  );
  const zuzyte = new Set<(typeof szukane)[number]>();
  for (const { i, s } of pary.sort((a, b) => a.s.grupa - b.s.grupa || a.dni - b.dni)) {
    if (zuzyte.has(s) || wynik[i].state !== "new") continue;
    zuzyte.add(s);
    wynik[i] = { ...s.wynik, categoryId: wynik[i].categoryId };
  }
  return wynik;
}
