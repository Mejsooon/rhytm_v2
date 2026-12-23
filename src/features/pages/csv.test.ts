import { describe, expect, it } from "vitest";
import { csvToValues, parseCsv, suggestMapping, toCsv, type CsvMapping } from "./csv";
import type { PageField } from "./fields";
import type { TableRow } from "./table-model";

const field = (id: string, name: string, type: PageField["type"], config: PageField["config"] = {}): PageField => ({
  id,
  name,
  type,
  config,
  position: 0,
  isTitle: false,
});
const row = (id: string, values: Record<string, unknown>): TableRow => ({
  id,
  values,
  position: 0,
  deletedAt: null,
});

const OPTIONS = [
  { id: "o1", label: "Czytam", color: "#0070f3" },
  { id: "o2", label: "Przeczytana", color: "#15803d" },
];

describe("toCsv", () => {
  const fields = [
    field("t", "Tytuł", "text"),
    field("h", "Hasło", "secret"),
    field("s", "Status", "status", { options: OPTIONS }),
    field("d", "Data", "date"),
    field("n", "Cena", "number"),
    field("k", "Kwota", "recurring"),
    field("c", "Zrobione", "checkbox"),
  ];

  it("starts with a BOM, skips secret fields and has field names in the header", () => {
    const csv = toCsv(fields, [row("r1", { t: "Dune", h: { v: 1, g: 1, iv: "a", ct: "b" } })]);
    expect(csv.startsWith("﻿")).toBe(true);
    const [header] = csv.slice(1).split("\r\n");
    expect(header).toBe("Tytuł,Status,Data,Cena,Kwota,Zrobione");
    expect(csv).not.toContain("Hasło");
    expect(csv).not.toContain("ct");
  });

  it("a field with a comma and a quote is quoted with a doubled \\\"", () => {
    const csv = toCsv([field("t", "Tytuł", "text")], [row("r1", { t: 'a, "b"' })]);
    expect(csv.slice(1).split("\r\n")[1]).toBe('"a, ""b"""');
  });

  it("values: option label, date YYYY-MM-DD, number with a dot, recurring amount as text, checkbox yes/no", () => {
    const csv = toCsv(fields, [
      row("r1", {
        t: "A",
        s: "o1",
        d: "2026-11-21",
        n: 43.5,
        k: { amount: 43, cycle: "month" },
        c: true,
      }),
      row("r2", { t: "B", k: { amount: 120, cycle: "year" }, c: false }),
    ]);
    const lines = csv.slice(1).split("\r\n");
    expect(lines[1]).toBe("A,Czytam,2026-11-21,43.5,43.00 / mies.,tak");
    expect(lines[2]).toBe("B,,,,120.00 / rok,nie");
  });
});

describe("toCsv and csvToValues: formulas", () => {
  const fields = [
    field("t", "=Tytuł", "text"),
    field("u", "Link", "url"),
    field("s", "Status", "status", { options: [{ id: "o1", label: "+plus", color: "#000" }] }),
    field("n", "Cena", "number"),
  ];
  it("prefixes with ' any text, link, option label and header starting with = + - @; numbers unchanged", () => {
    const csv = toCsv(fields, [row("r1", { t: "=SUM(A1)", u: "@x", s: "o1", n: -5 }), row("r2", { t: "-1+2" })]);
    const lines = csv.slice(1).split("\r\n");
    expect(lines[0]).toBe("'=Tytuł,Link,Status,Cena");
    expect(lines[1]).toBe("'=SUM(A1),'@x,'+plus,-5");
    expect(lines[2]).toBe("'-1+2,,,");
  });
  it("import strips one ' before a formula character; other apostrophes stay; round trip", () => {
    const csv = toCsv(fields, [row("r1", { t: "=SUM(A1)", u: "@x", s: "o1" })]);
    const p = parseCsv(csv);
    const m = suggestMapping(p.header, fields);
    expect(m[0].target).toEqual({ kind: "field", field_id: "t" });
    const result = csvToValues(p.rows, m, fields);
    expect(result.rows[0]).toEqual({ t: "=SUM(A1)", u: "@x", s: "o1", n: null });
    const quoted = csvToValues([["'tekst", "''=x"]], [
      { column: 0, target: { kind: "field", field_id: "t" } },
      { column: 1, target: { kind: "field", field_id: "u" } },
    ], fields);
    expect(quoted.rows[0]).toEqual({ t: "'tekst", u: "'=x" });
  });
});

