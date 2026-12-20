import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { allowedSources, CHANGES, MODULES, SOURCES, sourceLabel, type SourceKey } from "./sources";

const sql = readFileSync("supabase/migrations/20270103100000_assistant.sql", "utf8");
const changesSql = readFileSync("supabase/migrations/20270108100000_assistant_more_modules.sql", "utf8");
const listAfter = (column: string, text = sql) =>
  [...text.matchAll(new RegExp(`${column} <@ array\\[([^\\]]+)\\]`, "g"))].map((m) => [...m[1].matchAll(/'(\w+)'/g)].map((x) => x[1]).sort());

describe("sources", () => {
  it("matches the checks in the migration", () => {
    const sources = listAfter("sources");
    expect(sources).toHaveLength(2);
    for (const list of sources) expect(list).toEqual(Object.keys(SOURCES).sort());
    expect(listAfter("read_modules")[0]).toEqual(Object.keys(MODULES).sort());
    expect(listAfter("change_modules", changesSql)[0]).toEqual(Object.keys(CHANGES).sort());
  });

  it("names the period, also for the deep analysis", () => {
    const label = (key: SourceKey, deep = false) => sourceLabel(key, "2026-11-17", deep);
    expect([label("sport"), label("money"), label("sleep"), label("calendar"), label("food")]).toEqual(["Sport · listopad", "Pieniądze · listopad", "Sen · 14 nocy", "Kalendarz · 14 dni", "Odżywianie · tydzień"]);
    expect([label("sport", true), label("sleep", true), label("calendar", true), label("food", true)]).toEqual(["Sport · 30 dni", "Sen · 30 nocy", "Kalendarz · 30 dni", "Odżywianie · 30 dni"]);
    expect(sourceLabel("money", "2026-12-19", true)).toBe("Pieniądze · grudzień");
  });

  it("allows a source only with the consent and the module on the account", () => {
    expect(allowedSources(["calendar", "habits", "money", "learn"], ["nauka"])).toEqual(["calendar", "sleep", "habits", "learn"]);
    expect(allowedSources([], ["nauka", "pieniadze"])).toEqual([]);
    expect(allowedSources(Object.keys(MODULES), ["pieniadze", "nauka", "projekty", "podroze", "odzywianie"])).toEqual(Object.keys(SOURCES));
  });

  it("tells that sleep is health data and travel has no booking numbers", () => {
    expect(MODULES.habits.description).toBe("Odhaczenia, serie, godziny snu i notatki snu. To dane o zdrowiu");
    expect(MODULES.travel.description).toBe("Wyjazdy, plan dni, pakowanie, wydatki i rezerwacje, bez numerów i plików rezerwacji");
  });
});

describe("imports", () => {
  it("nothing in the assistant imports the vault or passwords", () => {
    const folder = "src/features/assistant";
    const files = readdirSync(folder, { recursive: true, encoding: "utf8" }).filter((f) => /\.tsx?$/.test(f));
    expect(files.length).toBeGreaterThan(5);
    const forbidden = /(?:from|import|require|mock)\s*\(?\s*["'][^"']*(?:vault|passwords)/;
    expect(files.filter((f) => forbidden.test(readFileSync(join(folder, f), "utf8")))).toEqual([]);
    expect(forbidden.test('import { x } from "@/features/' + 'vault/crypto"')).toBe(true);
  });
});
