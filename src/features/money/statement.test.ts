import { describe, expect, it } from "vitest";

import { decodeStatement, matchRows, parseStatementDate, readStatement, rowKey, toImportRows, type ImportRow, type KnownTx } from "./statement";

const TODAY = "2026-11-17";
// Text in Windows-1250, as in ING and mBank files; other characters have the same code as in ASCII
const CP1250: Record<string, number> = { Ż: 0xaf, ż: 0xbf, Ł: 0xa3, ł: 0xb3, ó: 0xf3, ś: 0x9c, ź: 0x9f, ę: 0xea, ą: 0xb9 };
const cp1250 = (t: string) => Uint8Array.from(t, (c) => CP1250[c] ?? c.charCodeAt(0)).buffer;
const readText = (t: string) => {
  const s = readStatement(t);
  if (!s) throw new Error("nie rozpoznano tabeli");
  return toImportRows(s, s.guess, TODAY, "zł");
};
const row = (date: string, amount: number, description: string): ImportRow => ({ date, amount, description, key: rowKey(date, amount, description) });
const known = (o: Partial<KnownTx> = {}): KnownTx => ({
  kind: "expense", date: "2026-11-10", amount: 1200, description: "Kawa", accountId: "card", toAccountId: null,
  renewal: false, importKey: null, categoryId: "food", deleted: false, ...o,
});
const fromImport = (row: ImportRow, o: Partial<KnownTx> = {}) =>
  known({ kind: row.amount < 0 ? "expense" : "income", date: row.date, amount: Math.abs(row.amount), description: row.description, importKey: row.key, ...o });
const states = (rows: ImportRow[], known: KnownTx[], account = "card") => matchRows(rows, known, account).map((x) => x.state);

