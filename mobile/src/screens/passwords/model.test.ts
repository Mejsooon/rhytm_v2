import type { Entry, PasswordsData } from "@/features/passwords/model";

import { waitText } from "~/vault/wait-text";

import { categoryProblem, type Checks, clockLeft, issueGroups, summaryOf, warningOf } from "./model";

const entry = (id: string, changed: string, more: Partial<Entry> = {}): Entry => ({ id, version: "v1", service: id, login: "", url: "", categoryId: "c1", password: null, note: null, changed, tfa: true, ...more });
const data = (...entries: Entry[]) => ({ entries, today: "2026-12-25" }) as PasswordsData;
const good = (print: string) => ({ state: "ok", score: 4, length: 16, print }) as const;
const none = { state: "none", score: 0, length: 0, print: "" } as const;

test("a vault after a reset is told apart from one with weak passwords", () => {
  const two = data(entry("a", "2026-12-01"), entry("b", "2026-12-01"));
  expect(summaryOf(two, {})).toBeNull();
  expect(summaryOf(two, { a: none, b: none })).toMatchObject({ isGood: false, title: "Sejf jest po resecie", detail: "Ustaw na nowo 2 hasła" });
  expect(summaryOf(two, { a: none, b: good("1") })?.title).toBe("1 hasło do poprawy");
  expect(issueGroups(two, { a: none, b: good("1") }).map(({ title, entries }) => [title, entries.length])).toEqual([["Bez hasła", 1]]);
  expect(summaryOf(two, { a: good("2"), b: good("1") })).toEqual({ isGood: true, title: "Wynik sejfu: 100 na 100", detail: "nic do poprawy" });
});

test("a warning names the years and the other entries with the same password", () => {
  const all = data(entry("a", "2024-09-03"), entry("b", "2025-10-01"), entry("c", "2026-12-01"), entry("d", "2026-12-01"));
  const checks: Checks = { a: good("1"), b: good("2"), c: good("3"), d: good("3") };
  const text = (i: number) => warningOf(all.entries[i], all, checks)?.text;
  expect([text(0), text(1), text(2)]).toEqual(["Niezmieniane od ponad 2 lat.", "Niezmieniane od ponad roku.", "To samo masz w: d."]);
});

test("a category needs a name of its own", () => {
  const categories = [{ id: "c1", name: "Prywatne" }];
  expect(["", " prywatne ", "Wszystkie", "Bank"].map((name) => categoryProblem(name, categories, null))).toEqual(["Wpisz nazwę", "Taka kategoria już jest", "Taka kategoria już jest", ""]);
  expect(categoryProblem("PRYWATNE", categories, "c1")).toBe("");
});

test("times read naturally", () => {
  expect([clockLeft(300_000), clockLeft(61_000), clockLeft(0)]).toEqual(["5:00", "1:01", "0:00"]);
  expect([waitText(10_000), waitText(120_000), waitText(300_000)]).toEqual(["minutę", "2 minuty", "5 minut"]);
});
