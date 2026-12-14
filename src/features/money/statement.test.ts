import { describe, expect, it } from "vitest";

import { decodeStatement, matchRows, parseStatementDate, readStatement, rowKey, toImportRows, type ImportRow, type KnownTx } from "./statement";

const DZIS = "2026-11-17";
// Tekst w Windows-1250, jak w plikach ING i mBanku; reszta znaków ma ten sam kod co w ASCII
const CP1250: Record<string, number> = { Ż: 0xaf, ż: 0xbf, Ł: 0xa3, ł: 0xb3, ó: 0xf3, ś: 0x9c, ź: 0x9f, ę: 0xea, ą: 0xb9 };
const cp1250 = (t: string) => Uint8Array.from(t, (z) => CP1250[z] ?? z.charCodeAt(0)).buffer;
const odczytaj = (t: string) => {
  const s = readStatement(t);
  if (!s) throw new Error("nie rozpoznano tabeli");
  return toImportRows(s, s.guess, DZIS, "zł");
};
const wiersz = (date: string, amount: number, description: string): ImportRow => ({ date, amount, description, key: rowKey(date, amount, description) });
const znany = (o: Partial<KnownTx> = {}): KnownTx => ({
  kind: "expense", date: "2026-11-10", amount: 1200, description: "Kawa", accountId: "karta", toAccountId: null,
  renewal: false, importKey: null, categoryId: "food", deleted: false, ...o,
});
// Wpis po imporcie wiersza, z późniejszymi zmianami
const zImportu = (w: ImportRow, o: Partial<KnownTx> = {}) =>
  znany({ kind: w.amount < 0 ? "expense" : "income", date: w.date, amount: Math.abs(w.amount), description: w.description, importKey: w.key, ...o });
const stany = (w: ImportRow[], k: KnownTx[], konto = "karta") => matchRows(w, k, konto).map((x) => x.state);

