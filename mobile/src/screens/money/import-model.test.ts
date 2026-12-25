import type { ImportRow, KnownTx } from "@/features/money/statement";
import { FIELDS } from "@/features/money/test-data";
import type { PhoneMoney } from "@/features/phone/contract";

import { chosenRows, loadStatement, loadSubsFile, mapColumn, preview, readRows, readSubs, rowText, sampleOf, SKIP, skippedRowText, type StatementDraft, statementDraft, SUBS_DRAFT, summary, targetOptions } from "./import-model";
import { money } from "./sample-money";

const bytes = (text: string | number[]) => (typeof text === "string" ? new TextEncoder().encode(text) : new Uint8Array(text)).buffer as ArrayBuffer;
const file = (text: string | number[], size?: number) => ({ name: "plik.csv", size: size ?? text.length, read: async () => bytes(text) });
const HEADER = "Typ,Data zrealizowania,Opis,Kwota,Waluta,Stan\n";
const statement = async (lines: string, over: Partial<StatementDraft> = {}) => {
  const draft = { ...statementDraft(money), ...(await loadStatement(file(HEADER + lines))), ...over };
  return { draft, read: readRows(draft, money.currency) };
};
const plain = (text: string) => text.replace(/\u00a0/g, " ");

describe("a bank statement", () => {
  it("says why a file cannot be read and stays on the first step", async () => {
    expect(await loadStatement(file("a", 2_000_000))).toEqual({ error: "Plik jest większy niż 1 MB." });
    expect((await loadStatement(file("cokolwiek"))).error).toMatch(/^Potrzebny jest wiersz nagłówka/);
    expect(await loadStatement(file(HEADER))).toEqual({ error: "W pliku nie ma żadnych transakcji." });
  });

  it("reads the letters of a file saved in Windows-1250", async () => {
    // "Żabka" with 0xAF
    const { read } = await (async () => {
      const text = [...new TextEncoder().encode("Data,Opis,Kwota\n13.11.2026,"), 0xaf, ...new TextEncoder().encode("abka,-12.60\n")];
      const draft = { ...statementDraft(money), ...(await loadStatement(file(text))) };
      return { read: readRows(draft, money.currency) };
    })();
    expect(read.rows[0].description).toBe("Żabka");
  });

  it("shows the raw cells when the chosen columns do not fit", async () => {
    const { draft } = await statement("Karta,17.11.2026,Lidl,-10.00,PLN,Zakończono\n");
    const wrong = { ...draft, columns: { ...draft.columns, amount: 5 } };
    const read = readRows(wrong, money.currency);
    expect(read.rows).toEqual([]);
    expect(sampleOf(read, draft.file!.statement, wrong.columns)).toEqual([{ title: "Lidl", date: "17.11.2026", amount: "Zakończono" }]);
  });

  it("leaves out what is already saved and says why", async () => {
    const { draft, read } = await statement("Karta,17.11.2026,Netflix,-43.00,PLN,Zakończono\nKarta,16.11.2026,Cinema City,-38.00,PLN,Zakończono\nKarta,13.11.2026,Lidl,-12.60,PLN,Zakończono\n");
    const known: KnownTx[] = [{ kind: "expense", date: "2026-11-16", amount: 3800, description: "Kino, Diuna", accountId: "card", toAccountId: null, renewal: false, importKey: null, categoryId: "fun", deleted: false }];
    const { matches, picks } = preview(read.rows, known, draft, money);
    expect(picks.map(({ isOn }) => isOn)).toEqual([false, false, true]);
    expect(read.rows.map((row, i) => rowText(row, matches[i], money, draft.today).reason)).toEqual(["zapisze się jako odnowienie 18.11", "podobna do wpisu „Kino, Diuna”", null]);
  });

  it("counts the balance only from rows after the day it starts from", async () => {
    const { draft, read } = await statement("Karta,16.11.2026,Lidl,-10.00,PLN,Zakończono\nKarta,30.08.2026,Lidl,-10.00,PLN,Zakończono\n");
    const { on, lines } = summary(read.rows, { ...draft, ...preview(read.rows, [], draft, money) }, money);
    expect(on).toBe(2);
    expect(lines.map(({ value }) => plain(value))).toEqual(["2 z 2", "−20,00 zł", "313,65 zł"]);
  });

  it("writes the amount of a left out row with its own currency", async () => {
    const { draft, read } = await statement("Karta,11.11.2026,Hotel,-1250.00,CZK,Zakończono\nKarta,11.11.2026,Kawa,abc,PLN,Zakończono\n");
    expect(read.skipped.map((row) => plain(skippedRowText(row, draft.today, money.currency).value))).toEqual(["−1 250,00 CZK", "abc"]);
  });

  it("sends a category, a second account or the other income", () => {
    const row = (amount: number): ImportRow => ({ date: "2026-11-13", description: "x", amount, key: "k" });
    const rows = chosenRows([row(-1), row(-1), row(1), row(1)], [{ isOn: true, target: "cat:food" }, { isOn: false, target: "cat:food" }, { isOn: true, target: "account:own" }, { isOn: true, target: "other" }]);
    expect(rows.map(({ categoryId, transferAccountId, incomeOther }) => [categoryId, transferAccountId, incomeOther])).toEqual([["food", null, false], [null, "own", false], [null, null, true]]);
    expect(targetOptions(true, "card", money).map(({ label }) => label)).toEqual(["Przychód", "Inne", "Przelew ← Konto osobiste", "Przelew ← Oszczędności"]);
  });
});

describe("subscriptions from a file", () => {
  const data = { ...money, subs: { ...money.subs, fields: FIELDS } } as PhoneMoney;
  const TEXT = "Nazwa,Kwota cykliczna,Data odnowienia,Kategoria,Aktywna,Karta\nNETFLIX ,\"43,00 zł / mies.\",18.11.2026,Rozrywka,tak,Revolut\nFigma,\"65,00 zł / mies.\",06.12.2026,Grafika,tak,mBank\n";
  const load = async () => ({ ...SUBS_DRAFT, ...(await loadSubsFile(file(TEXT), data)) });

  it("skips the ones already there and can add them again", async () => {
    const draft = await load();
    const read = readSubs(draft, data, () => "new");
    expect(read).toMatchObject({ skipped: 1, note: "już są: 1", unused: ["Karta"] });
    expect(read.toSave).toEqual([{ n: "Figma", p: { amount: 65, cycle: "month" }, r: "2026-12-06", k: "new", a: true }]);
    expect(read.newOptions.k).toMatchObject([{ id: "new", label: "Grafika" }]);
    expect(readSubs({ ...draft, skipsKnown: false }, data, () => "new").toSave).toHaveLength(2);
  });

  it("moves a field to another column and skips nothing without names", async () => {
    const draft = await load();
    const mapping = mapColumn(draft.mapping, 5, "n");
    expect(mapping[0].target).toEqual({ kind: "skip" });
    expect(mapping[5].target).toEqual({ kind: "field", field_id: "n" });
    const read = readSubs({ ...draft, mapping: mapColumn(draft.mapping, 0, SKIP) }, data, () => "new");
    expect(read).toMatchObject({ hasName: false, skipped: 0 });
  });
});