describe("reading the file", () => {
  it("Windows-1250: \"Żabka, Łódź\"", () => {
    const text = "Data;Opis;Kwota\n2026-11-05;Żabka, Łódź;-24,50";
    expect(decodeStatement(cp1250(text))).toBe(text);
    // UTF-8 with a BOM
    expect(decodeStatement(new TextEncoder().encode(`﻿${text}`).buffer as ArrayBuffer)).toBe(text);
  });

  it("−1 234,56 with a non-breaking space", () => {
    const { rows } = readText(
      "Data;Opis;Kwota\n" +
        ["−1\u00a0234,56", "-1\u202f234,56 PLN", "\"-1.234,56\"", "-1,234.56", "+900,00", "12.5 zł", "–3"].map((amount, i) => `0${i + 1}.11.2026;x;${amount}`).join("\n"),
    );
    expect(rows.map((r) => r.amount)).toEqual([-123456, -123456, -123456, -123456, 90000, 1250, -300]);
  });

  it("five lines of description above the table", () => {
    const { rows, skipped } = readText(
      [
        "mBank S.A. Bankowość Detaliczna;",
        "#Klient;",
        "Jan Testowy, ul. Długa 1, Łódź, Polska;",
        "#Za okres:;01.11.2026;17.11.2026;",
        "",
        "#Data operacji;#Opis operacji;#Rachunek;#Kategoria;#Kwota;",
        '2026-11-05;"ŻABKA Z1234   LODZ        ";"eKonto";"Zakupy";-24,50 PLN;;',
        "",
        ";;;;;",
      ].join("\r\n"),
    );
    expect(rows).toEqual([{ date: "2026-11-05", amount: -2450, description: "ŻABKA Z1234 LODZ", key: "2026-11-05|-2450|żabka z1234 lodz" }]);
    expect(skipped).toEqual([]);
  });

  it("the balance column is not taken for the amount", () => {
    const pko = readStatement('"Data operacji","Data waluty","Typ transakcji","Saldo po transakcji","Kwota","Waluta","Opis transakcji",""\n');
    expect(pko?.guess).toEqual({ date: 0, description: 6, amount: 4 });
    expect(readStatement("Data,Opis,Saldo po kwocie operacji\n2026-11-05,x,1")).toBeNull();
    expect(readStatement("Data,Opis,Saldo (kwota)\n2026-11-05,x,1")).toBeNull();
  });

  it("Revolut and ING: the right columns", () => {
    const revolut = "Type,Product,Started Date,Completed Date,Description,Amount,Fee,Currency,State,Balance\n";
    expect(readStatement(revolut)?.guess).toEqual({ date: 3, description: 4, amount: 5 });
    const ing = '"Data transakcji";"Data księgowania";"Dane kontrahenta";"Tytuł";"Nr rachunku";"Kwota transakcji (waluta rachunku)";"Waluta";"Kwota blokady/zwolnienie blokady";"Waluta";"Saldo po transakcji";"Waluta"';
    expect(readStatement(ing)?.guess).toEqual({ date: 0, description: 3, amount: 5 });
    // A declined payment has no completion date
    const { rows, skipped } = readText(`${revolut}Card Payment,Current,2026-11-04 10:00:00,2026-11-05 08:12:01,Lidl,-142.70,0.00,PLN,COMPLETED,10\nCard Payment,Current,2026-11-04 10:00:00,,Lidl,-142.70,0.00,PLN,REVERTED,`);
    expect(rows).toMatchObject([{ date: "2026-11-05", amount: -14270 }]);
    expect(skipped).toMatchObject([{ reason: "niezakończona" }]);
  });

  it("a trailing minus, parentheses and \"WN\" are an expense, \"MA\" and \"CR\" are income, any other note is unreadable", () => {
    const amounts = (values: string[]) => readText(`Data;Opis;Kwota;Waluta\n${values.map((x) => `05.11.2026;x;${x};PLN`).join("\n")}`);
    const { rows, skipped } = amounts(["12,50-", "12,50− PLN", "(12,50)", "(12,50) zł", "12,50 WN", "12,50 PLN DT", "-12,50 WN", "12,50 MA", "12,50 CR", "PLN 12,50", "$ 12,50", "12,50 EUR"]);
    expect(rows.map((r) => r.amount)).toEqual([-1250, -1250, -1250, -1250, -1250, -1250, -1250, 1250, 1250, 1250]);
    expect(skipped.map((s) => s.reason)).toEqual(["inna waluta ($)", "inna waluta (EUR)"]);
    expect(amounts(["12,50 XY", "(12,50", "12,50)", "-12,50 MA", "12,50 na 3"]).skipped.map((s) => s.reason)).toEqual(Array(5).fill("nieczytelna kwota"));
  });

  it("Revolut: the fee lowers the amount, and unfinished ones drop out", () => {
    const { rows, skipped } = readText(
      [
        "Rodzaj,Produkt,Data rozpoczęcia,Data zrealizowania,Opis,Kwota,Opłata,Waluta,Stan,Saldo",
        "x,x,2026-11-04 10:00:00,2026-11-05 10:00:00,Bankomat,-100.00,2.50,PLN,ZAKOŃCZONO,1",
        "x,x,2026-11-04 10:00:00,2026-11-05 10:00:00,Wpłata,50.00,1.00,PLN,Zrealizowana,1",
        "x,x,2026-11-04 10:00:00,2026-11-05 10:00:00,Plan,0.00,9.99,PLN,COMPLETED,1",
        "x,x,2026-11-04 10:00:00,2026-11-05 10:00:00,Bez opłaty,-3.00,,PLN,COMPLETED,1",
        "x,x,2026-11-04 10:00:00,2026-11-05 10:00:00,Hotel,-80.00,0.00,PLN,PENDING,1",
        "x,x,2026-11-04 10:00:00,2026-11-05 10:00:00,Dziwna,-80.00,abc,PLN,COMPLETED,1",
      ].join("\n"),
    );
    expect(rows.map((r) => r.key)).toEqual(["2026-11-05|-10250|bankomat", "2026-11-05|4900|wpłata", "2026-11-05|-999|plan", "2026-11-05|-300|bez opłaty"]);
    expect(skipped.map((s) => [s.description, s.reason])).toEqual([["Hotel", "niezakończona"], ["Dziwna", "nieczytelna opłata"]]);
  });

  it("the \"Stan\" column outside a Revolut file means nothing", () => {
    const { rows, skipped } = readText("Data,Opis,Kwota,Stan\n2026-11-05,Lidl,-10.00,zaksięgowana\n2026-11-06,Żabka,-5.00,");
    expect([rows.length, skipped]).toEqual([2, []]);
    // The start date alone is enough to recognize Revolut
    expect(readText("Started Date,Completed Date,Description,Amount,State\n2026-11-04,2026-11-05,Lidl,-10.00,PENDING").skipped).toMatchObject([{ reason: "niezakończona" }]);
  });

  it("a quote inside a description does not swallow the next rows", () => {
    expect(readText('Data;Opis;Kwota\n05.11.2026;Rura 5" sklep;-10\n06.11.2026;Lidl;-20').rows.map((r) => [r.description, r.amount])).toEqual([['Rura 5" sklep', -1000], ["Lidl", -2000]]);
  });

  it("a regular file without a statement table is not recognized", () => {
    expect(readStatement("")).toBeNull();
    expect(readStatement("Nazwa,Cena\nNetflix,43")).toBeNull();
  });

  it("skipped rows have a reason", () => {
    const { rows, skipped } = readText(
      ["Data,Opis,Kwota,Waluta", "2026-11-18,jutro,-1.00,PLN", "2026-02-30,luty,-1.00,PLN", "2026-11-05,kwota,abc def,PLN", "2026-11-05,euro,-1.00,EUR", "2026-11-05,zero,0.00,PLN", "2026-11-05,sklep,Biedronka 3312 Łódź,PLN", "2026-11-17,,-1.00,"].join("\n"),
    );
    expect(skipped.map((s) => [s.description, s.reason])).toEqual([
      ["jutro", "data w przyszłości"],
      ["luty", "nieczytelna data"],
      ["kwota", "nieczytelna kwota"],
      ["euro", "inna waluta (EUR)"],
      ["zero", "kwota 0"],
      // A wrongly chosen column does not give an amount from a shop number
      ["sklep", "nieczytelna kwota"],
    ]);
    expect(rows).toMatchObject([{ date: TODAY, amount: -100, description: "Bez opisu" }]);
  });

  it("a long description fits 200 characters without half an emoji", () => {
    const { rows } = readText(`Data,Opis,Kwota\n2026-11-05,${"a".repeat(199)}😀😀,-1.00`);
    expect(rows[0].description).toBe("a".repeat(199));
  });

  it("dates in all formats, also with a time", () => {
    for (const d of ["2026-11-05", "05.11.2026", "5-11-2026", "05/11/2026", "2026-11-05 10:11:12", " 05.11.2026 10:11"]) expect([d, parseStatementDate(d)]).toEqual([d, "2026-11-05"]);
    for (const d of ["", "31.02.2026", "2026-13-01", "05.11.26", "1999-12-31", "2026-11-051"]) expect([d, parseStatementDate(d)]).toEqual([d, null]);
  });
});