describe("odczyt pliku", () => {
  it("Windows-1250: Żabka, Łódź", () => {
    const tekst = "Data;Opis;Kwota\n2026-11-05;Żabka, Łódź;-24,50";
    expect(decodeStatement(cp1250(tekst))).toBe(tekst);
    // UTF-8 z BOM
    expect(decodeStatement(new TextEncoder().encode(`﻿${tekst}`).buffer as ArrayBuffer)).toBe(tekst);
  });

  it("−1 234,56 z twardą spacją", () => {
    const { rows } = odczytaj(
      "Data;Opis;Kwota\n" +
        ["−1\u00a0234,56", "-1\u202f234,56 PLN", "\"-1.234,56\"", "-1,234.56", "+900,00", "12.5 zł", "–3"].map((k, i) => `0${i + 1}.11.2026;x;${k}`).join("\n"),
    );
    expect(rows.map((r) => r.amount)).toEqual([-123456, -123456, -123456, -123456, 90000, 1250, -300]);
  });

  it("pięć linii opisu nad tabelą", () => {
    const { rows, skipped } = odczytaj(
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

  it("kolumna salda nie jest brana za kwotę", () => {
    const pko = readStatement('"Data operacji","Data waluty","Typ transakcji","Saldo po transakcji","Kwota","Waluta","Opis transakcji",""\n');
    expect(pko?.guess).toEqual({ date: 0, description: 6, amount: 4 });
    expect(readStatement("Data,Opis,Saldo po kwocie operacji\n2026-11-05,x,1")).toBeNull();
    expect(readStatement("Data,Opis,Saldo (kwota)\n2026-11-05,x,1")).toBeNull();
  });

  it("Revolut i ING: właściwe kolumny", () => {
    const revolut = "Type,Product,Started Date,Completed Date,Description,Amount,Fee,Currency,State,Balance\n";
    expect(readStatement(revolut)?.guess).toEqual({ date: 3, description: 4, amount: 5 });
    const ing = '"Data transakcji";"Data księgowania";"Dane kontrahenta";"Tytuł";"Nr rachunku";"Kwota transakcji (waluta rachunku)";"Waluta";"Kwota blokady/zwolnienie blokady";"Waluta";"Saldo po transakcji";"Waluta"';
    expect(readStatement(ing)?.guess).toEqual({ date: 0, description: 3, amount: 5 });
    // Odrzucona płatność nie ma daty zakończenia
    const { rows, skipped } = odczytaj(`${revolut}Card Payment,Current,2026-11-04 10:00:00,2026-11-05 08:12:01,Lidl,-142.70,0.00,PLN,COMPLETED,10\nCard Payment,Current,2026-11-04 10:00:00,,Lidl,-142.70,0.00,PLN,REVERTED,`);
    expect(rows).toMatchObject([{ date: "2026-11-05", amount: -14270 }]);
    expect(skipped).toMatchObject([{ reason: "niezakończona" }]);
  });

  it("minus na końcu, nawias i WN to wydatek, MA i CR to wpływ, inny dopisek jest nieczytelny", () => {
    const kwoty = (k: string[]) => odczytaj(`Data;Opis;Kwota;Waluta\n${k.map((x) => `05.11.2026;x;${x};PLN`).join("\n")}`);
    const { rows, skipped } = kwoty(["12,50-", "12,50− PLN", "(12,50)", "(12,50) zł", "12,50 WN", "12,50 PLN DT", "-12,50 WN", "12,50 MA", "12,50 CR", "PLN 12,50", "$ 12,50", "12,50 EUR"]);
    expect(rows.map((r) => r.amount)).toEqual([-1250, -1250, -1250, -1250, -1250, -1250, -1250, 1250, 1250, 1250]);
    expect(skipped.map((s) => s.reason)).toEqual(["inna waluta ($)", "inna waluta (EUR)"]);
    expect(kwoty(["12,50 XY", "(12,50", "12,50)", "-12,50 MA", "12,50 na 3"]).skipped.map((s) => s.reason)).toEqual(Array(5).fill("nieczytelna kwota"));
  });

  it("Revolut: opłata zmniejsza kwotę, a niezakończone odpadają", () => {
    const { rows, skipped } = odczytaj(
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

  it("kolumna „Stan” poza plikiem Revoluta nic nie znaczy", () => {
    const { rows, skipped } = odczytaj("Data,Opis,Kwota,Stan\n2026-11-05,Lidl,-10.00,zaksięgowana\n2026-11-06,Żabka,-5.00,");
    expect([rows.length, skipped]).toEqual([2, []]);
    // Sama data rozpoczęcia wystarcza, żeby poznać Revoluta
    expect(odczytaj("Started Date,Completed Date,Description,Amount,State\n2026-11-04,2026-11-05,Lidl,-10.00,PENDING").skipped).toMatchObject([{ reason: "niezakończona" }]);
  });

  it("cudzysłów w środku opisu nie połyka następnych wierszy", () => {
    expect(odczytaj('Data;Opis;Kwota\n05.11.2026;Rura 5" sklep;-10\n06.11.2026;Lidl;-20').rows.map((r) => [r.description, r.amount])).toEqual([['Rura 5" sklep', -1000], ["Lidl", -2000]]);
  });

  it("zwykły plik bez tabeli wyciągu nie jest rozpoznany", () => {
    expect(readStatement("")).toBeNull();
    expect(readStatement("Nazwa,Cena\nNetflix,43")).toBeNull();
  });

  it("pominięte wiersze mają powód", () => {
    const { rows, skipped } = odczytaj(
      ["Data,Opis,Kwota,Waluta", "2026-11-18,jutro,-1.00,PLN", "2026-02-30,luty,-1.00,PLN", "2026-11-05,kwota,abc def,PLN", "2026-11-05,euro,-1.00,EUR", "2026-11-05,zero,0.00,PLN", "2026-11-05,sklep,Biedronka 3312 Łódź,PLN", "2026-11-17,,-1.00,"].join("\n"),
    );
    expect(skipped.map((s) => [s.description, s.reason])).toEqual([
      ["jutro", "data w przyszłości"],
      ["luty", "nieczytelna data"],
      ["kwota", "nieczytelna kwota"],
      ["euro", "inna waluta (EUR)"],
      ["zero", "kwota 0"],
      // Źle wybrana kolumna nie daje kwoty z numeru sklepu
      ["sklep", "nieczytelna kwota"],
    ]);
    expect(rows).toMatchObject([{ date: DZIS, amount: -100, description: "Bez opisu" }]);
  });

  it("długi opis mieści się w 200 znakach bez połowy emoji", () => {
    const { rows } = odczytaj(`Data,Opis,Kwota\n2026-11-05,${"a".repeat(199)}😀😀,-1.00`);
    expect(rows[0].description).toBe("a".repeat(199));
  });

  it("daty we wszystkich zapisach, także z godziną", () => {
    for (const d of ["2026-11-05", "05.11.2026", "5-11-2026", "05/11/2026", "2026-11-05 10:11:12", " 05.11.2026 10:11"]) expect([d, parseStatementDate(d)]).toEqual([d, "2026-11-05"]);
    for (const d of ["", "31.02.2026", "2026-13-01", "05.11.26", "1999-12-31", "2026-11-051"]) expect([d, parseStatementDate(d)]).toEqual([d, null]);
  });
});

describe("powtórzenia", () => {
  const kawa = wiersz("2026-11-10", -1200, "KAWIARNIA 12");

  it("dwie takie same kawy wchodzą obie, a przy drugim imporcie żadna", () => {
    expect(stany([kawa, kawa], [])).toEqual(["new", "new"]);
    expect(stany([kawa, kawa], [zImportu(kawa), zImportu(kawa)])).toEqual(["duplicate", "duplicate"]);
    // Jeden znany wpis zużywa jeden wiersz
    expect(stany([kawa, kawa], [zImportu(kawa)]).sort()).toEqual(["duplicate", "new"]);
    // Ten sam wyciąg na innym koncie to inne płatności
    expect(stany([kawa], [zImportu(kawa)], "osobiste")).toEqual(["new"]);
  });

  it("zmieniony opis po imporcie dalej jest powtórzeniem", () => {
    expect(stany([kawa], [zImportu(kawa, { description: "Kawa z Olą", date: "2026-11-08", amount: 600 })])).toEqual(["duplicate"]);
  });

  it("usunięta po imporcie nie wraca", () => {
    expect(stany([kawa], [zImportu(kawa, { deleted: true })])).toEqual(["duplicate"]);
    // Ręcznie dodana i usunięta nie blokuje
    const reczna = znany({ description: "Kawiarnia 12" });
    expect(stany([kawa], [reczna])).toEqual(["duplicate"]);
    expect(stany([kawa], [{ ...reczna, deleted: true }])).toEqual(["new"]);
    expect(stany([kawa], [{ ...reczna, kind: "income", categoryId: null }])).toEqual(["new"]);
  });
});

describe("podobne do ręcznych", () => {
  const reczna = znany({ date: "2026-11-10", amount: 4310, description: "Biedronka" });
  const bank = (date: string, opis = "JMP S.A. BIEDRONKA 3312") => wiersz(date, -4310, opis);

  it("ta sama kwota i konto do 3 dni: podobna, z opisem ręcznego wpisu", () => {
    expect(matchRows([bank("2026-11-13")], [reczna], "karta")).toEqual([{ state: "similar", similarTo: "Biedronka", categoryId: null }]);
    const inne: [ImportRow, Partial<KnownTx>, string?][] = [
      [bank("2026-11-14"), {}],
      [bank("2026-11-10"), {}, "osobiste"],
      [bank("2026-11-10"), { kind: "income" }],
      [bank("2026-11-10"), { amount: 4311 }],
      [bank("2026-11-10"), { deleted: true }],
      [bank("2026-11-10"), { kind: "correction", amount: -4310 }],
      // Wpis z importu ma już swój wiersz w banku
      [bank("2026-11-10"), { importKey: "2026-11-10|-4310|inny sklep" }],
    ];
    for (const [w, o, konto] of inne) expect([o, stany([w], [{ ...reczna, ...o }], konto)]).toEqual([o, ["new"]]);
  });

  it("wpis zużywa jeden, najbliższy wiersz, a dokładne powtórzenie ma pierwszeństwo", () => {
    expect(stany([bank("2026-11-12"), bank("2026-11-11")], [reczna])).toEqual(["new", "similar"]);
    expect(stany([bank("2026-11-10"), bank("2026-11-11", "Biedronka"), bank("2026-11-10", "biedronka")], [reczna])).toEqual(["new", "new", "duplicate"]);
    // Odnowienie przed ręcznym wpisem
    expect(stany([bank("2026-11-10")], [reczna, { ...reczna, renewal: true, date: "2026-11-12" }])).toEqual(["renewal"]);
  });
});

describe("nadchodzące odnowienia", () => {
  const netflix = { date: "2026-11-18", amount: 4300 };
  const w = (date: string, amount = -4300) => wiersz(date, amount, "NETFLIX.COM");

  it("wiersz pobrany przed terminem zapisze się jako odnowienie", () => {
    expect(matchRows([w("2026-11-16")], [], "karta", [netflix])).toEqual([{ state: "upcoming", renewalDate: "2026-11-18", categoryId: null }]);
    expect(matchRows([w("2026-11-14"), w("2026-11-16", 4300), w("2026-11-16", -4301)], [], "karta", [netflix]).map((x) => x.state)).toEqual(["new", "new", "new"]);
  });

  it("jedno odnowienie zużywa najbliższy wiersz, już zapisany wiersz zostaje powtórzeniem", () => {
    expect(matchRows([w("2026-11-15"), w("2026-11-16")], [], "karta", [netflix]).map((x) => x.state)).toEqual(["new", "upcoming"]);
    expect(matchRows([w("2026-11-16")], [zImportu(w("2026-11-16"))], "karta", [netflix]).map((x) => x.state)).toEqual(["duplicate"]);
  });
});

describe("odnowienia, przelewy i kategorie", () => {
  it("Netflix z innego konta dzień później to odnowienie", () => {
    const netflix = znany({ date: "2026-11-18", amount: 4300, description: "Netflix", renewal: true, categoryId: "fixed" });
    const w = wiersz("2026-11-19", -4300, "NETFLIX.COM");
    expect(matchRows([w], [netflix], "osobiste")).toEqual([{ state: "renewal", otherAccountId: "karta", categoryId: null }]);
    expect(matchRows([w], [netflix], "karta")[0]).not.toHaveProperty("otherAccountId");
    expect(stany([wiersz("2026-11-22", -4300, "x"), wiersz("2026-11-18", 4300, "zwrot"), wiersz("2026-11-18", -4301, "x")], [netflix])).toEqual(["new", "new", "new"]);
  });

  it("jedno odnowienie zużywa jeden, najbliższy wiersz", () => {
    const odnowienie = znany({ amount: 2999, renewal: true });
    expect(stany([wiersz("2026-11-12", -2999, "a"), wiersz("2026-11-10", -2999, "b")], [odnowienie])).toEqual(["new", "renewal"]);
  });

  it("−300 przy zapisanym przelewie to przelew", () => {
    const przelew = znany({ kind: "transfer", amount: 30000, accountId: "osobiste", toAccountId: "oszczednosci", categoryId: null, description: "" });
    expect(matchRows([wiersz("2026-11-12", -30000, "Na wakacje")], [przelew], "osobiste")).toEqual([{ state: "transfer", otherAccountId: "oszczednosci", categoryId: null }]);
    expect(matchRows([wiersz("2026-11-09", 30000, "Na wakacje")], [przelew], "oszczednosci")).toMatchObject([{ state: "transfer", otherAccountId: "osobiste" }]);
    expect(stany([wiersz("2026-11-10", 30000, "x")], [przelew], "osobiste")).toEqual(["new"]);
  });

  it("przelew zaimportowany z jednego konta zużywa wiersz drugiego, ale nie następny przelew tego samego", () => {
    const wyslany = wiersz("2026-11-10", -30000, "Na wakacje");
    const przelew = zImportu(wyslany, { kind: "transfer", accountId: "osobiste", toAccountId: "oszczednosci", categoryId: null });
    expect(stany([wyslany], [przelew], "osobiste")).toEqual(["duplicate"]);
    expect(stany([wiersz("2026-11-11", 30000, "Na wakacje")], [przelew], "oszczednosci")).toEqual(["transfer"]);
    expect(stany([wiersz("2026-11-12", -30000, "Drugi")], [przelew], "osobiste")).toEqual(["new"]);
  });

  it("kategoria z ostatniej transakcji o tym samym opisie, także z opisu banku", () => {
    const znane = [
      znany({ date: "2026-10-01", description: "Lidl", categoryId: "food" }),
      znany({ date: "2026-10-05", description: " LIDL ", categoryId: "misc" }),
      znany({ date: "2026-10-09", description: "Lidl", categoryId: "fun", deleted: true }),
      zImportu(wiersz("2026-09-01", -500, "ORLEN 77"), { description: "Paliwo", categoryId: "trans" }),
    ];
    const kategorie = matchRows(["Lidl", "Orlen  77", "Paliwo", "Nowy"].map((o) => wiersz("2026-11-10", -777, o)), znane, "karta").map((x) => x.categoryId);
    expect(kategorie).toEqual(["misc", "trans", "trans", null]);
    expect(matchRows([wiersz("2026-11-10", 777, "Lidl")], znane, "karta")[0].categoryId).toBeNull();
  });

  it("zwrot z wyjazdu (ujemny wydatek) to ten sam wpis co wpływ na wyciągu", () => {
    const zwrot = znany({ amount: -30000, description: "Casa Alfama, zwrot" });
    expect(stany([wiersz("2026-11-11", 30000, "BOOKING REFUND"), wiersz("2026-11-11", -30000, "BOOKING")], [zwrot])).toEqual(["similar", "new"]);
  });
});
