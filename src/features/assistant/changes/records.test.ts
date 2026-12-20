import { afterEach, beforeEach, expect, it, vi } from "vitest";

const { createClient } = vi.hoisted(() => ({ createClient: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createClient }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect: vi.fn() }));
vi.mock("next/server", () => ({ after: vi.fn() }));

import type { ChangeModule, SourceKey } from "../sources";
import { undoChange } from "./change-actions";
import { runDecision } from "./execute";
import type { RecordOp } from "./records";
import { NOW, planDb, SAT, TODAY, uid, USER } from "./test-plan";

const MODULES: (ChangeModule & SourceKey)[] = ["money", "learn"];
let db: ReturnType<typeof planDb>;
beforeEach(() => {
  vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
  vi.spyOn(console, "error").mockImplementation(() => {});
  db = planDb();
  db.tables.profiles[0].modules = ["projekty", "pieniadze", "nauka"];
  Object.assign(db.tables.assistant_settings[0], { read_modules: MODULES, change_modules: MODULES });
  db.tables.money_accounts = [{ id: uid("account"), user_id: USER, archived_at: null, deleted_at: null }];
  db.tables.money_categories = [{ id: uid("food"), user_id: USER, system_key: null, deleted_at: null }];
  db.tables.money_transactions = [];
  db.tables.learn_courses = [{ id: uid("ccna"), user_id: USER, deleted_at: null }];
  db.tables.learn_terms = [];
  db.tables.learn_books = [{ id: uid("book"), user_id: USER, title: "Diuna", author: "Autor", status: "want", pages: 500, page: 0, progress_pct: null, genre_id: null, rating: 0, finished_on: null, note: "", deleted_at: null }];
  createClient.mockImplementation(async () => db.client);
});
afterEach(() => void vi.useRealTimers());

const carryOut = async (op: RecordOp) =>
  (await runDecision(db.client as never, USER, { outcome: "done", requested: true, text: "", card: { type: "change", modules: ["money"], title: "", openTitle: "", rows: [], link: { href: "/", label: "" } }, ops: [op] }, { conversationId: "c", messageId: "m", busy: [], sources: MODULES }))!;
const live = (table: string) => db.all(table).filter((row) => !row.deleted_at);

it("an expense is in Money and goes away with \"Cofnij\"", async () => {
  const { ok, row } = await carryOut({ kind: "add_transaction", name: "Biedronka", type: "expense", amount: 4599, date: TODAY, categoryId: uid("food"), accountId: uid("account") });
  expect([ok, live("money_transactions")]).toMatchObject([true, [{ description: "Biedronka", amount: 45.99, category_id: uid("food") }]]);
  expect(await undoChange(row.id)).toMatchObject({ ok: true });
  expect(live("money_transactions")).toEqual([]);
});

it("the progress of a book goes back to what it was, and a later change of it is not lost without asking", async () => {
  const read = { kind: "update_book", name: "Diuna", bookId: uid("book"), before: { status: "want", page: 0 }, after: { status: "now", page: 120 } } as const;
  const { row } = await carryOut(read);
  expect(live("learn_books")).toMatchObject([{ status: "now", page: 120 }]);
  db.tables.learn_books[0].page = 200;
  expect(await undoChange(row.id)).toMatchObject({ ok: false, conflict: expect.any(String) });
  expect(live("learn_books")).toMatchObject([{ status: "now", page: 200 }]);
  expect(await undoChange(row.id, { force: true })).toMatchObject({ ok: true });
  expect(live("learn_books")).toMatchObject([{ status: "want", page: 0 }]);
  // A card from before the book was read further
  db.tables.learn_books[0].page = 10;
  expect(await carryOut(read)).toMatchObject({ ok: false });
});

it("a book and a date of a course are added and taken back", async () => {
  const book = await carryOut({ kind: "add_book", name: "Solaris", author: "", status: "want", pages: 200 });
  const term = await carryOut({ kind: "add_term", name: "Egzamin", courseId: uid("ccna"), date: SAT, startMin: 600 });
  expect([live("learn_books").length, live("learn_terms")]).toMatchObject([2, [{ name: "Egzamin", date: SAT, start_min: 600 }]]);
  for (const { row } of [book, term]) expect(await undoChange(row.id)).toMatchObject({ ok: true });
  expect([live("learn_books").length, live("learn_terms")]).toEqual([1, []]);
});

it("a switched off module changes nothing", async () => {
  db.tables.assistant_settings[0].change_modules = ["learn"];
  expect(await carryOut({ kind: "add_transaction", name: "Kawa", type: "expense", amount: 1200, date: TODAY, categoryId: uid("food"), accountId: uid("account") })).toMatchObject({ ok: false });
  expect(live("money_transactions")).toEqual([]);
});