describe("duplicates", () => {
  const coffee = row("2026-11-10", -1200, "KAWIARNIA 12");

  it("two identical coffees both go in, and neither on a second import", () => {
    expect(states([coffee, coffee], [])).toEqual(["new", "new"]);
    expect(states([coffee, coffee], [fromImport(coffee), fromImport(coffee)])).toEqual(["duplicate", "duplicate"]);
    // One known entry uses up one row
    expect(states([coffee, coffee], [fromImport(coffee)]).sort()).toEqual(["duplicate", "new"]);
    // The same statement on another account means other payments
    expect(states([coffee], [fromImport(coffee)], "personal")).toEqual(["new"]);
  });

  it("a description changed after the import is still a duplicate", () => {
    expect(states([coffee], [fromImport(coffee, { description: "Kawa z Olą", date: "2026-11-08", amount: 600 })])).toEqual(["duplicate"]);
  });

  it("one deleted after the import does not return", () => {
    expect(states([coffee], [fromImport(coffee, { deleted: true })])).toEqual(["duplicate"]);
    // One added by hand and deleted does not block
    const manual = known({ description: "Kawiarnia 12" });
    expect(states([coffee], [manual])).toEqual(["duplicate"]);
    expect(states([coffee], [{ ...manual, deleted: true }])).toEqual(["new"]);
    expect(states([coffee], [{ ...manual, kind: "income", categoryId: null }])).toEqual(["new"]);
  });
});

describe("similar to manual ones", () => {
  const manual = known({ date: "2026-11-10", amount: 4310, description: "Biedronka" });
  const bank = (date: string, description = "JMP S.A. BIEDRONKA 3312") => row(date, -4310, description);

  it("the same amount and account within 3 days: similar, with the manual entry's description", () => {
    expect(matchRows([bank("2026-11-13")], [manual], "card")).toEqual([{ state: "similar", similarTo: "Biedronka", categoryId: null }]);
    const others: [ImportRow, Partial<KnownTx>, string?][] = [
      [bank("2026-11-14"), {}],
      [bank("2026-11-10"), {}, "personal"],
      [bank("2026-11-10"), { kind: "income" }],
      [bank("2026-11-10"), { amount: 4311 }],
      [bank("2026-11-10"), { deleted: true }],
      [bank("2026-11-10"), { kind: "correction", amount: -4310 }],
      // An imported entry already has its row in the bank
      [bank("2026-11-10"), { importKey: "2026-11-10|-4310|inny sklep" }],
    ];
    for (const [row, o, account] of others) expect([o, states([row], [{ ...manual, ...o }], account)]).toEqual([o, ["new"]]);
  });

  it("an entry uses up one nearest row, and an exact duplicate comes first", () => {
    expect(states([bank("2026-11-12"), bank("2026-11-11")], [manual])).toEqual(["new", "similar"]);
    expect(states([bank("2026-11-10"), bank("2026-11-11", "Biedronka"), bank("2026-11-10", "biedronka")], [manual])).toEqual(["new", "new", "duplicate"]);
    // A renewal before a manual entry
    expect(states([bank("2026-11-10")], [manual, { ...manual, renewal: true, date: "2026-11-12" }])).toEqual(["renewal"]);
  });
});

