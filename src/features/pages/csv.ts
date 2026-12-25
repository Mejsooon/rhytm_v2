import { normalizeValue, PALETTE } from "./fields";
import type { FieldOption, FieldType, PageField, RecurringValue } from "./fields";
import type { TableRow } from "./table-model";

// The interface checks this before reading the file
export const CSV_MAX_BYTES = 1_048_576;

// Same as in fieldConfigSchema
const MAX_OPTIONS = 100;

export type CsvMapping = {
  column: number;
  target:
    | { kind: "field"; field_id: string }
    | { kind: "new"; name: string; type: FieldType }
    | { kind: "skip" };
}[];

// Undoes escapeFormula of the export
const unescapeFormula = (t: string) => t.replace(/(?<=^|[;\t\r\n])'(?='*[=+\-@\t\r])/g, "");

// RFC 4180 with a UTF-8 BOM, which makes Excel read the file as UTF-8
export function toCsv(fields: PageField[], rows: TableRow[]): string {
  const columns = fields.filter((f) => f.type !== "secret");
  // Excel reads cells starting with = + - @ (tab, CR) as a formula: the ' prefix stops that, and the import strips it.
  // Polish Excel splits the file at ; and line breaks as well, so a cell can start after each of them
  const escapeFormula = (t: string) => t.replace(/(?<=^|[;\t\r\n])(?='*[=+\-@\t\r])/g, "'");
  const quote = (t: string) => (/[",\r\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t);
  const lines: string[] = [columns.map((f) => quote(escapeFormula(f.name))).join(",")];
  for (const row of rows) {
    const cells: string[] = [];
    for (const f of columns) {
      const v = normalizeValue(f, row.values[f.id]);
      let t = "";
      if (v === null) t = "";
      else if (f.type === "checkbox") t = v === true ? "tak" : "nie";
      else if (f.type === "recurring") {
        const recurring = v as RecurringValue;
        t = `${recurring.amount.toFixed(2)} / ${recurring.cycle === "month" ? "mies." : "rok"}`;
      } else if (f.type === "select" || f.type === "status") {
        t = escapeFormula((f.config.options ?? []).find((o) => o.id === v)?.label ?? "");
      } else if (f.type === "text" || f.type === "url") t = escapeFormula(String(v));
      else t = String(v);
      cells.push(quote(t));
    }
    lines.push(cells.join(","));
  }
  return "﻿" + lines.join("\r\n") + "\r\n";
}

export function parseCsv(text: string): { header: string[]; rows: string[][] } {
  const content = text.replace(/^﻿/, "");
  // The separator comes from the first line (outside quotes): more ";" than "," → ";"
  let commas = 0;
  let semicolons = 0;
  let inQuotes = false;
  let atCellStart = true;
  for (let i = 0; i < content.length; i++) {
    const char = content[i];
    // A quote inside a field (such as 5") is a regular character; spaces may stand before an opening one
    if (char === '"' && inQuotes && content[i + 1] === '"') i++;
    else if (char === '"' && (inQuotes || atCellStart)) inQuotes = !inQuotes;
    else if (!inQuotes && (char === "\n" || char === "\r")) break;
    else if (!inQuotes && char === ",") commas++;
    else if (!inQuotes && char === ";") semicolons++;
    if (char.trim() !== "") atCellStart = !inQuotes && (char === "," || char === ";");
  }
  const sep = semicolons > commas ? ";" : ",";

  const allRows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < content.length; i++) {
    const char = content[i];
    if (quoted) {
      if (char === '"' && content[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (char === '"') quoted = false;
      else cell += char;
    } else if (char === '"' && cell.trim() === "") {
      quoted = true;
      cell = "";
    } else if (char === sep) {
      row.push(cell);
      cell = "";
    } else if (char === "\n" || char === "\r") {
      if (char === "\r" && content[i + 1] === "\n") i++;
      row.push(cell);
      allRows.push(row);
      row = [];
      cell = "";
    } else cell += char;
  }
  if (cell !== "" || row.length > 0) {
    row.push(cell);
    allRows.push(row);
  }
  // Trailing rows with empty cells only are dropped
  while (allRows.length > 0 && allRows[allRows.length - 1].every((k) => k.trim() === "")) {
    allRows.pop();
  }
  if (allRows.length === 0) return { header: [], rows: [] };
  return { header: allRows[0], rows: allRows.slice(1) };
}

export function suggestMapping(header: string[], fields: PageField[]): CsvMapping {
  const used = new Set<string>();
  return header.map((name, column) => {
    let clean = name.trim();
    clean = unescapeFormula(clean);
    const match = fields.find(
      (f) =>
        f.type !== "secret" &&
        !used.has(f.id) &&
        f.name.trim().toLowerCase() === clean.toLowerCase() &&
        clean !== "",
    );
    if (match) {
      used.add(match.id);
      return { column, target: { kind: "field", field_id: match.id } };
    }
    return {
      column,
      target: { kind: "new", name: (clean || `Kolumna ${column + 1}`).slice(0, 60), type: "text" },
    };
  });
}

// Returns row values (key = field id, or "new:<index>" for new fields in mapping order) and new select options found in
// the file (same key); this function gives the new options their ids
export function csvToValues(
  rows: string[][],
  mapping: CsvMapping,
  fields: PageField[],
  // The phone has no global crypto
  newId: () => string = () => crypto.randomUUID(),
): { rows: Record<string, unknown>[]; newOptions: Record<string, FieldOption[]> } {
  type Target = { column: number; key: string; field: PageField };
  const targets: Target[] = [];
  let newIndex = 0;
  for (const m of mapping) {
    if (m.target.kind === "skip") continue;
    if (m.target.kind === "field") {
      const id = m.target.field_id;
      const f = fields.find((x) => x.id === id);
      if (f && f.type !== "secret") targets.push({ column: m.column, key: f.id, field: f });
      continue;
    }
    const key = `new:${newIndex++}`;
    if (m.target.type === "secret") continue;
    targets.push({
      column: m.column,
      key,
      field: { id: key, name: m.target.name, type: m.target.type, config: {}, position: 0, isTitle: false },
    });
  }

  const newOptions: Record<string, FieldOption[]> = {};
  const result: Record<string, unknown>[] = [];
  for (const row of rows) {
    const values: Record<string, unknown> = {};
    for (const target of targets) {
      let raw = (row[target.column] ?? "").trim();
      // Strips the ' prefix added by the export (only before a formula character)
      raw = unescapeFormula(raw);
      const f = target.field;
      let v: unknown = null;
      if (raw === "") v = null;
      else if (f.type === "text" || f.type === "url") v = normalizeValue(f, raw);
      else if (f.type === "number" || f.type === "rating") {
        const parsed = parseNumber(raw);
        v = parsed === null ? null : normalizeValue(f, parsed);
      } else if (f.type === "checkbox") {
        const m = raw.toLowerCase();
        if (["tak", "true", "1", "x", "✓", "yes", "prawda"].includes(m)) v = true;
        else if (["nie", "false", "0", "no", "fałsz"].includes(m)) v = false;
      } else if (f.type === "date" || f.type === "renewal") {
        v = normalizeValue(f, parseDate(raw));
      } else if (f.type === "recurring") {
        const match = /^([^/]*?)\s*(?:zł|pln)?\s*(?:\/\s*(mies\.?|miesiąc|rok|year|month))?$/i.exec(raw);
        const amount = match ? parseNumber(match[1]) : null;
        if (amount !== null) {
          const cycle = match?.[2]?.toLowerCase();
          v = normalizeValue(f, {
            amount,
            cycle: cycle === "rok" || cycle === "year" ? "year" : cycle ? "month" : (f.config.default_cycle ?? "month"),
          });
        }
      } else if (f.type === "select" || f.type === "status") {
        const known = [...(f.config.options ?? []), ...(newOptions[target.key] ?? [])];
        const wanted = raw.toLowerCase();
        const found = known.find((o) => o.label.trim().toLowerCase() === wanted);
        if (found) v = found.id;
        else if (known.length < MAX_OPTIONS) {
          const newOption: FieldOption = {
            id: newId(),
            label: raw.slice(0, 60),
            color: PALETTE[known.length % PALETTE.length],
          };
          newOptions[target.key] = [...(newOptions[target.key] ?? []), newOption];
          v = newOption.id;
        }
      }
      values[target.key] = v;
    }
    result.push(values);
  }
  return { rows: result, newOptions };
}

// "43,50", "43.50", "1 234,50", "1.234,50", "12 zł", "7%", "5 €"; anything else → null
export function parseNumber(text: string): number | null {
  let t = text.replace(/[\s  ]/g, "").replace(/(zł|pln|€|eur|\$|usd|%)$/i, "");
  if (t === "" || !/^[-+]?[\d.,]+$/.test(t)) return null;
  const lastComma = t.lastIndexOf(",");
  const lastDot = t.lastIndexOf(".");
  if (lastComma >= 0 && lastDot >= 0) {
    // The last of the two characters is the decimal separator, the other one marks thousands
    t =
      lastComma > lastDot
        ? t.replace(/\./g, "").replace(",", ".")
        : t.replace(/,/g, "");
  } else t = t.replace(",", ".");
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

// "21.11.2026", "2026-11-21", "21/11/2026" → "2026-11-21"; anything else → null (normalizeValue checks the calendar)
export function parseDate(text: string): string | null {
  const dmy = /^(\d{1,2})[./](\d{1,2})[./](\d{4})$/.exec(text);
  if (dmy) return `${dmy[3]}-${dmy[2].padStart(2, "0")}-${dmy[1].padStart(2, "0")}`;
  return /^\d{4}-\d{2}-\d{2}$/.test(text) ? text : null;
}
