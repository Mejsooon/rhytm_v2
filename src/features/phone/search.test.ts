import { expect, it, vi } from "vitest";

const { searchAll, modules } = vi.hoisted(() => ({ searchAll: vi.fn(), modules: vi.fn() }));
vi.mock("@/features/search/actions", () => ({ searchAll }));
vi.mock("@/features/modules/load-modules", () => ({ loadModules: modules }));

import { searchPhone } from "./search";

const like = vi.fn();
const database = {
  from: (table: string) => {
    const answer = table === "profiles" ? { data: { currency: "PLN" } } : { data: [{ description: "Netflix", kind: "expense", amount: 43, date: "2026-11-18" }], error: null };
    const query: Record<string, unknown> = { then: (done: (value: unknown) => void) => done(answer) };
    for (const name of ["select", "eq", "is", "order", "limit", "maybeSingle"]) query[name] = () => query;
    query.ilike = (...args: unknown[]) => (like(...args), query);
    return query;
  },
} as never;
const rows = { title: "Wiersze stron", items: [{ title: "Netflix", meta: "w Subskrypcje", href: "/pieniadze/subskrypcje" }, { title: "Netflix, seriale", meta: "w Filmy", href: "/strony/a?wiersz=b" }] };

it("puts subscriptions and transactions into one group", async () => {
  searchAll.mockResolvedValue({ ok: true, groups: [rows] });
  modules.mockResolvedValue(["pieniadze"]);
  const result = await searchPhone(database, "u1", "50%*");
  expect(like).toHaveBeenCalledWith("description", "%50\\%%");
  expect(result).toMatchObject({
    ok: true,
    groups: [
      { title: "Wiersze stron", items: [{ title: "Netflix, seriale" }] },
      { title: "Pieniądze", items: [{ title: "Netflix", meta: "subskrypcja" }, { title: "Netflix", meta: "wydatek, 43,00 zł, 18.11" }] },
    ],
  });
});

it("does not look into Money that was removed from the account", async () => {
  like.mockClear();
  searchAll.mockResolvedValue({ ok: true, groups: [] });
  modules.mockResolvedValue([]);
  expect(await searchPhone(database, "u1", "netflix")).toEqual({ ok: true, groups: [] });
  expect(like).not.toHaveBeenCalled();
});