it("no cell starts with a formula, also when Excel splits the file at ; tabs and line breaks", () => {
  const fields = [field("t", "Tytuł", "text")];
  const values = ["a;=1+1", "a\n=1+1", "a\t@x", ";;-1", "'=x;'=y", "zwykły; tekst"];
  const csv = toCsv(fields, values.map((t, i) => row(`r${i}`, { t })));
  for (const cell of csv.slice(1).split(/[,;\t\r\n"]+/)) expect(cell).not.toMatch(/^[=+\-@]/);
  const p = parseCsv(csv);
  const back = csvToValues(p.rows, suggestMapping(p.header, fields), fields);
  expect(back.rows.map((r) => r.t)).toEqual(values);
});

describe("parseCsv", () => {
  it("a quote opens a field only at its start", () => {
    expect(parseCsv('a;b\nRura 5" sklep;-10\n"x;""y""";2\n')).toEqual({ header: ["a", "b"], rows: [['Rura 5" sklep', "-10"], ['x;"y"', "2"]] });
    // Also when the separator is chosen from the first line
    expect(parseCsv('Rura 5";b;c\n1,5;2;3')).toEqual({ header: ['Rura 5"', "b", "c"], rows: [["1,5", "2", "3"]] });
    expect(parseCsv('"a;b;""c""",d\n1,2').header).toEqual(['a;b;"c"', "d"]);
  });

  it("spaces before a quote break neither the field nor the separator choice", () => {
    expect(parseCsv('Nazwa,"Opis",Cena\nNetflix, "film, seriale", 43')).toEqual({ header: ["Nazwa", "Opis", "Cena"], rows: [["Netflix", "film, seriale", " 43"]] });
    expect(parseCsv('Data, "a;b;c;d",Kwota\n1,2,3').header).toEqual(["Data", "a;b;c;d", "Kwota"]);
  });

  it("recognizes ; from Excel", () => {
    expect(parseCsv("a;b\r\n1;2\r\n")).toEqual({ header: ["a", "b"], rows: [["1", "2"]] });
  });
  it("strips the BOM and handles CRLF and LF", () => {
    expect(parseCsv("﻿a,b\n1,2\r\n3,4")).toEqual({
      header: ["a", "b"],
      rows: [
        ["1", "2"],
        ["3", "4"],
      ],
    });
  });
  it("a quoted field may contain a new line, a comma and a doubled quote", () => {
    const result = parseCsv('a,b\n"x\ny","z, ""q"""\n');
    expect(result.rows).toEqual([["x\ny", 'z, "q"']]);
  });
  it("skips empty trailing rows", () => {
    expect(parseCsv("a,b\n1,2\n\n\n").rows).toEqual([["1", "2"]]);
    expect(parseCsv("a,b\n1,2\n,\n").rows).toEqual([["1", "2"]]);
  });
  it("empty text gives an empty header", () => {
    expect(parseCsv("")).toEqual({ header: [], rows: [] });
  });
});

describe("suggestMapping", () => {
  const fields = [field("t", "Tytuł", "text"), field("h", "Hasło", "secret"), field("d", "Data", "date")];
  it("matches by name ignoring case, the rest becomes a new text field, secret is never a target", () => {
    expect(suggestMapping(["tytuł", "Hasło", "Uwagi", "DATA"], fields)).toEqual([
      { column: 0, target: { kind: "field", field_id: "t" } },
      { column: 1, target: { kind: "new", name: "Hasło", type: "text" } },
      { column: 2, target: { kind: "new", name: "Uwagi", type: "text" } },
      { column: 3, target: { kind: "field", field_id: "d" } },
    ]);
  });
});

describe("csvToValues", () => {
  const fields = [
    field("t", "Tytuł", "text"),
    field("n", "Cena", "number"),
    field("d", "Data", "date"),
    field("s", "Status", "status", { options: OPTIONS }),
    field("h", "Hasło", "secret"),
    field("k", "Kwota", "recurring"),
    field("c", "Zrobione", "checkbox"),
  ];
  const mapping = (...ids: string[]): CsvMapping =>
    ids.map((id, i) => ({ column: i, target: { kind: "field", field_id: id } }));

  it("numbers: 43,50 / 43.50 / 1 234,50", () => {
    const result = csvToValues([["43,50"], ["43.50"], ["1 234,50"], ["1 234,50"], ["abc"]], mapping("n"), fields);
    expect(result.rows.map((r) => r.n)).toEqual([43.5, 43.5, 1234.5, 1234.5, null]);
  });

  it("dates: 21.11.2026, 2026-11-21, 21/11/2026 → ISO; an invalid one → null", () => {
    const result = csvToValues([["21.11.2026"], ["2026-11-21"], ["21/11/2026"], ["31.02.2026"], ["x"]], mapping("d"), fields);
    expect(result.rows.map((r) => r.d)).toEqual(["2026-11-21", "2026-11-21", "2026-11-21", null, null]);
  });

  it("option label → option id (ignoring case); an unknown one → a new option returned separately", () => {
    const result = csvToValues([["czytam"], ["Porzucona"], ["porzucona"]], mapping("s"), fields);
    expect(result.newOptions.s).toHaveLength(1);
    expect(result.newOptions.s[0].label).toBe("Porzucona");
    expect(result.rows.map((r) => r.s)).toEqual(["o1", result.newOptions.s[0].id, result.newOptions.s[0].id]);
    expect(result.newOptions.s[0].color).toBe("#7c3aed");
  });

  it("saves neither secret fields nor the skip target", () => {
    const m: CsvMapping = [
      { column: 0, target: { kind: "field", field_id: "h" } },
      { column: 1, target: { kind: "skip" } },
      { column: 2, target: { kind: "field", field_id: "t" } },
    ];
    const result = csvToValues([["tajne", "x", "Dune"]], m, fields);
    expect(result.rows).toEqual([{ t: "Dune" }]);
  });

  it("new fields go under the key new:<index>", () => {
    const m: CsvMapping = [
      { column: 0, target: { kind: "new", name: "Uwagi", type: "text" } },
      { column: 1, target: { kind: "field", field_id: "t" } },
      { column: 2, target: { kind: "new", name: "Ocena", type: "number" } },
    ];
    const result = csvToValues([["hej", "Dune", "7,5"]], m, fields);
    expect(result.rows).toEqual([{ "new:0": "hej", t: "Dune", "new:1": 7.5 }]);
  });

  it("a new select field gets its options under the key new:<index>", () => {
    const m: CsvMapping = [{ column: 0, target: { kind: "new", name: "Gatunek", type: "select" } }];
    const result = csvToValues([["Sci-fi"], ["Dramat"], ["sci-fi"]], m, fields);
    expect(result.newOptions["new:0"].map((o) => o.label)).toEqual(["Sci-fi", "Dramat"]);
    expect(result.rows[2]["new:0"]).toBe(result.rows[0]["new:0"]);
  });

  it("recurring amount and checkbox", () => {
    const result = csvToValues(
      [["43.00 / mies.", "tak"], ["120,00 / rok", "Nie"], ["15", "?"]],
      mapping("k", "c"),
      fields,
    );
    expect(result.rows).toEqual([
      { k: { amount: 43, cycle: "month" }, c: true },
      { k: { amount: 120, cycle: "year" }, c: false },
      { k: { amount: 15, cycle: "month" }, c: null },
    ]);
  });
});