describe("upcoming renewals", () => {
  const netflix = { date: "2026-11-18", amount: 4300 };
  const renewalRow = (date: string, amount = -4300) => row(date, amount, "NETFLIX.COM");

  it("a row fetched before the due date will be saved as a renewal", () => {
    expect(matchRows([renewalRow("2026-11-16")], [], "card", [netflix])).toEqual([{ state: "upcoming", renewalDate: "2026-11-18", categoryId: null }]);
    expect(matchRows([renewalRow("2026-11-14"), renewalRow("2026-11-16", 4300), renewalRow("2026-11-16", -4301)], [], "card", [netflix]).map((x) => x.state)).toEqual(["new", "new", "new"]);
  });

  it("one renewal uses up the nearest row, an already saved row stays a duplicate", () => {
    expect(matchRows([renewalRow("2026-11-15"), renewalRow("2026-11-16")], [], "card", [netflix]).map((x) => x.state)).toEqual(["new", "upcoming"]);
    expect(matchRows([renewalRow("2026-11-16")], [fromImport(renewalRow("2026-11-16"))], "card", [netflix]).map((x) => x.state)).toEqual(["duplicate"]);
  });
});

describe("renewals, transfers and categories", () => {
  it("Netflix from another account a day later is a renewal", () => {
    const netflix = known({ date: "2026-11-18", amount: 4300, description: "Netflix", renewal: true, categoryId: "fixed" });
    const netflixRow = row("2026-11-19", -4300, "NETFLIX.COM");
    expect(matchRows([netflixRow], [netflix], "personal")).toEqual([{ state: "renewal", otherAccountId: "card", categoryId: null }]);
    expect(matchRows([netflixRow], [netflix], "card")[0]).not.toHaveProperty("otherAccountId");
    expect(states([row("2026-11-22", -4300, "x"), row("2026-11-18", 4300, "refund"), row("2026-11-18", -4301, "x")], [netflix])).toEqual(["new", "new", "new"]);
  });

  it("one renewal uses up one nearest row", () => {
    const renewal = known({ amount: 2999, renewal: true });
    expect(states([row("2026-11-12", -2999, "a"), row("2026-11-10", -2999, "b")], [renewal])).toEqual(["new", "renewal"]);
  });

  it("−300 with a saved transfer is a transfer", () => {
    const transfer = known({ kind: "transfer", amount: 30000, accountId: "personal", toAccountId: "savings", categoryId: null, description: "" });
    expect(matchRows([row("2026-11-12", -30000, "Na wakacje")], [transfer], "personal")).toEqual([{ state: "transfer", otherAccountId: "savings", categoryId: null }]);
    expect(matchRows([row("2026-11-09", 30000, "Na wakacje")], [transfer], "savings")).toMatchObject([{ state: "transfer", otherAccountId: "personal" }]);
    expect(states([row("2026-11-10", 30000, "x")], [transfer], "personal")).toEqual(["new"]);
  });

  it("a transfer imported from one account uses up the other's row, but not the next transfer of the same one", () => {
    const sent = row("2026-11-10", -30000, "Na wakacje");
    const transfer = fromImport(sent, { kind: "transfer", accountId: "personal", toAccountId: "savings", categoryId: null });
    expect(states([sent], [transfer], "personal")).toEqual(["duplicate"]);
    expect(states([row("2026-11-11", 30000, "Na wakacje")], [transfer], "savings")).toEqual(["transfer"]);
    expect(states([row("2026-11-12", -30000, "Drugi")], [transfer], "personal")).toEqual(["new"]);
  });

  it("the category of the latest transaction with the same description, also the bank's description", () => {
    const knownRows = [
      known({ date: "2026-10-01", description: "Lidl", categoryId: "food" }),
      known({ date: "2026-10-05", description: " LIDL ", categoryId: "misc" }),
      known({ date: "2026-10-09", description: "Lidl", categoryId: "fun", deleted: true }),
      fromImport(row("2026-09-01", -500, "ORLEN 77"), { description: "Paliwo", categoryId: "trans" }),
    ];
    const categories = matchRows(["Lidl", "Orlen  77", "Paliwo", "Nowy"].map((o) => row("2026-11-10", -777, o)), knownRows, "card").map((x) => x.categoryId);
    expect(categories).toEqual(["misc", "trans", "trans", null]);
    expect(matchRows([row("2026-11-10", 777, "Lidl")], knownRows, "card")[0].categoryId).toBeNull();
  });

  it("a trip refund (a negative expense) is the same entry as income on the statement", () => {
    const refund = known({ amount: -30000, description: "Casa Alfama, zwrot" });
    expect(states([row("2026-11-11", 30000, "BOOKING REFUND"), row("2026-11-11", -30000, "BOOKING")], [refund])).toEqual(["similar", "new"]);
  });
});
