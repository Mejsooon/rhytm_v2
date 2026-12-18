import { describe, expect, it } from "vitest";

import type { TrashData } from "@/features/pages/actions";
import { daysLeft, filterTrash, leftLabel, trashItems, trashTabs } from "./trash-model";

const EMPTY: TrashData = { pages: [], databases: [], rows: [], learn: [], projects: [], travel: [], food: [], habits: [], blocks: [], transactions: [] };
const O = { symbol: "zł", clock: "24" as const };
const data: TrashData = {
  ...EMPTY,
  pages: [{ id: "s", title: " ", subpages: 2, deletedAt: "2026-12-10T10:00:00Z" }],
  databases: [{ id: "b", title: "Filmy", pageTitle: "Dom", rows: 5, deletedAt: "2026-12-09T10:00:00Z" }],
  rows: [
    { id: "w1", title: "Task Master", pageTitle: "Pluginy", children: 0, module: null, deletedAt: "2026-12-08T10:00:00Z" },
    { id: "w2", title: "GitHub", pageTitle: "Hasła", children: 0, module: "passwords", deletedAt: "2026-12-07T10:00:00Z" },
    { id: "w3", title: "Disney+", pageTitle: "Subskrypcje", children: 0, module: "subscriptions", deletedAt: "2026-12-06T10:00:00Z" },
  ],
  habits: [{ id: "n", title: "Medytacja", inside: 41, deletedAt: "2026-11-20T10:00:00Z" }],
  blocks: [
    { id: "k1", title: "Basen", category: "Sport", inside: 0, start: "2026-11-14T18:00:00", durationMin: 60, series: false, deletedAt: "2026-12-05T10:00:00Z" },
    { id: "k2", title: "Rutyna", category: "", inside: 3, start: "2026-11-14T07:00:00", durationMin: 30, series: true, deletedAt: "2026-12-04T10:00:00Z" },
  ],
  transactions: [{ id: "t", title: "Kino", amount: -1038, category: "Rozrywka", deletedAt: "2026-12-03T10:00:00Z" }],
};

describe("trash: model", () => {
  const items = trashItems(data, O);
  const note = (id: string) => items.find((i) => i.id === id);

  it("orders from the soonest to disappear and assigns module rows to their modules", () => {
    expect(items.map((i) => i.id)).toEqual(["n", "t", "k2", "k1", "w3", "w2", "w1", "b", "s"]);
    expect(note("w2")?.module).toBe("hasla");
    expect(note("w3")?.module).toBe("pieniadze");
    expect(note("w1")).toMatchObject({ module: "strony", detail: "Wiersz · Strona · Pluginy" });
  });

  it("describes items: a page without a name, a database, a block, a series, a transaction", () => {
    expect(note("s")).toMatchObject({ title: "Nowa strona", detail: "Strona · 2 podstrony", inside: 2 });
    expect(note("b")).toMatchObject({ detail: "Baza danych · Strona · Dom · 5 wierszy", inside: 5 });
    expect(note("k1")).toMatchObject({ title: "Basen · 14.11, 18:00–19:00", detail: "Blok w Kalendarzu · Sport" });
    expect(note("k2")).toMatchObject({ title: "Rutyna · cykliczny, 07:00–07:30", detail: "Blok w Kalendarzu · 3 zadania" });
    expect(note("t")?.detail).toBe("Transakcja · −1 038,00 zł · Rozrywka");
  });

  it("filters by module and text, and the tabs have only modules with items", () => {
    expect(filterTrash(items, { module: "kalendarz", logEntry: "" })).toHaveLength(2);
    expect(filterTrash(items, { module: "all", logEntry: " rozRYWKA " }).map((i) => i.id)).toEqual(["t"]);
    expect(trashTabs(items).map((tab) => `${tab.module}:${tab.count}`)).toEqual(["nawyki:1", "kalendarz:2", "pieniadze:2", "hasla:1", "strony:3"]);
  });

  it("counts the days until an item disappears", () => {
    const now = Date.parse("2026-12-16T12:00:00Z");
    expect(daysLeft("2026-12-16T11:00:00Z", now)).toBe(30);
    expect(daysLeft("2026-11-18T10:00:00Z", now)).toBe(2);
    expect(daysLeft("2026-11-01T10:00:00Z", now)).toBe(0);
    expect([0, 1, 2].map(leftLabel)).toEqual(["dziś w nocy", "jutro", "za 2 dni"]);
  });
});
