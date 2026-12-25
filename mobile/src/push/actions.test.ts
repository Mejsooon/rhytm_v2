import { changeOf, laterMinutes } from "./actions";

const ID = "61000000-0000-0000-0000-00000000000a";

test("a question about a block is answered for the day it asks about", () => {
  const data = { kind: "ask", tag: `ask-${ID}:2026-12-02` };
  expect(changeOf("done", data, "Jak poszło: Bieg?")).toEqual({ kind: "block", blockId: ID, date: "2026-12-02", title: "Bieg", from: { status: null, reason: null }, to: { status: "done", reason: null } });
  expect(changeOf("missed", data, "")).toMatchObject({ to: { status: "missed" } });
  expect(changeOf("later", data, "")).toBeNull();
  expect(laterMinutes("later", data)).toBe(60);
});

test("a habit is checked off on the day it was sent, also after midnight", () => {
  const data = { kind: "habit", tag: `habit-${ID}`, sentAt: new Date(2026, 11, 2, 23, 50).toISOString() };
  expect(changeOf("done", data, "Pora na: Woda")).toMatchObject({ kind: "habit", habitId: ID, date: "2026-12-02", title: "Woda", to: { done: true } });
  expect(changeOf("skip", data, "Pora na: Woda")).toBeNull();
  expect(laterMinutes("later", data)).toBe(30);
});

test("other notifications save nothing", () => {
  expect(changeOf("done", { kind: "renewal", tag: "renewal-1" }, "")).toBeNull();
  expect(laterMinutes("later", { kind: "renewal" })).toBeUndefined();
});
