import type { PhonePage } from "@/features/phone/contract";

import { deleteText, foundPages, movedPages } from "./model";

const page = (id: string, change: Partial<PhonePage> = {}): PhonePage => ({ id, title: id, icon: "", color: "#71717a", favorite: false, isTop: true, databases: 0, rows: 0, tasks: 0, text: "", names: [], ...change });

it("moves a page only within its part of the list and keeps the rest in place", () => {
  const pages = [page("a"), page("f", { favorite: true }), page("sub", { isTop: false }), page("b"), page("c")];
  expect(movedPages(pages, "c", -1)).toEqual(["a", "f", "c", "b"]);
  expect(movedPages(pages, "a", 1)).toEqual(["b", "f", "a", "c"]);
  expect(movedPages(pages, "a", -1)).toBeNull();
  expect(movedPages(pages, "f", 1)).toBeNull();
  expect(movedPages(pages, "sub", 1)).toBeNull();
});

it("finds subpages, texts and names of rows without Polish letters", () => {
  const pages = [page("Dom"), page("Remont", { isTop: false }), page("Notes", { text: "Kup farbę" }), page("Baza", { names: ["Łazienka"] })];
  expect(foundPages(pages, " ").map(({ id }) => id)).toEqual(["Dom", "Notes", "Baza"]);
  expect(foundPages(pages, "remont").map(({ id }) => id)).toEqual(["Remont"]);
  expect(foundPages(pages, "farbe").map(({ id }) => id)).toEqual(["Notes"]);
  expect(foundPages(pages, "lazienka").map(({ id }) => id)).toEqual(["Baza"]);
});

it("says what goes to the trash with a page", () => {
  expect(deleteText({ rows: 0, hasSubpages: false, hasCalendar: false })).toBe("Strona trafi do Kosza na 30 dni.");
  expect(deleteText({ rows: 1, hasSubpages: false, hasCalendar: false })).toBe("1 wiersz trafi do Kosza na 30 dni.");
  expect(deleteText({ rows: 3, hasSubpages: true, hasCalendar: true })).toBe("3 wiersze trafią do Kosza na 30 dni. Podstrony też. Daty z tej strony znikną z kalendarza.");
});
